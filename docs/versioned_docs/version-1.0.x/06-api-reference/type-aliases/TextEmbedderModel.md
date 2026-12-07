# Type Alias: TextEmbedderModel

> **TextEmbedderModel** = `object`

Defined in: [extensions/nlp/tasks/textEmbedding.ts:27](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/textEmbedding.ts#L27)

Model configuration required to instantiate a text embedder task runner.

## Properties

### defaultPrompt?

> `readonly` `optional` **defaultPrompt**: `string`

Defined in: [extensions/nlp/tasks/textEmbedding.ts:33](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/textEmbedding.ts#L33)

Optional default prompt prefix added to input text before embedding.

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/nlp/tasks/textEmbedding.ts:29](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/textEmbedding.ts#L29)

Model source: a local or remote path, program and data paths, or callback loaders.

***

### tokenizerPath

> `readonly` **tokenizerPath**: `string`

Defined in: [extensions/nlp/tasks/textEmbedding.ts:31](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/textEmbedding.ts#L31)

Local path or remote URL of the tokenizer file.
