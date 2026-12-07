# Type Alias: ReverbTtsModel\<K\>

> **ReverbTtsModel**\<`K`\> = `object`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:112](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L112)

Model configuration of the Reverb Text-to-Speech pipeline.

## Type Parameters

### K

`K` *extends* `PropertyKey` = `never`

Preset voice keys.

## Properties

### modelPaths

> `readonly` **modelPaths**: `object`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:116](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L116)

Local or remote paths to the `.pte` programs.

#### backbone

> `readonly` **backbone**: `string`

The backbone: `prefill`, `step` and `polish`, or `prefill` and `step` methods of fixed sizes.

#### codecDecoder

> `readonly` **codecDecoder**: `string`

The codec decoder: codes to audio.

#### codecEncoder?

> `readonly` `optional` **codecEncoder**: `string`

The codec encoder: audio to codes. Only `encodeVoice` loads it.

***

### name

> `readonly` **name**: `"reverb"`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:114](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L114)

Discriminates this config from the other Text-to-Speech pipelines.

***

### tokenizerPath

> `readonly` **tokenizerPath**: `string`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:125](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L125)

Local or remote path to `tokenizer.json`.

***

### voices?

> `readonly` `optional` **voices**: `Record`\<`K`, `string`\>

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:127](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L127)

Preset voices: name to `{ codes, transcript, language }` JSON file.
