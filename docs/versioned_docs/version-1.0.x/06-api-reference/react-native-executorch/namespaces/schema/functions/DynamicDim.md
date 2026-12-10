# Function: DynamicDim()

> **DynamicDim**(`symbol`): [`SymbolicDim`](../type-aliases/SymbolicDim.md)

Defined in: [core/schema.ts:246](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L246)

Creates a dynamic symbolic dimension. Dynamic symbols bind to range or enum
dimensions of the exported spec; repeated uses must bind to the same domain.

## Parameters

### symbol

`string`

The symbol name.

## Returns

[`SymbolicDim`](../type-aliases/SymbolicDim.md)

The symbolic dimension.
