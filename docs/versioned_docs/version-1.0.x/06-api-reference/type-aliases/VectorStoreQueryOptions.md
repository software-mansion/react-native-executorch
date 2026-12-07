# Type Alias: VectorStoreQueryOptions\<Metadata\>

> **VectorStoreQueryOptions**\<`Metadata`\> = `object`

Defined in: [extensions/vectorStore.ts:58](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/vectorStore.ts#L58)

Options for a single [VectorStore.query](VectorStore.md#query) call.

## Type Parameters

### Metadata

`Metadata`

## Properties

### filter()?

> `readonly` `optional` **filter**: (`id`, `metadata`) => `boolean`

Defined in: [extensions/vectorStore.ts:62](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/vectorStore.ts#L62)

Only entries for which this returns `true` are considered.

#### Parameters

##### id

`string`

##### metadata

`Metadata`

#### Returns

`boolean`

***

### minScore?

> `readonly` `optional` **minScore**: `number`

Defined in: [extensions/vectorStore.ts:60](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/vectorStore.ts#L60)

Drops matches scoring below this value.
