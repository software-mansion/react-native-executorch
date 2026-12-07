# Type Alias: SamplingConstraintsCallback()

> **SamplingConstraintsCallback** = (`ctx`) => [`SamplingConstraints`](SamplingConstraints.md) \| `undefined`

Defined in: [extensions/llm/sampler.ts:44](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L44)

Callback invoked before token selection to dynamically apply token constraints.

## Parameters

### ctx

[`SamplingContext`](SamplingContext.md)

Generation context containing emitted tokens.

## Returns

[`SamplingConstraints`](SamplingConstraints.md) \| `undefined`

Constraints specifying allowed or banned tokens.
