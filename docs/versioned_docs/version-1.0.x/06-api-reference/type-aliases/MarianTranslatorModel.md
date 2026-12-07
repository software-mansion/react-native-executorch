# Type Alias: MarianTranslatorModel

> **MarianTranslatorModel** = `object`

Defined in: [extensions/nlp/tasks/marianTranslation.ts:41](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/marianTranslation.ts#L41)

Paths and metadata required to instantiate a Marian (Opus-MT) translator.
Each model translates one fixed language pair.

## Properties

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/nlp/tasks/marianTranslation.ts:45](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/marianTranslation.ts#L45)

Model source: a local or remote path, program and data paths, or callback loaders.

***

### name

> `readonly` **name**: `"marian"`

Defined in: [extensions/nlp/tasks/marianTranslation.ts:43](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/marianTranslation.ts#L43)

Identifies the pipeline this config belongs to.

***

### sourceLanguage

> `readonly` **sourceLanguage**: `string`

Defined in: [extensions/nlp/tasks/marianTranslation.ts:49](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/marianTranslation.ts#L49)

ISO 639-1 code of the language the model translates from.

***

### targetLanguage

> `readonly` **targetLanguage**: `string`

Defined in: [extensions/nlp/tasks/marianTranslation.ts:51](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/marianTranslation.ts#L51)

ISO 639-1 code of the language the model translates to.

***

### tokenizerPath

> `readonly` **tokenizerPath**: `string`

Defined in: [extensions/nlp/tasks/marianTranslation.ts:47](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/marianTranslation.ts#L47)

Local path or remote URL of the tokenizer file.
