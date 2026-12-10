# Type Alias: WhisperSttModel\<L\>

> **WhisperSttModel**\<`L`\> = `object`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:93](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L93)

Paths and metadata required to instantiate a Whisper speech-to-text model.

## Type Parameters

### L

`L` *extends* [`WhisperLanguage`](WhisperLanguage.md) = [`WhisperLanguage`](WhisperLanguage.md)

## Properties

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:97](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L97)

Local path or remote URL of the `.pte` model.

***

### name?

> `readonly` `optional` **name**: `"whisper"`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:95](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L95)

Pipeline tag, which tells [useSpeechToText](../functions/useSpeechToText.md) which runner to build.

***

### supportedLanguages

> `readonly` **supportedLanguages**: readonly `L`[]

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:101](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L101)

List of supported language codes for this model.

***

### tokenizerPath

> `readonly` **tokenizerPath**: `string`

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:99](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L99)

Local path or remote URL of the tokenizer file.

***

### vadModel

> `readonly` **vadModel**: [`FsmnVadModel`](FsmnVadModel.md)

Defined in: [extensions/speech/tasks/whisperSpeechToText.ts:103](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/whisperSpeechToText.ts#L103)

VAD model configuration used for speech segmentation.
