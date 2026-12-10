# Type Alias: SamplingConstraints

> **SamplingConstraints** = `object`

Defined in: [extensions/llm/sampler.ts:25](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L25)

Constraints returned by a [SamplingConstraintsCallback](SamplingConstraintsCallback.md) to constrain token
selection.

## Properties

### allowedTokens?

> `readonly` `optional` **allowedTokens**: `Int32Array`

Defined in: [extensions/llm/sampler.ts:30](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L30)

If specified, only these tokens are allowed. All other token logits are
masked to `-Infinity`.

***

### bannedTokens?

> `readonly` `optional` **bannedTokens**: `Int32Array`

Defined in: [extensions/llm/sampler.ts:35](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/sampler.ts#L35)

If specified, these tokens are forbidden. Their logits are masked to
`-Infinity`.
