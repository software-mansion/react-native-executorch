# Type Alias: KokoroTtsModel\<K\>

> **KokoroTtsModel**\<`K`\> = `object`

Defined in: [extensions/speech/tasks/kokoroTextToSpeech.ts:76](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/kokoroTextToSpeech.ts#L76)

Model configuration required to instantiate the Kokoro Text-to-Speech pipeline.

## Type Parameters

### K

`K` *extends* `PropertyKey`

Voice keys record constraint (strictly inferred from voices keys).

## Properties

### modelPaths

> `readonly` **modelPaths**: `object`

Defined in: [extensions/speech/tasks/kokoroTextToSpeech.ts:80](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/kokoroTextToSpeech.ts#L80)

Model sources for the 2 Kokoro sub-models.

#### durationPredictor

> `readonly` **durationPredictor**: [`ModelSource`](ModelSource.md)

Duration predictor model source.

#### synthesizer

> `readonly` **synthesizer**: [`ModelSource`](ModelSource.md)

Synthesizer model source.

***

### name

> `readonly` **name**: `"kokoro"`

Defined in: [extensions/speech/tasks/kokoroTextToSpeech.ts:78](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/kokoroTextToSpeech.ts#L78)

Discriminates this config from the other Text-to-Speech pipelines.

***

### phonemizer

> `readonly` **phonemizer**: [`PhonemizerConfig`](../react-native-executorch/namespaces/speech/type-aliases/PhonemizerConfig.md)

Defined in: [extensions/speech/tasks/kokoroTextToSpeech.ts:87](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/kokoroTextToSpeech.ts#L87)

Grapheme-to-phoneme configuration matching the model's language.

***

### voices

> `readonly` **voices**: `Record`\<`K`, `string`\>

Defined in: [extensions/speech/tasks/kokoroTextToSpeech.ts:89](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/kokoroTextToSpeech.ts#L89)

Map of voice names to local or remote voice `.bin` file paths.
