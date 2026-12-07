# Type Alias: ModelSpec\<Dim\>

> **ModelSpec**\<`Dim`\> = `Record`\<`string`, [`MethodSpec`](MethodSpec.md)\<`Dim`\>\>

Defined in: [core/schema.ts:214](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L214)

Spec of a whole model, mapping method names to their [MethodSpec](MethodSpec.md).
A `SymbolicDim` spec describes allowed models; a `ConcreteDim` spec
describes an exported model.

## Type Parameters

### Dim

`Dim` *extends* [`SymbolicDim`](SymbolicDim.md)
