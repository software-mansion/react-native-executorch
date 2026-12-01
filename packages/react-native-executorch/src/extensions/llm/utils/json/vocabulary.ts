/**
 * Reads the model's tokenizer files and indexes token IDs by their byte sequences.
 * Tokens share prefixes in a trie so the matcher can skip an entire branch at once.
 */

import RNBlobUtil from 'react-native-blob-util';
import { RnExecuTorchError } from '../../../../core/error';

const BYTE_COUNT = 256;

/** Tokenizer pieces indexed by ID and the decoder for their byte representation. */
type TokenVocabulary = {
  pieces: string[];
  excludedTokenIds: Set<number>;
  eosTokenId: number;
  decodePiece: (piece: string) => number[];
};

/** Token bytes and prefix trie used to find the allowed next tokens during sampling. */
export type TokenTable = {
  bytes: Uint8Array;
  offsets: Int32Array; // Token i spans [offsets[i], offsets[i + 1]).
  plainLengths: Int32Array; // Code points, or -1 for per-byte checks.
  nextToken: Int32Array; // Next ID with identical bytes, or -1.
  trie: {
    // 1 if any token with this prefix needs byte-by-byte matching inside a string.
    // Quotes, backslashes, control bytes, and partial UTF-8 sequences require that check.
    exceptional: Uint8Array;
    firstChild: Int32Array; // -1 for a leaf.
    nextSibling: Int32Array; // -1 for the last sibling.
    edgeByte: Uint8Array; // Incoming byte (unused at root).
    tokenIds: Int32Array; // First ID ending here, or -1.
  };
  eosTokenId: number;
};

// Prepare raw token bytes and a prefix trie once, outside generation.
export async function loadTokenTable(options: {
  tokenizerPath: string;
  tokenizerConfigPath: string;
}): Promise<TokenTable> {
  const [tokenizer, config] = await Promise.all([
    readConfig(options.tokenizerPath),
    readConfig(options.tokenizerConfigPath),
  ]);

  const eosToken = readEosToken(config);
  const vocabulary = readVocabulary(tokenizer, eosToken);

  return buildTokenTable(vocabulary);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

async function readConfig(path: string): Promise<Record<string, unknown>> {
  try {
    const text = await RNBlobUtil.fs.readFile(path, 'utf8');
    const contents = asRecord(JSON.parse(text));

    if (contents) return contents;
  } catch (error) {
    throw RnExecuTorchError(
      'LOAD_FAILED',
      `compileJsonSchemaConstraints: Cannot read ${path}: ${String(error)}`
    );
  }

  throw RnExecuTorchError(
    'LOAD_FAILED',
    `compileJsonSchemaConstraints: Expected a JSON object in ${path}.`
  );
}

function readEosToken(config: Record<string, unknown>): string {
  const { eos_token: value } = config;
  if (typeof value === 'string' && value.length > 0) return value;

  const content = asRecord(value)?.content;
  if (typeof content === 'string' && content.length > 0) return content;

  throw RnExecuTorchError(
    'LOAD_FAILED',
    'compileJsonSchemaConstraints: tokenizer_config.json must define eos_token.'
  );
}

// Match the tokenizer’s decoder configuration to the function that recovers each token’s bytes.
function getPieceDecoder(value: unknown) {
  const decoder = asRecord(value);
  let components = [decoder];
  if (decoder?.type === 'Sequence' && Array.isArray(decoder.decoders)) {
    components = decoder.decoders.map(asRecord);
  }

  const [first, fallback, fuse] = components;
  if (components.length === 1 && first?.type === 'ByteLevel') {
    const alphabet = createByteLevelAlphabet();
    return (piece: string) => decodeTokenPiece(piece, alphabet);
  }

  if (
    components.length === 3 &&
    first?.type === 'Replace' &&
    asRecord(first.pattern)?.String === '▁' &&
    first.content === ' ' &&
    fallback?.type === 'ByteFallback' &&
    fuse?.type === 'Fuse'
  ) {
    return decodeSentencePiece;
  }

  return undefined;
}

// Index pieces by token ID and mark added tokens and EOS for exclusion from the trie.
function readVocabulary(tokenizer: Record<string, unknown>, eosToken: string): TokenVocabulary {
  const model = asRecord(tokenizer.model);
  const vocab = asRecord(model?.vocab);
  const decodePiece = getPieceDecoder(tokenizer.decoder);

  if (model?.type !== 'BPE' || !vocab || !decodePiece) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      'compileJsonSchemaConstraints: Expected a ByteLevel BPE tokenizer or a SentencePiece BPE tokenizer with byte fallback.'
    );
  }

  const entries = Object.entries(vocab);
  const pieces = new Array<string>(entries.length);

  for (const [piece, id] of entries) {
    if (
      typeof id !== 'number' ||
      !Number.isInteger(id) ||
      id < 0 ||
      id >= pieces.length ||
      pieces[id] !== undefined
    ) {
      throw RnExecuTorchError(
        'LOAD_FAILED',
        'compileJsonSchemaConstraints: Expected contiguous tokenizer vocabulary IDs.'
      );
    }

    pieces[id] = piece;
  }

  const excludedTokenIds = new Set<number>();
  let eosTokenId = vocab[eosToken];

  if (Array.isArray(tokenizer.added_tokens)) {
    for (const entry of tokenizer.added_tokens) {
      const token = asRecord(entry);
      if (typeof token?.id !== 'number') continue;

      excludedTokenIds.add(token.id);
      if (token.content === eosToken) {
        eosTokenId = token.id;
      }
    }
  }

  if (
    typeof eosTokenId !== 'number' ||
    !Number.isInteger(eosTokenId) ||
    eosTokenId < 0 ||
    eosTokenId > 0x7fffffff
  ) {
    throw RnExecuTorchError(
      'LOAD_FAILED',
      'compileJsonSchemaConstraints: End token is missing from the tokenizer.'
    );
  }

  excludedTokenIds.add(eosTokenId);

  return { pieces, excludedTokenIds, eosTokenId, decodePiece };
}

// Reverse the ByteLevel mapping so even bytes represented by substitute characters decode correctly.
function createByteLevelAlphabet(): Uint16Array {
  const alphabet = new Uint16Array(512).fill(BYTE_COUNT);
  let extra = BYTE_COUNT;

  for (let byte = 0; byte < BYTE_COUNT; byte++) {
    const direct = (byte >= 33 && byte <= 126) || (byte >= 161 && byte <= 172) || byte >= 174;
    if (direct) {
      alphabet[byte] = byte;
    } else {
      alphabet[extra++] = byte;
    }
  }

  return alphabet;
}

function decodeTokenPiece(piece: string, alphabet: Uint16Array): number[] {
  const bytes: number[] = [];

  for (let index = 0; index < piece.length; index++) {
    const byte = alphabet[piece.charCodeAt(index)];
    if (byte === undefined || byte >= BYTE_COUNT) return [];

    bytes.push(byte);
  }

  return bytes;
}

// Read <0xNN> as a raw byte. For text pieces, restore spaces before encoding as UTF-8.
function decodeSentencePiece(encoded: string): number[] {
  const fallback = /^<0x([0-9A-Fa-f]{2})>$/.exec(encoded);
  if (fallback) return [Number.parseInt(fallback[1]!, 16)];

  const parts = encodeURIComponent(encoded.replaceAll('▁', ' ')).match(/%[0-9A-F]{2}|./g) ?? [];
  return parts.map((part) => {
    if (part.length === 1) return part.charCodeAt(0);
    return Number.parseInt(part.slice(1), 16);
  });
}

// A plain token fits inside a JSON string without escaping or completing a UTF-8 fragment.
function plainStringLength(piece: number[]): number {
  if (piece.some((byte) => byte < 0x20 || byte === 0x22 || byte === 0x5c)) return -1;

  const encoded = piece.map((byte) => '%' + byte.toString(16).padStart(2, '0')).join('');

  try {
    return Array.from(decodeURIComponent(encoded)).length;
  } catch {
    return -1;
  }
}

// Insert tokens byte by byte so shared prefixes use the same path.
// IDs with identical bytes are linked at the node where that path ends.
function buildTokenTable(vocabulary: TokenVocabulary): TokenTable {
  const { pieces, excludedTokenIds, eosTokenId, decodePiece } = vocabulary;

  const bytes: number[] = [];
  const offsets = new Int32Array(pieces.length + 1);
  const plainLengths = new Int32Array(pieces.length).fill(-1);
  const nextToken = new Int32Array(pieces.length).fill(-1);

  // Each array below has one entry per trie node, starting with the root.
  const firstChild = [-1];
  const nextSibling = [-1];
  const edgeByte = [0];
  const tokenIds = [-1];
  const exceptional = [false];

  for (let id = 0; id < pieces.length; id++) {
    offsets[id] = bytes.length;
    if (excludedTokenIds.has(id)) continue;

    const piece = decodePiece(pieces[id]!);
    if (piece.length === 0) continue;

    plainLengths[id] = plainStringLength(piece);

    let node = 0;

    for (const byte of piece) {
      bytes.push(byte);

      let child = firstChild[node]!;

      while (child >= 0 && edgeByte[child] !== byte) {
        child = nextSibling[child]!;
      }

      if (child < 0) {
        child = tokenIds.push(-1) - 1;
        exceptional.push(false);
        edgeByte.push(byte);
        firstChild.push(-1);
        nextSibling.push(firstChild[node]!);
        firstChild[node] = child;
      }

      node = child;
      if (plainLengths[id]! < 0) {
        exceptional[node] = true;
      }
    }

    nextToken[id] = tokenIds[node]!;
    tokenIds[node] = id;
  }

  offsets[pieces.length] = bytes.length;

  return {
    bytes: Uint8Array.from(bytes),
    offsets,
    plainLengths,
    nextToken,
    trie: {
      exceptional: Uint8Array.from(exceptional, Number),
      firstChild: Int32Array.from(firstChild),
      nextSibling: Int32Array.from(nextSibling),
      edgeByte: Uint8Array.from(edgeByte),
      tokenIds: Int32Array.from(tokenIds),
    },
    eosTokenId,
  };
}
