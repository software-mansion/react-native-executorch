# Type Alias: TensorSpec\<Dim\>

> **TensorSpec**\<`Dim`\> = `object`

Defined in: [core/schema.ts:114](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L114)

Spec of a tensor parameter: the expected element `dtype` and one
dimension spec per axis.

## Type Parameters

### Dim

`Dim` *extends* [`SymbolicDim`](SymbolicDim.md)

## Properties

### dtype

> `readonly` **dtype**: [`DType`](../../../../type-aliases/DType.md)

Defined in: [core/schema.ts:116](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L116)

***

### kind

> `readonly` **kind**: `"Tensor"`

Defined in: [core/schema.ts:115](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L115)

***

### shape

> `readonly` **shape**: readonly `Dim`[]

Defined in: [core/schema.ts:117](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L117)
