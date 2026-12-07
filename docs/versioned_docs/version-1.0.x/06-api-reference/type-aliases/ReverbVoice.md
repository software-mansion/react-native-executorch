# Type Alias: ReverbVoice

> **ReverbVoice** = `object`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:96](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L96)

A voice to speak in: a reference clip's codec codes and transcript.

## Properties

### codes

> `readonly` **codes**: `BigInt64Array`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:98](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L98)

Codec codes, `[8, frames]` row-major.

***

### language

> `readonly` **language**: [`ReverbLanguage`](ReverbLanguage.md)

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:102](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L102)

The clip's language.

***

### speechFrames?

> `readonly` `optional` **speechFrames**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:104](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L104)

Frames of the clip spent speaking: without its silent edges, and with pauses over 0.5 s counted as 0.5 s.

***

### transcript

> `readonly` **transcript**: `string`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:100](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L100)

What the clip says, verbalized and normalized.
