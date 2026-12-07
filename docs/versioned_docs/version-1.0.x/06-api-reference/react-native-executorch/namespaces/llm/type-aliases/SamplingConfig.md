# Type Alias: SamplingConfig

> **SamplingConfig** = `object`

Defined in: [extensions/llm/sampler.ts:97](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L97)

Configuration options for LLM token sampling.

## Properties

### constraints?

> `readonly` `optional` **constraints**: [`SamplingConstraintsCallback`](SamplingConstraintsCallback.md)

Defined in: [extensions/llm/sampler.ts:131](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L131)

Optional callback for dynamic token constraints and guided decoding (e.g.
JSON schemas, grammars, choice whitelists, stop tokens).

***

### dry?

> `readonly` `optional` **dry**: [`DryConfig`](DryConfig.md)

Defined in: [extensions/llm/sampler.ts:124](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L124)

Configuration for Don't Repeat Yourself (DRY) repetition penalty.

***

### minP?

> `readonly` `optional` **minP**: `number`

Defined in: [extensions/llm/sampler.ts:108](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L108)

Minimum token probability relative to the most likely token, in `[0, 1)`. Defaults to 0.05.

***

### penaltyLastN?

> `readonly` `optional` **penaltyLastN**: `number`

Defined in: [extensions/llm/sampler.ts:118](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L118)

Maximum number of recent tokens to consider for repetition penalty.
Defaults to -1 (entire context).

***

### repetitionPenalty?

> `readonly` `optional` **repetitionPenalty**: `number`

Defined in: [extensions/llm/sampler.ts:113](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L113)

Penalty applied to previously generated tokens. Values greater than 1
discourage repetition. Defaults to 1.0 (disabled).

***

### seed?

> `readonly` `optional` **seed**: `number`

Defined in: [extensions/llm/sampler.ts:122](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L122)

Optional RNG seed for deterministic sampling. Must be a non-negative 32-bit integer.

***

### temperature?

> `readonly` `optional` **temperature**: `number`

Defined in: [extensions/llm/sampler.ts:102](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L102)

Sampling temperature. Values below 1 sharpen the distribution, while values
above 1 flatten it. Set to 0 for greedy decoding. Defaults to 0.8.

***

### topK?

> `readonly` `optional` **topK**: `number`

Defined in: [extensions/llm/sampler.ts:104](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L104)

Number of highest-probability tokens to retain, `>= 1`. Use `1` for greedy decoding. Defaults to 40.

***

### topP?

> `readonly` `optional` **topP**: `number`

Defined in: [extensions/llm/sampler.ts:106](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L106)

Cumulative probability threshold for nucleus sampling, in `(0, 1]`. Defaults to 0.95.

***

### xtc?

> `readonly` `optional` **xtc**: [`XTCConfig`](XTCConfig.md)

Defined in: [extensions/llm/sampler.ts:126](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L126)

Configuration for Exclude Top Choices (XTC) sampling.
