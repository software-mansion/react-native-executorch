# Function: getResourceCachePath()

> **getResourceCachePath**(`source`): `string`

Defined in: [fetcher/fetcher.ts:68](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/fetcher/fetcher.ts#L68)

Returns the persistent resource path used by [download](download.md) without downloading
or checking whether it exists. Repository aliases and query parameters use the
same cache identity as downloads. Local paths are returned unchanged, including
any `file://` prefix, matching [download](download.md).

## Parameters

### source

`string`

The remote resource URL or local file path.

## Returns

`string`

The persistent cache path or the supplied local path.
