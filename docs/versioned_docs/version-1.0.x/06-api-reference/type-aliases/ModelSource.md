# Type Alias: ModelSource

> **ModelSource** = `Readonly`\<`string` \| \{ `dataMapPath`: `string` \| readonly `string`[]; `programPath`: `string`; \} \| \{ `dataMapLoader?`: [`DataLoader`](DataLoader.md); `programLoader`: [`DataLoader`](DataLoader.md); \}\>

Defined in: [core/model.ts:126](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/model.ts#L126)

A local program path, program plus external `.ptd` paths, or
initialization-only readers.
