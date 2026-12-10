# Function: encodeText()

> **encodeText**(`text`, `indexer`): `BigInt64Array`

Defined in: [extensions/speech/utils/supertonicUtils.ts:166](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/supertonicUtils.ts#L166)

Encodes preprocessed text to character unicode index ids based on
unicode_indexer.json.

## Parameters

### text

`string`

The preprocessed text.

### indexer

readonly `number`[]

The unicode indexer character mapping array.

## Returns

`BigInt64Array`

BigInt64Array of character IDs.
