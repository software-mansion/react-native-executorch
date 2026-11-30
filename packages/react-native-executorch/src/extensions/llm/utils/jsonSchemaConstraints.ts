import RNBlobUtil from 'react-native-blob-util';
import { createSynchronizable } from 'react-native-worklets';

import { RnExecuTorchError } from '../../../core/error';
import type { SamplingConstraintsCallback } from '../sampler';
import {
  BYTE_COUNT,
  START_STATE,
  INVALID_STATE,
  compileJsonSchema,
  type ByteGrammar,
} from './jsonSchemaGrammar';

type TokenVocabulary = ReturnType<typeof readVocabulary>;
type TokenTable = ReturnType<typeof buildTokenTable>;

type ConstraintCursor = {
  readonly state: number;
  readonly consumedTokens: number;
  readonly lastTokenId: number;
  readonly allowedTokens: Int32Array;
};

/**
 * Compiles a basic JSON Schema and a local ByteLevel BPE tokenizer into a
 * factory for sampling constraints. Each callback tracks one append-only
 * generation. Create a fresh callback for each generation or branch.
 *
 * Supports objects with declared properties and required fields, arrays with
 * a single items schema, strings, numbers, integers, booleans, null, and
 * primitive enums. Objects emit declared keys in schema order. Keywords
 * outside this subset are rejected.
 *
 * The tokenizer config must name an EOS token recognized by the model.
 * Keep EOS handling enabled during generation. EOS is allowed once the
 * document is complete. A token limit or cancellation can yield partial JSON.
 * @category LLM / Functions
 * @param schema The JSON Schema to constrain.
 * @param options The local tokenizer and tokenizer configuration paths.
 * @returns A factory that creates a worklet-compatible constraints callback.
 * @throws {RnExecuTorchError} With code `INVALID_ARGUMENT` for an unsupported
 * schema or tokenizer, or `LOAD_FAILED` for invalid tokenizer files.
 */
export async function compileJsonSchemaConstraints(
  schema: unknown,
  options: { readonly tokenizerPath: string; readonly tokenizerConfigPath: string }
): Promise<() => SamplingConstraintsCallback> {
  const { tokenizerPath, tokenizerConfigPath } = options;
  const grammar = compileJsonSchema(schema);
  const [tokenizer, tokenizerConfig] = await Promise.all([
    readConfig(tokenizerPath),
    readConfig(tokenizerConfigPath),
  ]);

  const eosToken = readEosToken(tokenizerConfig);
  const vocabulary = readVocabulary(tokenizer, eosToken);
  const tokens = buildTokenTable(vocabulary);

  return () => {
    const cursor = createSynchronizable<ConstraintCursor | null>(null);

    return ({ generatedTokens }) => {
      'worklet';
      const previous = cursor.getBlocking();
      const tokenCount = generatedTokens.length;
      // Each generation appends to its history. A shorter history or a
      // changed boundary token requires replay from the beginning.
      const canResume =
        previous !== null &&
        previous.consumedTokens <= tokenCount &&
        (previous.consumedTokens === 0 ||
          generatedTokens[previous.consumedTokens - 1] === previous.lastTokenId);
      const consumedTokens = canResume ? previous.consumedTokens : 0;
      const startState = canResume ? previous.state : START_STATE;
      const state = advanceTokens(grammar, tokens, startState, generatedTokens, consumedTokens);
      const allowedTokens =
        previous?.state === state
          ? previous.allowedTokens
          : getAllowedTokens(grammar, tokens, state);

      if (!canResume || consumedTokens !== tokenCount) {
        cursor.setBlocking({
          state,
          consumedTokens: tokenCount,
          lastTokenId: generatedTokens[tokenCount - 1] ?? -1,
          allowedTokens,
        });
      }
      return { allowedTokens };
    };
  };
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
  if (byteDecoder?.type !== 'ByteLevel' || model?.type !== 'BPE' || !vocab) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      'compileJsonSchemaConstraints: Expected a ByteLevel BPE tokenizer.'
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
      if (token.content === eosToken) eosTokenId = token.id;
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
  return { pieces, excludedTokenIds, eosTokenId };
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

  for (let id = 0; id < pieces.length; id++) {
    offsets[id] = bytes.length;
    if (excludedTokenIds.has(id)) continue;

    const piece = decodeTokenPiece(pieces[id]!, alphabet);
    if (piece.length === 0) continue;

    let node = 0;
    for (const byte of piece) {
      bytes.push(byte);
      let child = firstChild[node]!;
      while (child >= 0 && edgeByte[child] !== byte) child = nextSibling[child]!;
      if (child < 0) {
        child = tokenIds.push(-1) - 1;
        edgeByte.push(byte);
        firstChild.push(-1);
        nextSibling.push(firstChild[node]!);
        firstChild[node] = child;
      }
      node = child;
    }
    tokenIds[node] = id;
  }

  offsets[pieces.length] = bytes.length;
  return {
    bytes: Uint8Array.from(bytes),
    offsets,
    trie: {
      firstChild: Int32Array.from(firstChild),
      nextSibling: Int32Array.from(nextSibling),
      edgeByte: Uint8Array.from(edgeByte),
      tokenIds: Int32Array.from(tokenIds),
    },
    eosTokenId,
  };
}

function advanceTokens(
  grammar: ByteGrammar,
  tokens: TokenTable,
  startState: number,
  generatedTokens: Int32Array,
  consumedTokens: number
): number {
  'worklet';
  if (startState === INVALID_STATE) return INVALID_STATE;

  let state = startState;
  for (let index = consumedTokens; index < generatedTokens.length; index++) {
    const id = generatedTokens[index]!;
    const start = tokens.offsets[id];
    const end = tokens.offsets[id + 1];
    if (start === undefined || end === undefined || start === end) return INVALID_STATE;

    for (let offset = start; offset < end; offset++) {
      state = grammar.transitions[state * BYTE_COUNT + tokens.bytes[offset]!]!;
      if (state === INVALID_STATE) return INVALID_STATE;
    }
  }
  return state;
}

function getAllowedTokens(
  grammar: ByteGrammar,
  tokens: TokenTable,
  startState: number
): Int32Array {
  'worklet';
  if (startState === INVALID_STATE) return new Int32Array();

  const { firstChild, nextSibling, edgeByte, tokenIds } = tokens.trie;
  const allowedTokens: number[] = [];
  if (grammar.accepting[startState]) allowedTokens.push(tokens.eosTokenId);

  const nodes = [0];
  const states = [startState];
  while (nodes.length > 0) {
    const node = nodes.pop()!;
    const state = states.pop()!;
    const id = tokenIds[node]!;
    if (id >= 0) allowedTokens.push(id);

    for (let child = firstChild[node]!; child >= 0; child = nextSibling[child]!) {
      const nextState = grammar.transitions[state * BYTE_COUNT + edgeByte[child]!]!;
      if (nextState === INVALID_STATE) continue;
      nodes.push(child);
      states.push(nextState);
    }
  }
  return Int32Array.from(allowedTokens);
}
