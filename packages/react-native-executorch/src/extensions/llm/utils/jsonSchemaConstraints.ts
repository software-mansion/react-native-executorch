import RNBlobUtil from 'react-native-blob-util';
import { createSynchronizable } from 'react-native-worklets';

import { RnExecuTorchError } from '../../../core/error';
import type { SamplingConstraintsCallback } from '../sampler';
import { compileJsonSchema, type ByteGrammar } from './jsonSchemaGrammar';

type TokenTable = {
  readonly bytes: Uint8Array;
  readonly offsets: Int32Array;
  readonly firstChild: Int32Array;
  readonly nextSibling: Int32Array;
  readonly edgeByte: Uint8Array;
  readonly tokenIds: Int32Array;
  readonly eosId: number;
};

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

async function readConfig(path: string): Promise<Record<string, unknown>> {
  try {
    const contents = record(JSON.parse(await RNBlobUtil.fs.readFile(path, 'utf8')));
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

function byteLevelAlphabet(): Uint16Array {
  const alphabet = new Uint16Array(512).fill(256);
  let extra = 256;
  for (let byte = 0; byte < 256; byte++) {
    const direct = (byte >= 33 && byte <= 126) || (byte >= 161 && byte <= 172) || byte >= 174;
    alphabet[direct ? byte : extra++] = byte;
  }
  return alphabet;
}

function buildTokenTable(config: Record<string, unknown>, eos: string): TokenTable {
  const decoder = record(config.decoder);
  const soleDecoder =
    decoder?.type === 'Sequence' && Array.isArray(decoder.decoders) && decoder.decoders.length === 1
      ? record(decoder.decoders[0])
      : decoder;
  const model = record(config.model);
  const vocab = record(model?.vocab);
  if (soleDecoder?.type !== 'ByteLevel' || model?.type !== 'BPE' || !vocab) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      'compileJsonSchemaConstraints: Expected a ByteLevel BPE tokenizer.'
    );
  }

  const entries = Object.entries(vocab);
  const pieces = new Array<string | undefined>(entries.length);
  for (const [piece, id] of entries) {
    if (
      typeof id !== 'number' ||
      !Number.isInteger(id) ||
      id < 0 ||
      id >= entries.length ||
      pieces[id] !== undefined
    ) {
      throw RnExecuTorchError(
        'LOAD_FAILED',
        'compileJsonSchemaConstraints: Expected contiguous tokenizer vocabulary IDs.'
      );
    }
    pieces[id] = piece;
  }

  const addedIds = new Set<number>();
  let eosId = vocab[eos];
  if (Array.isArray(config.added_tokens)) {
    for (const entry of config.added_tokens) {
      const token = record(entry);
      if (typeof token?.id !== 'number') continue;
      addedIds.add(token.id);
      if (token.content === eos) eosId = token.id;
    }
  }
  if (typeof eosId !== 'number' || !Number.isInteger(eosId) || eosId < 0 || eosId > 0x7fffffff) {
    throw RnExecuTorchError(
      'LOAD_FAILED',
      'compileJsonSchemaConstraints: End token is missing from the tokenizer.'
    );
  }

  // Trie nodes carry the incoming byte, the first child and the next sibling.
  // Both the trie and the token pieces serialize as typed arrays to the worklet.
  const firstChild = [-1];
  const nextSibling = [-1];
  const edgeByte = [0];
  const tokenIds = [-1];
  const alphabet = byteLevelAlphabet();
  const bytes: number[] = [];
  const offsets = new Int32Array(pieces.length + 1);
  for (let id = 0; id < pieces.length; id++) {
    offsets[id] = bytes.length;
    if (addedIds.has(id) || id === eosId) continue;
    const piece = Array.from(pieces[id]!, (character) => alphabet[character.charCodeAt(0)] ?? 256);
    if (!piece.length || piece.some((byte) => byte >= 256)) continue;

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
    firstChild: Int32Array.from(firstChild),
    nextSibling: Int32Array.from(nextSibling),
    edgeByte: Uint8Array.from(edgeByte),
    tokenIds: Int32Array.from(tokenIds),
    eosId,
  };
}

function grammarState(grammar: ByteGrammar, tokens: TokenTable, generated: Int32Array): number {
  'worklet';
  let state = 0;
  for (const id of generated) {
    const start = tokens.offsets[id];
    const end = tokens.offsets[id + 1];
    if (start === undefined || end === undefined || start === end) return -1;
    for (let index = start; index < end; index++) {
      state = grammar.transitions[state * 256 + tokens.bytes[index]!]!;
      if (state < 0) return -1;
    }
  }
  return state;
}

function buildMask(grammar: ByteGrammar, tokens: TokenTable, initial: number): Int32Array {
  'worklet';
  if (initial < 0) return new Int32Array();
  const allowed: number[] = [];
  if (grammar.accepting[initial]) allowed.push(tokens.eosId);

  const nodes = [0];
  const states = [initial];
  while (nodes.length) {
    const node = nodes.pop()!;
    const state = states.pop()!;
    const id = tokens.tokenIds[node]!;
    if (id >= 0) allowed.push(id);
    for (let child = tokens.firstChild[node]!; child >= 0; child = tokens.nextSibling[child]!) {
      const next = grammar.transitions[state * 256 + tokens.edgeByte[child]!]!;
      if (next >= 0) {
        nodes.push(child);
        states.push(next);
      }
    }
  }
  return Int32Array.from(allowed);
}

/**
 * Compiles a basic JSON Schema and a local ByteLevel BPE tokenizer into a
 * factory for sampling constraints. Create a callback for each generation.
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
  const grammar = compileJsonSchema(schema);
  const [tokenizer, config] = await Promise.all([
    readConfig(options.tokenizerPath),
    readConfig(options.tokenizerConfigPath),
  ]);
  const eos =
    typeof config.eos_token === 'string' ? config.eos_token : record(config.eos_token)?.content;
  if (typeof eos !== 'string' || !eos) {
    throw RnExecuTorchError(
      'LOAD_FAILED',
      'compileJsonSchemaConstraints: tokenizer_config.json must define eos_token.'
    );
  }
  const tokens = buildTokenTable(tokenizer, eos);

  return () => {
    const cache = createSynchronizable<{ state: number; allowedTokens: Int32Array } | null>(null);
    return ({ generatedTokens }) => {
      'worklet';
      const state = grammarState(grammar, tokens, generatedTokens);
      const previous = cache.getBlocking();
      if (previous?.state === state) return { allowedTokens: previous.allowedTokens };
      const allowedTokens = buildMask(grammar, tokens, state);
      cache.setBlocking({ state, allowedTokens });
      return { allowedTokens };
    };
  };
}
