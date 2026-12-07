# Type Alias: WhisperSttOptions\<L\>

> **WhisperSttOptions**\<`L`\> = `object`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:66](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L66)

Options passed to a single transcription call.

## Type Parameters

### L

`L` *extends* [`WhisperLanguage`](WhisperLanguage.md) = [`WhisperLanguage`](WhisperLanguage.md)

## Properties

### language

> `readonly` **language**: `L`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:72](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L72)

Whisper language code of the spoken audio. Must be one of
the [WhisperLanguage](WhisperLanguage.md) values declared in the model's
`supportedLanguages` list.
