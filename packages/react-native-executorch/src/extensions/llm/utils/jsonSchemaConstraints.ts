import { RnExecuTorchError } from '../../../core/error';
import type { SamplingConstraintsCallback } from '../sampler';
import { createJsonMatcher } from './jsonSchema/json';
import type { JsonSchema } from './jsonSchema/types';
import { compileValidation, loadValidation } from './jsonSchema/validation';
import { loadTokenTable, type TokenTable } from './jsonSchema/vocabulary';

/** A grammar and vocabulary shared across generations. Each generation gets its own cursor. */
export type JsonSchemaConstraints = {
  /** Creates a fresh callback on the runner's runtime using the model's stop tokens. */
  readonly createCallback: (eosIds: readonly number[]) => SamplingConstraintsCallback;
};

/**
 * Prepares structured JSON generation from a schema and the model's local tokenizer files.
 * Pass the result as the generation option `constraints`.
 * @category LLM / Functions
 * @param schema The JSON Schema document.
 * @param options Local tokenizer and tokenizer configuration paths.
 * @returns Reusable generation constraints.
 * @throws {RnExecuTorchError} With code `INVALID_ARGUMENT` for unsupported schemas or decoders
 * or `LOAD_FAILED` for invalid tokenizer files.
 */
export async function compileJsonSchemaConstraints(
  schema: JsonSchema,
  options: {
    readonly tokenizerPath: string;
    readonly tokenizerConfigPath: string;
    readonly references?: Readonly<Record<string, JsonSchema>>;
  }
): Promise<JsonSchemaConstraints> {
  let document: string;
  let validationSource: string;
  try {
    validationSource = compileValidation(schema, options.references);
    document = JSON.stringify(incrementalSchema(schema));
  } catch (error) {
    throw RnExecuTorchError('INVALID_ARGUMENT', `compileJsonSchemaConstraints: ${String(error)}`);
  }
  const tokens = await loadTokenTable(options);

  return {
    createCallback(eosIds) {
      'worklet';
      if (!eosIds.includes(tokens.eosTokenId)) {
        throw RnExecuTorchError(
          'INVALID_ARGUMENT',
          'The tokenizer EOS token must be a model stop token.'
        );
      }
      const validate = loadValidation(validationSource);
      return createSchemaCursor(JSON.parse(document), tokens, eosIds, validate);
    },
  };
}

// The prefix matcher uses 2020-12 keywords. Other dialects still get JSON syntax
// guidance and complete-document validation from the selected dialect's compiler.
function incrementalSchema(schema: JsonSchema): JsonSchema {
  if (
    typeof schema === 'object' &&
    schema.$schema !== undefined &&
    schema.$schema !== 'https://json-schema.org/draft/2020-12/schema'
  )
    return true;
  try {
    createJsonMatcher(schema, () => true);
    return schema;
  } catch {
    return true;
  }
}

// The runner owns this cursor for exactly one append-only generation.
function createSchemaCursor(
  schema: JsonSchema,
  tokens: TokenTable,
  eosIds: readonly number[],
  validate: (value: unknown) => boolean
): SamplingConstraintsCallback {
  'worklet';
  const matcher = createJsonMatcher(schema, validate);
  const stopTokens = new Set(eosIds);
  let state = matcher.initial;
  let consumed = 0;
  let lastState: typeof state | undefined;
  let lastMask: Int32Array | undefined;

  return ({ generatedTokens }) => {
    while (consumed < generatedTokens.length) {
      const id = generatedTokens[consumed++]!;
      const start = tokens.offsets[id];
      const end = tokens.offsets[id + 1];
      if (start === undefined || end === undefined || start === end || stopTokens.has(id))
        throw RnExecuTorchError('EXECUTION_FAILED', 'Unexpected token in structured generation.');
      for (let offset = start; offset < end; offset++)
        state = matcher.transition(state, tokens.bytes[offset]!);
      if (!matcher.viable(state))
        throw RnExecuTorchError('EXECUTION_FAILED', 'Token violates the JSON schema.');
    }

    if (lastState === state && lastMask) return { allowedTokens: lastMask };

    const allowed: number[] = matcher.accepting(state) ? [tokens.eosTokenId] : [];
    const capacity = matcher.stringCapacity(state);
    if (capacity !== undefined) {
      for (let id = 0; id < tokens.plainLengths.length; id++) {
        const length = tokens.plainLengths[id]!;
        if (length >= 0 && length <= capacity && !stopTokens.has(id)) allowed.push(id);
      }
    }

    const { trie } = tokens;
    const nodes = [0];
    const states = [state];
    while (nodes.length > 0) {
      const node = nodes.pop()!;
      const current = states.pop()!;
      for (let id = trie.tokenIds[node]!; id >= 0; id = tokens.nextToken[id]!) {
        if ((capacity === undefined || tokens.plainLengths[id]! < 0) && !stopTokens.has(id))
          allowed.push(id);
      }
      for (let child = trie.firstChild[node]!; child >= 0; child = trie.nextSibling[child]!) {
        if (capacity !== undefined && !trie.exceptional[child]) continue;
        const next = matcher.transition(current, trie.edgeByte[child]!);
        if (matcher.viable(next)) {
          nodes.push(child);
          states.push(next);
        }
      }
    }
    if (!allowed.length)
      throw RnExecuTorchError('EXECUTION_FAILED', 'No token can continue this JSON document.');
    const allowedTokens = Int32Array.from(allowed);
    lastState = state;
    lastMask = allowedTokens;
    return { allowedTokens };
  };
}
