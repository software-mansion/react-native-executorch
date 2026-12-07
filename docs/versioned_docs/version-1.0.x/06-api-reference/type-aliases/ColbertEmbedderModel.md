# Type Alias: ColbertEmbedderModel

> **ColbertEmbedderModel** = `object`

Defined in: [extensions/nlp/tasks/colbertEmbedding.ts:68](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/colbertEmbedding.ts#L68)

Model configuration required to instantiate a ColBERT embedder.

## Properties

### modelOpts

> `readonly` **modelOpts**: [`ColbertEmbedderOptions`](ColbertEmbedderOptions.md)

Defined in: [extensions/nlp/tasks/colbertEmbedding.ts:74](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/colbertEmbedding.ts#L74)

Tokenization settings of the model. See [ColbertEmbedderOptions](ColbertEmbedderOptions.md).

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/nlp/tasks/colbertEmbedding.ts:70](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/colbertEmbedding.ts#L70)

Model source: a local or remote path, program and data paths, or callback loaders.

***

### tokenizerPath

> `readonly` **tokenizerPath**: `string`

Defined in: [extensions/nlp/tasks/colbertEmbedding.ts:72](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/colbertEmbedding.ts#L72)

Local path or remote URL of the tokenizer file.
