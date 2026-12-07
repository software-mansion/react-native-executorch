# Type Alias: VectorStoreMetric

> **VectorStoreMetric** = `"cosine"` \| `"dot"`

Defined in: [extensions/vectorStore.ts:16](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/vectorStore.ts#L16)

How a [VectorStore](VectorStore.md) scores a stored vector against a query.

- `'cosine'`: cosine similarity, in `[-1, 1]`. Neither side has to be
  normalized. A zero vector scores 0 against everything.
- `'dot'`: the raw dot product. Equal to cosine for L2-normalized vectors
  (which every embedder in the `models` registry emits) and slightly cheaper.
