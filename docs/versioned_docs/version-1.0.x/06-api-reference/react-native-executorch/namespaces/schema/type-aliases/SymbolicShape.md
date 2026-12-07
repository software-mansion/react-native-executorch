# Type Alias: SymbolicShape

> **SymbolicShape** = readonly (`number` \| `string` \| [`SymbolicDim`](SymbolicDim.md))[]

Defined in: [core/schema.ts:226](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L226)

Shape notation accepted by [SymbolicTensor](../functions/SymbolicTensor.md): numbers become
[ConstantDim](../functions/ConstantDim.md), strings become [StaticDim](../functions/StaticDim.md), and
[SymbolicDim](SymbolicDim.md) values are used as-is.
