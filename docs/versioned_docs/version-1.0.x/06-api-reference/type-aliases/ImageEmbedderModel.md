# Type Alias: ImageEmbedderModel

> **ImageEmbedderModel** = `object`

Defined in: [extensions/cv/tasks/imageEmbedding.ts:20](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/imageEmbedding.ts#L20)

Model configuration required to instantiate an image embedder task runner.

## Properties

### modelOpts

> `readonly` **modelOpts**: [`ImagePreprocessorOptions`](../react-native-executorch/namespaces/cv/type-aliases/ImagePreprocessorOptions.md)

Defined in: [extensions/cv/tasks/imageEmbedding.ts:28](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/imageEmbedding.ts#L28)

Image preprocessing (resize, color conversion, normalization) for embedding
models.
See [ImagePreprocessorOptions](../react-native-executorch/namespaces/cv/type-aliases/ImagePreprocessorOptions.md).

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/cv/tasks/imageEmbedding.ts:22](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/imageEmbedding.ts#L22)

Model source: a local or remote path, program and data paths, or callback loaders.
