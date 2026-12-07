# Type Alias: SamplingContext

> **SamplingContext** = `object`

Defined in: [extensions/llm/sampler.ts:13](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L13)

Contextual information available to constraint callbacks and sampling
strategies during generation.

## Properties

### generatedTokens

> `readonly` **generatedTokens**: `Int32Array`

Defined in: [extensions/llm/sampler.ts:15](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L15)

All token ids emitted so far in the current generation call.

***

### stopTokenIds?

> `readonly` `optional` **stopTokenIds**: readonly `number`[]

Defined in: [extensions/llm/sampler.ts:17](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L17)

Token IDs that stop this generation. An empty list means no automatic token stop.
