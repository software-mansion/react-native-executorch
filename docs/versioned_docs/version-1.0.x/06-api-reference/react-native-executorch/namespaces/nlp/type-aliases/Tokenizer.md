# Type Alias: Tokenizer

> **Tokenizer** = `object`

Defined in: [extensions/nlp/tokenizer.ts:14](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tokenizer.ts#L14)

A native HuggingFace-compatible tokenizer instance backed by a JSI host
object. All methods are synchronous and worklet-compatible.

## Properties

### path

> `readonly` **path**: `string`

Defined in: [extensions/nlp/tokenizer.ts:16](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tokenizer.ts#L16)

Absolute local file path of the loaded `tokenizer.json`.

## Methods

### decode()

> **decode**(`tokens`, `skipSpecialTokens?`): `string`

Defined in: [extensions/nlp/tokenizer.ts:40](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tokenizer.ts#L40)

Decodes token ids back into a string.

#### Parameters

##### tokens

`Int32Array`

The token ids to decode (as an `Int32Array`).

##### skipSpecialTokens?

`boolean`

Whether to omit special tokens. Defaults to `true`.

#### Returns

`string`

The decoded text string.

#### Throws

With code `EXECUTION_FAILED` if decoding fails,
`RESOURCE_BUSY` if the tokenizer is in use, or `RESOURCE_DISPOSED` if
disposed.

***

### dispose()

> **dispose**(): `void`

Defined in: [extensions/nlp/tokenizer.ts:89](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tokenizer.ts#L89)

Releases the native tokenizer resources. The instance must not be used
afterwards.

#### Returns

`void`

#### Throws

With code `RESOURCE_DISPOSED` if the tokenizer
has already been disposed.

***

### encode()

> **encode**(`text`): `Int32Array`

Defined in: [extensions/nlp/tokenizer.ts:29](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tokenizer.ts#L29)

Encodes a string into token ids. Special tokens from the `tokenizer.json`
post_processor (e.g. `[CLS]`/`[SEP]` or BOS/EOS) are not added. The
`truncation` and `padding` settings of `tokenizer.json` still apply.
Special tokens written in `text` are still encoded.

#### Parameters

##### text

`string`

The input text string to tokenize.

#### Returns

`Int32Array`

The encoded token ids as an `Int32Array`.

#### Throws

With code `EXECUTION_FAILED` if tokenization
fails, `RESOURCE_BUSY` if the tokenizer is in use, or `RESOURCE_DISPOSED`
if disposed.

***

### getVocabSize()

> **getVocabSize**(): `number`

Defined in: [extensions/nlp/tokenizer.ts:61](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tokenizer.ts#L61)

Returns the total vocabulary size.

#### Returns

`number`

The total number of tokens in the vocabulary.

#### Throws

With code `RESOURCE_BUSY` if the tokenizer is
in use, or `RESOURCE_DISPOSED` if disposed.

***

### idToToken()

> **idToToken**(`id`): `string`

Defined in: [extensions/nlp/tokenizer.ts:71](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tokenizer.ts#L71)

Converts a numeric token id to its string piece representation.

#### Parameters

##### id

`number`

The token id to look up.

#### Returns

`string`

The string piece for the given token id.

#### Throws

With code `EXECUTION_FAILED` if id lookup
fails, `RESOURCE_BUSY` if the tokenizer is in use, or `RESOURCE_DISPOSED`
if disposed.

***

### tokenToId()

> **tokenToId**(`token`): `number`

Defined in: [extensions/nlp/tokenizer.ts:81](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tokenizer.ts#L81)

Converts a string piece token to its numeric token id.

#### Parameters

##### token

`string`

The token piece string to look up.

#### Returns

`number`

The numeric id for the given token piece.

#### Throws

With code `EXECUTION_FAILED` if token lookup
fails, `RESOURCE_BUSY` if the tokenizer is in use, or `RESOURCE_DISPOSED`
if disposed.

***

### tryDecode()

> **tryDecode**(`tokens`, `skipSpecialTokens?`): `string` \| `undefined`

Defined in: [extensions/nlp/tokenizer.ts:53](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tokenizer.ts#L53)

Decodes token ids, returning `undefined` if the decoded bytes end in an
incomplete UTF-8 sequence. Retain the ids and retry with additional tokens
until a string is returned. An empty string is a successful decode.

#### Parameters

##### tokens

`Int32Array`

The pending token ids as an `Int32Array`.

##### skipSpecialTokens?

`boolean`

Whether to omit special tokens. Defaults to `true`.

#### Returns

`string` \| `undefined`

Decoded text, or `undefined` when more tokens are needed.

#### Throws

With code `EXECUTION_FAILED` if decoding fails,
`RESOURCE_BUSY` if the tokenizer is in use, or `RESOURCE_DISPOSED` if
disposed.
