# Function: createLLMRunner()

> **createLLMRunner**(`modelPath`, `tokenizerPath`, `modalities?`, `runtime?`): `Promise`\<[`LLMRunner`](../type-aliases/LLMRunner.md)\>

Defined in: [extensions/llm/llmRunner.ts:182](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/llmRunner.ts#L182)

Creates an ExecuTorch LLM runner instance.

Loads the model and its tokenizer, validates the model's exported methods
against the supported runner specs, and returns the matching runner.

## Parameters

### modelPath

[`ModelSource`](../../../../type-aliases/ModelSource.md)

Local program path, program with external data paths, or
initialization-only callback readers. See [ModelSource](../../../../type-aliases/ModelSource.md).

### tokenizerPath

`string`

Path to the local tokenizer file (e.g. `tokenizer.json`).

### modalities?

readonly (`"image"` \| `"audio"`)[]

List of supported input non-text modalities (e.g.
`['image']`). When omitted, defaults to text-only.

### runtime?

`WorkletRuntime`

Optional worklet runtime thread on which to load the model and
tokenizer.

## Returns

`Promise`\<[`LLMRunner`](../type-aliases/LLMRunner.md)\>

A promise resolving to the [LLMRunner](../type-aliases/LLMRunner.md) instance.
