# Function: inspectModel()

> **inspectModel**(`source`): `Promise`\<[`ModelInspection`](../type-aliases/ModelInspection.md)\>

Defined in: [utils.ts:73](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/utils.ts#L73)

Inspects an ExecuTorch model file to fetch its metadata and signature info
for all methods.

If a remote HTTP URL is provided, the utility downloads the model to a
temporary local file, reads its configuration and method signatures
(inputs/outputs shapes, types, and tags), and deletes the temporary file
before returning.

That download is deliberately throwaway: it does not go through
[download](download.md), so the file never enters the persistent resource cache and
is not reused. Inspecting a remote model therefore re-downloads it on every
call and leaves nothing behind — call [download](download.md) first and inspect the
returned local path if you also intend to run the model.

## Parameters

### source

`string`

The remote HTTP URL or local path to the `.pte` model file.

## Returns

`Promise`\<[`ModelInspection`](../type-aliases/ModelInspection.md)\>

A promise resolving to an object containing the model source, method
signature metadata, and per-method backend usage.
