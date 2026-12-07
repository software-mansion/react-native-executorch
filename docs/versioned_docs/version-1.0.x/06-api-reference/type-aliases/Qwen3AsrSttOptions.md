# Type Alias: Qwen3AsrSttOptions

> **Qwen3AsrSttOptions** = `object`

Defined in: [extensions/speech/tasks/qwen3AsrSpeechToText.ts:96](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/qwen3AsrSpeechToText.ts#L96)

Options passed to a single transcription call.

## Properties

### language?

> `readonly` `optional` **language**: [`Qwen3AsrLanguage`](Qwen3AsrLanguage.md)

Defined in: [extensions/speech/tasks/qwen3AsrSpeechToText.ts:101](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/qwen3AsrSpeechToText.ts#L101)

Language of the spoken audio. Omit to let the model detect it; set it to
skip detection and force a transcript in that language.
