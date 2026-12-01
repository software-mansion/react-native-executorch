/**
 * Reads the model's tokenizer files and indexes token IDs by their byte sequences.
 * Tokens share prefixes in a trie so the matcher can skip an entire branch at once.
 */

import RNBlobUtil from 'react-native-blob-util';
import { RnExecuTorchError } from '../../../../core/error';

const BYTE_COUNT = 256;

type TokenVocabulary = ReturnType<typeof readVocabulary>;
export type TokenTable = Awaited<ReturnType<typeof loadTokenTable>>;

// Prepare raw token bytes and a prefix trie once, outside generation.
export async function loadTokenTable(options: {
  tokenizerPath: string;
  tokenizerConfigPath: string;
}) {
  const [tokenizer, config] = await Promise.all([
    readConfig(options.tokenizerPath),
    readConfig(options.tokenizerConfigPath),
  ]);

  return buildTokenTable(readVocabulary(tokenizer, readEosToken(config)));
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

async function readConfig(path: string): Promise<Record<string, unknown>> {
  try {
    const contents = asRecord(JSON.parse(await RNBlobUtil.fs.readFile(path, 'utf8')));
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
  const token = typeof value === 'string' ? value : asRecord(value)?.content;

  if (typeof token !== 'string' || !token) {
    throw RnExecuTorchError(
      'LOAD_FAILED',
      'compileJsonSchemaConstraints: tokenizer_config.json must define eos_token.'
    );
  }

  return token;
}

function readVocabulary(tokenizer: Record<string, unknown>, eosToken: string) {
  const decoder = asRecord(tokenizer.decoder);
  const byteDecoder =
    decoder?.type === 'Sequence' && Array.isArray(decoder.decoders) && decoder.decoders.length === 1
      ? asRecord(decoder.decoders[0])
      : decoder;
  const model = asRecord(tokenizer.model);
  const vocab = asRecord(model?.vocab);

  const components =
    decoder?.type === 'Sequence' && Array.isArray(decoder.decoders)
      ? decoder.decoders.map(asRecord)
      : [];
  const [replace, fallback, fuse] = components;
  const byteFallback =
    components.length === 3 &&
    replace?.type === 'Replace' &&
    asRecord(replace.pattern)?.String === '▁' &&
    replace.content === ' ' &&
    fallback?.type === 'ByteFallback' &&
    fuse?.type === 'Fuse';

  if ((!byteFallback && byteDecoder?.type !== 'ByteLevel') || model?.type !== 'BPE' || !vocab) {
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
  return { pieces, excludedTokenIds, eosTokenId, byteFallback };
}

function createByteLevelAlphabet(): Uint16Array {
  const alphabet = new Uint16Array(512).fill(BYTE_COUNT);
  let extra = BYTE_COUNT;

  for (let byte = 0; byte < BYTE_COUNT; byte++) {
    const direct = (byte >= 33 && byte <= 126) || (byte >= 161 && byte <= 172) || byte >= 174;
    alphabet[direct ? byte : extra++] = byte;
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

function decodeSentencePiece(encoded: string): number[] {
  const fallback = /^<0x([0-9A-Fa-f]{2})>$/.exec(encoded);
  if (fallback) return [Number.parseInt(fallback[1]!, 16)];

  const parts = encodeURIComponent(encoded.replaceAll('▁', ' ')).match(/%[0-9A-F]{2}|./g) ?? [];
  return parts.map((part) =>
    part.length === 1 ? part.charCodeAt(0) : Number.parseInt(part.slice(1), 16)
  );
}

function buildTokenTable(vocabulary: TokenVocabulary) {
  const { pieces, excludedTokenIds, eosTokenId } = vocabulary;
  const alphabet = createByteLevelAlphabet();
  const bytes: number[] = [];
  const offsets = new Int32Array(pieces.length + 1);

  // Nodes carry their incoming byte, first child, and next sibling.
  const firstChild = [-1];
  const nextSibling = [-1];
  const edgeByte = [0];
  const tokenIds = [-1];
  const nextToken = new Int32Array(pieces.length).fill(-1);
  const plainLengths = new Int32Array(pieces.length).fill(-1);
  const exceptional = [false];

  for (let id = 0; id < pieces.length; id++) {
    offsets[id] = bytes.length;
    if (excludedTokenIds.has(id)) continue;

    const encoded = pieces[id]!;
    const piece = vocabulary.byteFallback
      ? decodeSentencePiece(encoded)
      : decodeTokenPiece(encoded, alphabet);
    if (piece.length === 0) continue;

    // Ordinary UTF-8 text can be admitted in bulk inside a free string.
    if (piece.every((byte) => byte >= 32 && byte !== 34 && byte !== 92)) {
      try {
        const text = decodeURIComponent(
          piece.map((byte) => '%' + byte.toString(16).padStart(2, '0')).join('')
        );
        plainLengths[id] = Array.from(text).length;
      } catch {
        // A token containing a fragment of a code point needs the incremental matcher.
      }
    }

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
