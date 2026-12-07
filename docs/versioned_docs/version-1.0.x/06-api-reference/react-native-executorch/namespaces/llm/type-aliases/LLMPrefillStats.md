# Type Alias: LLMPrefillStats

> **LLMPrefillStats** = `object`

Defined in: [extensions/llm/llmRunner.ts:48](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/llmRunner.ts#L48)

Execution and performance statistics for a prefill phase.

## Properties

### durationMs

> `readonly` **durationMs**: `number`

Defined in: [extensions/llm/llmRunner.ts:52](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/llmRunner.ts#L52)

Duration in milliseconds spent in prefill.

***

### numTokens

> `readonly` **numTokens**: `number`

Defined in: [extensions/llm/llmRunner.ts:50](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/llmRunner.ts#L50)

Number of tokens processed during prefill.

***

### tokensPerSecond

> `readonly` **tokensPerSecond**: `number`

Defined in: [extensions/llm/llmRunner.ts:54](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/llmRunner.ts#L54)

Prefill throughput in tokens per second.
