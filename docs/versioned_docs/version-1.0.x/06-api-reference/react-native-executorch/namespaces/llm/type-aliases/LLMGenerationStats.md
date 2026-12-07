# Type Alias: LLMGenerationStats

> **LLMGenerationStats** = `object`

Defined in: [extensions/llm/llmRunner.ts:61](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/llmRunner.ts#L61)

Execution and performance statistics for a generation call.

## Properties

### durationMs

> `readonly` **durationMs**: `number`

Defined in: [extensions/llm/llmRunner.ts:65](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/llmRunner.ts#L65)

Duration in milliseconds spent in decode generation.

***

### numTokens

> `readonly` **numTokens**: `number`

Defined in: [extensions/llm/llmRunner.ts:63](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/llmRunner.ts#L63)

Number of newly generated tokens.

***

### prefill

> `readonly` **prefill**: [`LLMPrefillStats`](LLMPrefillStats.md)

Defined in: [extensions/llm/llmRunner.ts:69](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/llmRunner.ts#L69)

Performance statistics of the prefill phase.

***

### tokensPerSecond

> `readonly` **tokensPerSecond**: `number`

Defined in: [extensions/llm/llmRunner.ts:67](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/llmRunner.ts#L67)

Generation throughput in tokens per second.
