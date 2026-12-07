# Type Alias: ImagePreprocessorOptions

> **ImagePreprocessorOptions** = `object`

Defined in: [extensions/cv/utils/imagePreprocessor.ts:26](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/utils/imagePreprocessor.ts#L26)

Options for configuring the image preprocessor pipeline.

## Properties

### interpolation

> `readonly` **interpolation**: [`InterpolationMethod`](InterpolationMethod.md)

Defined in: [extensions/cv/utils/imagePreprocessor.ts:30](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/utils/imagePreprocessor.ts#L30)

Algorithm used when resizing (e.g. `'linear'`, `'lanczos'`).

***

### normalizeOpts

> `readonly` **normalizeOpts**: [`NormalizeOptions`](NormalizeOptions.md)

Defined in: [extensions/cv/utils/imagePreprocessor.ts:32](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/utils/imagePreprocessor.ts#L32)

Normalization scaling coefficients.

***

### padValue?

> `readonly` `optional` **padValue**: `number`

Defined in: [extensions/cv/utils/imagePreprocessor.ts:34](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/utils/imagePreprocessor.ts#L34)

Optional background fill value used when letterboxing (padding).

***

### resizeMode

> `readonly` **resizeMode**: [`ResizeMode`](ResizeMode.md)

Defined in: [extensions/cv/utils/imagePreprocessor.ts:28](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/utils/imagePreprocessor.ts#L28)

How the input image is resized to match the model's expected dimensions.
