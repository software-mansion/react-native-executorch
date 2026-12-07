# Type Alias: StyleTransferModel

> **StyleTransferModel** = `object`

Defined in: [extensions/cv/tasks/styleTransfer.ts:42](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/styleTransfer.ts#L42)

Model configuration required to instantiate a style transfer task runner.

## Properties

### modelOpts

> `readonly` **modelOpts**: [`StyleTransferOptions`](StyleTransferOptions.md)

Defined in: [extensions/cv/tasks/styleTransfer.ts:50](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/styleTransfer.ts#L50)

Input preprocessing and output postprocessing (normalization back to uint8,
interpolation). `resizeMode` is fixed to `'stretch'`.
See [StyleTransferOptions](StyleTransferOptions.md).

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/cv/tasks/styleTransfer.ts:44](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/styleTransfer.ts#L44)

Model source: a local or remote path, program and data paths, or callback loaders.
