# Function: createSdxsTextToImage()

> **createSdxsTextToImage**(`config`, `runtime?`): `Promise`\<[`SdxsTextToImage`](../type-aliases/SdxsTextToImage.md)\>

Defined in: [extensions/cv/tasks/sdxsTextToImage.ts:95](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/sdxsTextToImage.ts#L95)

Creates an SDXS text-to-image runner.

It validates the exported method schemas, pre-allocates the static execution
tensors, and registers disposal hooks that release all native memory.

## Parameters

### config

[`SdxsTextToImageModel`](../type-aliases/SdxsTextToImageModel.md)

SDXS pipeline configuration containing the model and tokenizer paths.
See [SdxsTextToImageModel](../type-aliases/SdxsTextToImageModel.md).

### runtime?

`WorkletRuntime`

Optional worklet runtime thread on which to run generation.

## Returns

`Promise`\<[`SdxsTextToImage`](../type-aliases/SdxsTextToImage.md)\>

A promise resolving to the instantiated [SdxsTextToImage](../type-aliases/SdxsTextToImage.md) runner.

## Throws

With code `LOAD_FAILED` if model or tokenizer
fails to load, or `SCHEMA_MISMATCH` if model schema does not match SDXS spec.
