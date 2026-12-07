# Function: SymbolicTensor()

> **SymbolicTensor**(`dtype`, `shape`): [`TensorSpec`](../type-aliases/TensorSpec.md)\<[`SymbolicDim`](../type-aliases/SymbolicDim.md)\>

Defined in: [core/schema.ts:330](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L330)

Creates a [TensorSpec](../type-aliases/TensorSpec.md) from a dtype and a [SymbolicShape](../type-aliases/SymbolicShape.md):
numbers become [ConstantDim](ConstantDim.md), strings become [StaticDim](StaticDim.md).

## Parameters

### dtype

[`DType`](../../../../type-aliases/DType.md)

The expected element data type.

### shape

[`SymbolicShape`](../type-aliases/SymbolicShape.md)

The per-dimension specs.

## Returns

[`TensorSpec`](../type-aliases/TensorSpec.md)\<[`SymbolicDim`](../type-aliases/SymbolicDim.md)\>

The tensor spec.
