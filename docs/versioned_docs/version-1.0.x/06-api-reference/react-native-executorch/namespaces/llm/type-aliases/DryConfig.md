# Type Alias: DryConfig

> **DryConfig** = `object`

Defined in: [extensions/llm/sampler.ts:52](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L52)

Configuration options for Don't Repeat Yourself (DRY) repetition penalty.

Penalizes tokens that would extend an already repeated n-gram sequence.

## Properties

### allowedLength?

> `readonly` `optional` **allowedLength**: `number`

Defined in: [extensions/llm/sampler.ts:64](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L64)

Minimum match length before penalty is applied. Defaults to 2.

***

### base?

> `readonly` `optional` **base**: `number`

Defined in: [extensions/llm/sampler.ts:60](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L60)

Exponential penalty base. Defaults to 1.75.

***

### multiplier

> `readonly` **multiplier**: `number`

Defined in: [extensions/llm/sampler.ts:56](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L56)

Multiplier penalty factor (e.g. 0.8). Set to 0 to disable.

***

### penaltyLastN?

> `readonly` `optional` **penaltyLastN**: `number`

Defined in: [extensions/llm/sampler.ts:69](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L69)

Maximum number of recent tokens to consider (window). Defaults to -1
(entire context).

***

### sequenceBreakers?

> `readonly` `optional` **sequenceBreakers**: `Int32Array`

Defined in: [extensions/llm/sampler.ts:73](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L73)

Sequence-breaking token IDs (e.g. newlines) that reset n-gram matching.
