# Function: loadTokenizer()

> **loadTokenizer**(`tokenizerPath`): [`Tokenizer`](../type-aliases/Tokenizer.md)

Defined in: [extensions/nlp/tokenizer.ts:106](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tokenizer.ts#L106)

Loads a HuggingFace tokenizer from a local `tokenizer.json` file.

## Parameters

### tokenizerPath

`string`

Absolute local path to a `tokenizer.json` file.

## Returns

[`Tokenizer`](../type-aliases/Tokenizer.md)

The loaded native [Tokenizer](../type-aliases/Tokenizer.md) instance.

## Throws

With code `LOAD_FAILED` if the tokenizer file
fails to load or parse.
