# Type Alias: ReverbTextToSpeech\<K\>

> **ReverbTextToSpeech**\<`K`\> = `object`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:210](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L210)

Reverb text-to-speech task runner.

## Type Parameters

### K

`K` *extends* `PropertyKey` = `never`

Preset voice keys.

## Properties

### dispose()

> `readonly` **dispose**: () => `void`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:212](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L212)

Releases all native resources.

#### Returns

`void`

***

### encodeVoice()

> `readonly` **encodeVoice**: (`audio`, `transcript`, `language`) => `Promise`\<[`ReverbVoice`](ReverbVoice.md)\>

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:223](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L223)

Encodes a recording into a voice, loading the codec encoder on first use.

#### Parameters

##### audio

`Float32Array`

24 kHz mono PCM, 1 to 20 s.

##### transcript

`string`

What the recording says.

##### language

[`ReverbLanguage`](ReverbLanguage.md)

The recording's language.

#### Returns

`Promise`\<[`ReverbVoice`](ReverbVoice.md)\>

The voice.

#### Throws

With code `INVALID_ARGUMENT` on a bad argument,
or `INVALID_STATE` without a codec encoder

***

### synthesize()

> `readonly` **synthesize**: (`text`, `options`) => `AsyncGenerator`\<[`ReverbTtsChunk`](ReverbTtsChunk.md)\>

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:237](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L237)

Streams synthesized audio, one chunk of text at a time.

#### Parameters

##### text

`string`

The text to speak.

##### options

[`ReverbTtsOptions`](ReverbTtsOptions.md)\<`K`\>

See [ReverbTtsOptions](ReverbTtsOptions.md).

#### Returns

`AsyncGenerator`\<[`ReverbTtsChunk`](ReverbTtsChunk.md)\>

An AsyncGenerator of [ReverbTtsChunk](ReverbTtsChunk.md)s.

#### Throws

With code `INVALID_ARGUMENT` on a bad argument,
`INVALID_STATE` if a synthesis is running, `RESOURCE_BUSY` if the model is in use

***

### synthesizeStop()

> `readonly` **synthesizeStop**: () => `void`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:243](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L243)

Cancels an in-flight synthesis.

#### Returns

`void`
