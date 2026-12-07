# Function: partitionReverbText()

> **partitionReverbText**(`text`, `duration`, `options?`): `string`[]

Defined in: [extensions/speech/utils/reverbPartitioner.ts:47](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/reverbPartitioner.ts#L47)

Splits text into chunks of at most `maxDuration` seconds each. Greedy,
coarsest boundary first: whole sentences, then other punctuation, then words.
A single word that doesn't fit is a chunk of its own.

## Parameters

### text

`string`

The text.

### duration

(`chunk`) => `number`

Estimated seconds of speech of a chunk.

### options?

[`ReverbPartitionOptions`](../type-aliases/ReverbPartitionOptions.md)

See [ReverbPartitionOptions](../type-aliases/ReverbPartitionOptions.md).

## Returns

`string`[]

The chunks, which joined with spaces give back the text.

## Throws

With code `INVALID_ARGUMENT` if `maxDuration` is
not positive.
