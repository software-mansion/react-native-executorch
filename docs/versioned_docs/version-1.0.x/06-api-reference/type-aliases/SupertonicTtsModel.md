# Type Alias: SupertonicTtsModel\<K\>

> **SupertonicTtsModel**\<`K`\> = `object`

Defined in: [extensions/speech/tasks/supertonicTextToSpeech.ts:74](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/supertonicTextToSpeech.ts#L74)

Model configuration required to instantiate the Supertonic Text-to-Speech
pipeline.

## Type Parameters

### K

`K` *extends* `PropertyKey`

Voice style keys record constraint (strictly inferred from
voiceStyles keys).

## Properties

### modelPaths

> `readonly` **modelPaths**: `object`

Defined in: [extensions/speech/tasks/supertonicTextToSpeech.ts:78](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/supertonicTextToSpeech.ts#L78)

Model sources for the 4 Supertonic sub-models.

#### durationPredictor

> `readonly` **durationPredictor**: [`ModelSource`](ModelSource.md)

Duration predictor model source.

#### textEncoder

> `readonly` **textEncoder**: [`ModelSource`](ModelSource.md)

Text encoder model source.

#### vectorEstimator

> `readonly` **vectorEstimator**: [`ModelSource`](ModelSource.md)

Vector estimator model source.

#### vocoder

> `readonly` **vocoder**: [`ModelSource`](ModelSource.md)

Vocoder model source.

***

### name

> `readonly` **name**: `"supertonic"`

Defined in: [extensions/speech/tasks/supertonicTextToSpeech.ts:76](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/supertonicTextToSpeech.ts#L76)

Discriminates this config from the other Text-to-Speech pipelines.

***

### unicodeIndexerPath

> `readonly` **unicodeIndexerPath**: `string`

Defined in: [extensions/speech/tasks/supertonicTextToSpeech.ts:89](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/supertonicTextToSpeech.ts#L89)

Local or remote path to the `unicode_indexer.json` character mapping file.

***

### voiceStyles

> `readonly` **voiceStyles**: `Record`\<`K`, `string`\>

Defined in: [extensions/speech/tasks/supertonicTextToSpeech.ts:91](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/supertonicTextToSpeech.ts#L91)

Map of voice style names to local or remote JSON file paths.
