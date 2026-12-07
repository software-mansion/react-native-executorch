# Type Alias: WhisperStreamOptions\<L\>

> **WhisperStreamOptions**\<`L`\> = [`WhisperSttOptions`](WhisperSttOptions.md)\<`L`\> & `object`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:80](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L80)

Options for the live-streaming transcription API.
Extends [WhisperSttOptions](WhisperSttOptions.md) with optional VAD tuning.

## Type Declaration

### vadOptions?

> `readonly` `optional` **vadOptions**: [`VadStreamOptions`](VadStreamOptions.md)

Fine-tuning knobs forwarded to the voice-activity detector. Omit to use
built-in defaults.

## Type Parameters

### L

`L` *extends* [`WhisperLanguage`](WhisperLanguage.md) = [`WhisperLanguage`](WhisperLanguage.md)
