# Type Alias: Qwen3AsrSttModel

> **Qwen3AsrSttModel** = `object`

Defined in: [extensions/speech/tasks/qwen3AsrSpeechToText.ts:121](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/qwen3AsrSpeechToText.ts#L121)

Paths required to instantiate a Qwen3-ASR speech-to-text model.

## Properties

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/speech/tasks/qwen3AsrSpeechToText.ts:125](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/qwen3AsrSpeechToText.ts#L125)

Local path or remote URL of the `.pte` model.

***

### name

> `readonly` **name**: `"qwen3-asr"`

Defined in: [extensions/speech/tasks/qwen3AsrSpeechToText.ts:123](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/qwen3AsrSpeechToText.ts#L123)

Pipeline tag, which tells [useSpeechToText](../functions/useSpeechToText.md) which runner to build.

***

### tokenizerPath

> `readonly` **tokenizerPath**: `string`

Defined in: [extensions/speech/tasks/qwen3AsrSpeechToText.ts:127](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/qwen3AsrSpeechToText.ts#L127)

Local path or remote URL of the `tokenizer.json` file.

***

### vadModel

> `readonly` **vadModel**: [`FsmnVadModel`](FsmnVadModel.md)

Defined in: [extensions/speech/tasks/qwen3AsrSpeechToText.ts:129](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/qwen3AsrSpeechToText.ts#L129)

VAD model configuration used for speech segmentation.
