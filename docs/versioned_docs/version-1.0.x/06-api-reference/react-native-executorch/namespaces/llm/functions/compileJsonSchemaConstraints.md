# Function: compileJsonSchemaConstraints()

> **compileJsonSchemaConstraints**(`schema`, `options`): `Promise`\<\{ `forGeneration`: [`SamplingConstraintsCallback`](../type-aliases/SamplingConstraintsCallback.md); \}\>

Defined in: [extensions/llm/utils/json/constraints.ts:33](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/utils/json/constraints.ts#L33)

Prepares structured JSON generation from a schema and the model's local tokenizer files.
Call `forGeneration()` for each generation and pass its callback as `constraints`.

## Parameters

### schema

[`JsonSchema`](../type-aliases/JsonSchema.md)

The JSON Schema document.

### options

Local tokenizer and tokenizer configuration paths.

#### tokenizerConfigPath

`string`

#### tokenizerPath

`string`

## Returns

`Promise`\<\{ `forGeneration`: [`SamplingConstraintsCallback`](../type-aliases/SamplingConstraintsCallback.md); \}\>

Compiled constraints whose `forGeneration()` method creates a fresh sampling callback.

## Throws

With code `INVALID_ARGUMENT` for unsupported schemas, schemas
with contradictory type constraints, or unsupported decoders
or `LOAD_FAILED` for invalid tokenizer files.
