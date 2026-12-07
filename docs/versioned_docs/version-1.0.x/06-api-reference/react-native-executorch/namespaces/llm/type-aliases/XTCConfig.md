# Type Alias: XTCConfig

> **XTCConfig** = `object`

Defined in: [extensions/llm/sampler.ts:80](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L80)

Configuration options for Exclude Top Choices (XTC) sampling.

## Properties

### probability

> `readonly` **probability**: `number`

Defined in: [extensions/llm/sampler.ts:86](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L86)

Probability of excluding the top choice when multiple candidates meet the
threshold, in `[0, 1]`. Required: it is the knob that turns XTC on, so it
has no default — a `0` default would make an enabled `xtc` a silent no-op.

***

### threshold?

> `readonly` `optional` **threshold**: `number`

Defined in: [extensions/llm/sampler.ts:90](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L90)

Probability threshold for plausible tokens, in `[0, 0.5]`. Defaults to 0.1.
