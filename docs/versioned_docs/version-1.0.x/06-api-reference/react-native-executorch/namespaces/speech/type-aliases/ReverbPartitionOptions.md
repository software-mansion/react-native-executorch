# Type Alias: ReverbPartitionOptions

> **ReverbPartitionOptions** = `object`

Defined in: [extensions/speech/utils/reverbPartitioner.ts:18](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/reverbPartitioner.ts#L18)

Options for [partitionReverbText](../functions/partitionReverbText.md).

## Properties

### fits()?

> `readonly` `optional` **fits**: (`chunk`) => `boolean`

Defined in: [extensions/speech/utils/reverbPartitioner.ts:22](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/reverbPartitioner.ts#L22)

A further condition every chunk must meet.

#### Parameters

##### chunk

`string`

#### Returns

`boolean`

***

### maxDuration?

> `readonly` `optional` **maxDuration**: `number`

Defined in: [extensions/speech/utils/reverbPartitioner.ts:20](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/reverbPartitioner.ts#L20)

Max seconds per chunk. Defaults to 20.
