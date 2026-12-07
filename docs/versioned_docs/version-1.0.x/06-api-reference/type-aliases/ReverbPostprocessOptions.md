# Type Alias: ReverbPostprocessOptions

> **ReverbPostprocessOptions** = `object`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:150](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L150)

Per-chunk post-processing; the defaults are Voice Studio's.

## Properties

### enabled?

> `readonly` `optional` **enabled**: `boolean`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:152](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L152)

`false` returns the raw decoder output. Defaults to `true`.

***

### endCut?

> `readonly` `optional` **endCut**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:154](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L154)

Seconds cut from the end. Defaults to 0.2.

***

### keep?

> `readonly` `optional` **keep**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:158](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L158)

Seconds of silence kept at each edge. Defaults to 0.1.

***

### silenceThreshold?

> `readonly` `optional` **silenceThreshold**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:156](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L156)

Level in dBFS below which an edge window is silent. Defaults to -50.
