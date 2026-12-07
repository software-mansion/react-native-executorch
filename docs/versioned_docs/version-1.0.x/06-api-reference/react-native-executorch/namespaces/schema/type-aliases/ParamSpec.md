# Type Alias: ParamSpec\<Dim\>

> **ParamSpec**\<`Dim`\> = [`TensorSpec`](TensorSpec.md)\<`Dim`\> \| \{ `kind`: `Exclude`\<[`ExecuTorchTag`](ExecuTorchTag.md), `"Tensor"`\>; \}

Defined in: [core/schema.ts:142](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L142)

Spec of a single input or output parameter of a method — either a
[TensorSpec](TensorSpec.md) or a primitive ExecuTorch value tag (`Int`, `Bool`, ...).

## Type Parameters

### Dim

`Dim` *extends* [`SymbolicDim`](SymbolicDim.md)
