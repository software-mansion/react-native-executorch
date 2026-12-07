# Type Alias: ReverbTtsChunk

> **ReverbTtsChunk** = `object`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:192](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L192)

Audio chunk yielded by [ReverbTextToSpeech.synthesize](ReverbTextToSpeech.md#synthesize).

## Properties

### audio

> `readonly` **audio**: `Float32Array`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:194](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L194)

Float32 PCM samples in `[-1, 1]`.

***

### chunkIndex

> `readonly` **chunkIndex**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:200](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L200)

Zero-based index of this chunk.

***

### duration

> `readonly` **duration**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:198](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L198)

Duration in seconds.

***

### sampleRate

> `readonly` **sampleRate**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:196](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L196)

Sampling rate in Hz.

***

### totalChunks

> `readonly` **totalChunks**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:202](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L202)

Number of chunks the text was split into.
