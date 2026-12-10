# Type Alias: VectorStoreMatch\<Metadata\>

> **VectorStoreMatch**\<`Metadata`\> = `object`

Defined in: [extensions/vectorStore.ts:47](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/vectorStore.ts#L47)

A single [VectorStore.query](VectorStore.md#query) result.

## Type Parameters

### Metadata

`Metadata`

## Properties

### id

> `readonly` **id**: `string`

Defined in: [extensions/vectorStore.ts:48](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/vectorStore.ts#L48)

***

### metadata

> `readonly` **metadata**: `Metadata`

Defined in: [extensions/vectorStore.ts:51](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/vectorStore.ts#L51)

***

### score

> `readonly` **score**: `number`

Defined in: [extensions/vectorStore.ts:50](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/vectorStore.ts#L50)

The similarity to the query under the store's metric; higher is closer.
