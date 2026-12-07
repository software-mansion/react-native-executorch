# Function: createQwen3AsrSpeechToText()

> **createQwen3AsrSpeechToText**(`config`, `runtime?`): `Promise`\<[`Qwen3AsrSpeechToText`](../type-aliases/Qwen3AsrSpeechToText.md)\>

Defined in: [extensions/speech/tasks/qwen3AsrSpeechToText.ts:279](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/qwen3AsrSpeechToText.ts#L279)

Loads a Qwen3-ASR model and returns a set of transcription helpers.

## Parameters

### config

[`Qwen3AsrSttModel`](../type-aliases/Qwen3AsrSttModel.md)

Model paths and VAD configuration. See [Qwen3AsrSttModel](../type-aliases/Qwen3AsrSttModel.md).

### runtime?

`WorkletRuntime`

Optional worklet runtime thread on which to run the model
execution.

## Returns

`Promise`\<[`Qwen3AsrSpeechToText`](../type-aliases/Qwen3AsrSpeechToText.md)\>

A promise resolving to the instantiated [Qwen3AsrSpeechToText](../type-aliases/Qwen3AsrSpeechToText.md)
runner.

## Throws

With code `LOAD_FAILED` if the model, tokenizer,
or VAD fails to load, or `SCHEMA_MISMATCH` if model schemas do not match the
Qwen3-ASR specification.
