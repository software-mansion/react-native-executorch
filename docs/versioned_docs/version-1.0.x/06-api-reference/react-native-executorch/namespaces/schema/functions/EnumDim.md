# Function: EnumDim()

> **EnumDim**(`choices`): [`ConcreteDim`](../type-aliases/ConcreteDim.md)

Defined in: [core/schema.ts:276](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L276)

Creates an enumerated dimension matching one of `choices`.

## Parameters

### choices

readonly `number`[]

The allowed dimension sizes.

## Returns

[`ConcreteDim`](../type-aliases/ConcreteDim.md)

The concrete dimension.

## Throws

With code `INVALID_ARGUMENT` if any
choice is not a positive integer.
