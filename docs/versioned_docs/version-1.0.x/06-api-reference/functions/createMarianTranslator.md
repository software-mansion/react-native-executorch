# Function: createMarianTranslator()

> **createMarianTranslator**(`config`, `runtime?`): `Promise`\<[`MarianTranslator`](../type-aliases/MarianTranslator.md)\>

Defined in: [extensions/nlp/tasks/marianTranslation.ts:87](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/marianTranslation.ts#L87)

Creates a translator for Marian encoder-decoder models such as Opus-MT.

The source sentence is encoded once into per-layer cross-attention keys and
values, then decoded greedily one token at a time, starting from the pad
token, until the end-of-sentence token. Sentences longer than the model's
maximum source length are truncated.

## Parameters

### config

[`MarianTranslatorModel`](../type-aliases/MarianTranslatorModel.md)

Model and tokenizer paths. See [MarianTranslatorModel](../type-aliases/MarianTranslatorModel.md).

### runtime?

`WorkletRuntime`

Optional worklet runtime thread on which to run the model
execution.

## Returns

`Promise`\<[`MarianTranslator`](../type-aliases/MarianTranslator.md)\>

A promise resolving to the instantiated [MarianTranslator](../type-aliases/MarianTranslator.md).

## Throws

With code `LOAD_FAILED` if the model or
tokenizer fails to load, or `SCHEMA_MISMATCH` if the model schema does not
match the Marian specification.
