# Type Alias: SymbolicDim

> **SymbolicDim** = [`ConcreteDim`](ConcreteDim.md) \| \{ `kind`: `"static"`; `symbol`: `string`; \} \| \{ `kind`: `"dynamic"`; `symbol`: `string`; \}

Defined in: [core/schema.ts:104](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L104)

A single dimension of an allowed model spec. On top of [ConcreteDim](ConcreteDim.md)
domains, a named symbol binds to the exported spec's dimension at
validation: `static` symbols bind to constants, `dynamic` symbols to ranges
or enums. Reusing a symbol requires every occurrence to bind to the same
domain — it does NOT imply any runtime relation between the dimensions.
