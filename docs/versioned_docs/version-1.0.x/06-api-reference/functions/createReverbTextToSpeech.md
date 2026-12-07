# Function: createReverbTextToSpeech()

> **createReverbTextToSpeech**\<`K`\>(`config`, `runtime?`): `Promise`\<[`ReverbTextToSpeech`](../type-aliases/ReverbTextToSpeech.md)\<`K`\>\>

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:321](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L321)

Creates a Reverb Text-to-Speech pipeline: speech in the voice of a short
recording, in 7 languages.

## Type Parameters

### K

`K` *extends* `PropertyKey` = `never`

Preset voice keys (inferred from `config.voices`).

## Parameters

### config

[`ReverbTtsModel`](../type-aliases/ReverbTtsModel.md)\<`K`\>

Paths to the programs, tokenizer, and voices. See
[ReverbTtsModel](../type-aliases/ReverbTtsModel.md).

### runtime?

`WorkletRuntime`

Optional worklet runtime to run inference on.

## Returns

`Promise`\<[`ReverbTextToSpeech`](../type-aliases/ReverbTextToSpeech.md)\<`K`\>\>

The [ReverbTextToSpeech](../type-aliases/ReverbTextToSpeech.md) runner.

## Throws

With code `LOAD_FAILED` if an asset fails to
load, or `SCHEMA_MISMATCH` if a program does not match Reverb's.
