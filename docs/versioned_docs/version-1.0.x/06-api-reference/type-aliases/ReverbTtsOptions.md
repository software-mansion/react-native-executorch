# Type Alias: ReverbTtsOptions\<K\>

> **ReverbTtsOptions**\<`K`\> = `object`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:166](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L166)

Per-call options of Reverb synthesis.

## Type Parameters

### K

`K` *extends* `PropertyKey` = `never`

Preset voice keys.

## Properties

### language

> `readonly` **language**: [`ReverbLanguage`](ReverbLanguage.md)

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:170](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L170)

Language of the text.

***

### maxChunkDuration?

> `readonly` `optional` **maxChunkDuration**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:181](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L181)

Max seconds of speech per chunk. Defaults to 20, or to the models' limit when that is shorter.

***

### pace?

> `readonly` `optional` **pace**: `"speech"` \| `"recording"`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:179](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L179)

The way we estimate duration of the output sample.
The duration is relative to the reference length, which we can be measured it two ways:
`'speech'`: we count only speech frames and inner pauses not longer than 0.5s
`'recording'`: we count the whole clip, pauses and prefix/suffix silence included.

***

### postprocess?

> `readonly` `optional` **postprocess**: [`ReverbPostprocessOptions`](ReverbPostprocessOptions.md)

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:183](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L183)

Post-processing of each chunk's audio.

***

### sampling?

> `readonly` `optional` **sampling**: [`ReverbSamplingOptions`](ReverbSamplingOptions.md)

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:185](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L185)

Sampler settings.

***

### speed?

> `readonly` `optional` **speed**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:172](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L172)

Speech speed factor, 0.5 to 2.0. Defaults to 1.0.

***

### voice

> `readonly` **voice**: `K` \| [`ReverbVoice`](ReverbVoice.md)

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:168](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L168)

A preset voice key, or a [ReverbVoice](ReverbVoice.md) from `encodeVoice`.
