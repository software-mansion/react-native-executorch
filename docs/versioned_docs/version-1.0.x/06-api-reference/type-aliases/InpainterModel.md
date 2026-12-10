# Type Alias: InpainterModel

> **InpainterModel** = `object`

Defined in: [extensions/cv/tasks/inpainting.ts:59](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/inpainting.ts#L59)

Model configuration required to instantiate an inpainting task runner.

## Properties

### modelOpts

> `readonly` **modelOpts**: [`InpainterOptions`](InpainterOptions.md)

Defined in: [extensions/cv/tasks/inpainting.ts:66](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/inpainting.ts#L66)

Input preprocessing, output postprocessing and blending options.
`resizeMode` is fixed to `'stretch'`. See [InpainterOptions](InpainterOptions.md).

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/cv/tasks/inpainting.ts:61](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/inpainting.ts#L61)

Model source: a local or remote path, program and data paths, or callback loaders.
