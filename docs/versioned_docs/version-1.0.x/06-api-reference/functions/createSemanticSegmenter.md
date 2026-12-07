# Function: createSemanticSegmenter()

> **createSemanticSegmenter**\<`L`\>(`config`, `runtime?`): `Promise`\<[`SemanticSegmenter`](../type-aliases/SemanticSegmenter.md)\<`L`\>\>

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:151](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L151)

Creates a semantic segmenter runner for executing local Semantic Segmentation
models.

It validates the model inputs and outputs, asserts that the labels array
length matches the model's output vocabulary size, pre-allocates the
necessary static execution tensors, sets up an image preprocessor, and
registers clean disposal hooks to clear all native memory.

## Type Parameters

### L

`L` *extends* `PropertyKey` = `string`

The type representing the segmentation labels.

## Parameters

### config

[`SemanticSegmenterModel`](../type-aliases/SemanticSegmenterModel.md)\<`L`\>

Segmenter task configuration containing path and options.
See [SemanticSegmenterModel](../type-aliases/SemanticSegmenterModel.md).

### runtime?

`WorkletRuntime`

Optional worklet runtime thread environment context.

## Returns

`Promise`\<[`SemanticSegmenter`](../type-aliases/SemanticSegmenter.md)\<`L`\>\>

A promise resolving to the instantiated [SemanticSegmenter](../type-aliases/SemanticSegmenter.md) runner.

## Throws

With code `LOAD_FAILED` if model fails to load,
`SCHEMA_MISMATCH` if model schema does not match segmentation spec, or
`INVALID_ARGUMENT` if labels length does not match model output classes.
