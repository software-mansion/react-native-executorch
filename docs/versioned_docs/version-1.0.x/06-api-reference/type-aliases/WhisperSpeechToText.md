# Type Alias: WhisperSpeechToText\<L\>

> **WhisperSpeechToText**\<`L`\> = `object`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:111](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L111)

Whisper speech-to-text task runner.

## Type Parameters

### L

`L` *extends* [`WhisperLanguage`](WhisperLanguage.md) = [`WhisperLanguage`](WhisperLanguage.md)

The language type accepted by the model.

## Properties

### dispose()

> `readonly` **dispose**: () => `void`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:115](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L115)

Releases all allocated native resources.

#### Returns

`void`

***

### stream()

> `readonly` **stream**: (`options`) => `AsyncGenerator`\<\{ `committed`: `string`; `nonCommitted`: `string`; \}\>

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:165](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L165)

Async generator for real-time microphone transcription. Feed audio with
[streamInsert](#streaminsert) and stop with [streamStop](#streamstop). Yields `{ committed,
nonCommitted }` on every VAD or transcription event: `committed` is the
finalized transcript so far; `nonCommitted` is the in-progress text that
may still change.

#### Parameters

##### options

[`WhisperStreamOptions`](WhisperStreamOptions.md)\<`L`\>

Stream options (language and optional VAD tuning).
See [WhisperStreamOptions](WhisperStreamOptions.md).

#### Returns

`AsyncGenerator`\<\{ `committed`: `string`; `nonCommitted`: `string`; \}\>

An AsyncGenerator yielding transcript updates.

#### Throws

With code `INVALID_ARGUMENT` if the language is
unsupported, `RESOURCE_BUSY` if the model is in use, or `RESOURCE_DISPOSED`
if disposed.

***

### streamInsert()

> `readonly` **streamInsert**: (`audioChunk`) => `void`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:181](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L181)

Appends a new PCM chunk to the live streaming buffer consumed by
[stream](#stream). Ignored when streaming is not active.

#### Parameters

##### audioChunk

`Float32Array`

The newly captured audio samples (16 kHz mono Float32
PCM).

#### Returns

`void`

***

### streamStop()

> `readonly` **streamStop**: () => `void`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:173](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L173)

Signals the [stream](#stream) generator to finalize the current segment and
return. Safe to call even when streaming is not active.

#### Returns

`void`

***

### transcribe()

> `readonly` **transcribe**: (`audio`, `options`, `onToken?`) => `Promise`\<`string`\>

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:131](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L131)

Asynchronously transcribes a pre-recorded mono waveform sampled at
[WHISPER\_SAMPLE\_RATE\_HZ](../variables/WHISPER_SAMPLE_RATE_HZ.md). Audio of any length is accepted; long
recordings are split at pauses the VAD finds into pieces of at most
29 s, and silence is skipped.

#### Parameters

##### audio

`Float32Array`

Raw 16 kHz mono PCM audio samples (Float32Array).

##### options

[`WhisperSttOptions`](WhisperSttOptions.md)\<`L`\>

Transcription options. See [WhisperSttOptions](WhisperSttOptions.md).

##### onToken?

(`token`) => `void`

Optional callback fired on the RN thread for each decoded
token.

#### Returns

`Promise`\<`string`\>

A promise resolving to the full transcript string.

#### Throws

With code `INVALID_ARGUMENT` if the language is
unsupported, `RESOURCE_BUSY` if the model is in use, or `RESOURCE_DISPOSED`
if disposed.

***

### transcribeStop()

> `readonly` **transcribeStop**: () => `void`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:150](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L150)

Interrupts and stops any active transcription call.

#### Returns

`void`

***

### transcribeWorklet()

> `readonly` **transcribeWorklet**: (`audio`, `options`, `onToken?`) => `string`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:141](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L141)

Synchronous version of [transcribe](#transcribe) to be executed directly on the
caller or worklet thread.

#### Parameters

##### audio

`Float32Array`

##### options

[`WhisperSttOptions`](WhisperSttOptions.md)\<`L`\>

##### onToken?

(`token`) => `void`

#### Returns

`string`
