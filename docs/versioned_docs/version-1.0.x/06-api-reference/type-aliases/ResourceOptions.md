# Type Alias: ResourceOptions

> **ResourceOptions** = `object`

Defined in: [utils.ts:18](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/utils.ts#L18)

Options accepted by [useResourceDownload](../functions/useResourceDownload.md) and by every `use<Task>` hook
built on top of it.

## Properties

### forceDownload?

> `readonly` `optional` **forceDownload**: `boolean`

Defined in: [utils.ts:26](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/utils.ts#L26)

Re-downloads every remote source even when it is already cached, replacing
the cached copy. Use to recover from a corrupted file or to pick up a model
that changed behind a stable URL.

***

### preventLoad?

> `readonly` `optional` **preventLoad**: `boolean`

Defined in: [utils.ts:20](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/utils.ts#L20)

If true, prevents checks and downloads, resetting the hook state.
