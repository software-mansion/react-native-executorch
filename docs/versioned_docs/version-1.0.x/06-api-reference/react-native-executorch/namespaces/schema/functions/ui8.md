# Function: ui8()

> **ui8**(...`shape`): [`TensorSpec`](../type-aliases/TensorSpec.md)\<[`SymbolicDim`](../type-aliases/SymbolicDim.md)\>

Defined in: [core/schema.ts:373](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L373)

Shorthand for `SymbolicTensor('uint8', shape)`.

## Parameters

### shape

...[`SymbolicShape`](../type-aliases/SymbolicShape.md)

Dimension sizes of the tensor.

## Returns

[`TensorSpec`](../type-aliases/TensorSpec.md)\<[`SymbolicDim`](../type-aliases/SymbolicDim.md)\>

A [SymbolicTensor](SymbolicTensor.md) with `uint8` data type.
