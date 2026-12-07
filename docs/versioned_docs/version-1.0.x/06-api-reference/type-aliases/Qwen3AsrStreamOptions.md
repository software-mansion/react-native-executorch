# Type Alias: Qwen3AsrStreamOptions

> **Qwen3AsrStreamOptions** = [`Qwen3AsrSttOptions`](Qwen3AsrSttOptions.md) & `object`

Defined in: [extensions/speech/tasks/qwen3AsrSpeechToText.ts:109](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/qwen3AsrSpeechToText.ts#L109)

Options for the live-streaming transcription API.
Extends [Qwen3AsrSttOptions](Qwen3AsrSttOptions.md) with optional VAD tuning.

## Type Declaration

### vadOptions?

> `readonly` `optional` **vadOptions**: [`VadStreamOptions`](VadStreamOptions.md)

Fine-tuning knobs forwarded to the voice-activity detector. Omit to use
built-in defaults.
