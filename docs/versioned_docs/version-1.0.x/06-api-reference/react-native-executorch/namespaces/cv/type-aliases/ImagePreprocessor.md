# Type Alias: ImagePreprocessor

> **ImagePreprocessor** = `object`

Defined in: [extensions/cv/utils/imagePreprocessor.ts:41](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/utils/imagePreprocessor.ts#L41)

Image preprocessor runner for transforming image buffers into model input tensors.

## Properties

### dispose()

> `readonly` **dispose**: () => `void`

Defined in: [extensions/cv/utils/imagePreprocessor.ts:45](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/utils/imagePreprocessor.ts#L45)

Releases all allocated native resources.

#### Returns

`void`

***

### process()

> `readonly` **process**: (`input`) => [`Tensor`](../../../../type-aliases/Tensor.md)

Defined in: [extensions/cv/utils/imagePreprocessor.ts:58](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/utils/imagePreprocessor.ts#L58)

Preprocesses the input image by resizing, converting color space, changing
format layout, and normalizing values, copying the output directly to the
pre-allocated output tensor.

Note: The returned tensor is managed by the preprocessor; consumers do not
need to dispose of it manually.

#### Parameters

##### input

[`ImageBuffer`](ImageBuffer.md)

The input image buffer to preprocess.

#### Returns

[`Tensor`](../../../../type-aliases/Tensor.md)

A reference to the output tensor containing preprocessed float32
data of shape `[3, H, W]` (or `[1, 3, H, W]`) and data type `float32`.
