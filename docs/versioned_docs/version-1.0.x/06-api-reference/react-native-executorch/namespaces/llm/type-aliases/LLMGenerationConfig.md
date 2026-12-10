# Type Alias: LLMGenerationConfig

> **LLMGenerationConfig** = [`SamplingConfig`](SamplingConfig.md) & `object`

Defined in: [extensions/llm/llmRunner.ts:33](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/llmRunner.ts#L33)

Configuration options for LLM text generation.

## Type Declaration

### enableThinking?

> `readonly` `optional` **enableThinking**: `boolean`

Sets `enable_thinking` in supported chat templates; ignored by raw runners.

### ignoreEos?

> `readonly` `optional` **ignoreEos**: `boolean`

Whether to ignore EOS tokens during generation.

### maxNewTokens?

> `readonly` `optional` **maxNewTokens**: `number`

Maximum number of new tokens to generate.

### prefillLen?

> `readonly` `optional` **prefillLen**: `number`

Maximum tokens per decoder prefill call. Defaults to the model's maximum sequence length.
