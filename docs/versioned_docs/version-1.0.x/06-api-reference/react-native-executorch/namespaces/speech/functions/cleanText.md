# Function: cleanText()

> **cleanText**(`text`): `string`

Defined in: [extensions/speech/utils/supertonicUtils.ts:101](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/supertonicUtils.ts#L101)

Normalizes unicode, replaces symbols/abbreviations, strips emojis, and cleans
whitespace. Should be run on full input text prior to chunk partitioning.

## Parameters

### text

`string`

The raw input text.

## Returns

`string`

The normalized clean text.
