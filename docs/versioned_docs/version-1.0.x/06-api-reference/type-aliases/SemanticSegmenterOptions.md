# Type Alias: SemanticSegmenterOptions\<L\>

> **SemanticSegmenterOptions**\<`L`\> = `Omit`\<[`ImagePreprocessorOptions`](../react-native-executorch/namespaces/cv/type-aliases/ImagePreprocessorOptions.md), `"resizeMode"`\> & `object`

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:32](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L32)

Options for configuring a semantic segmenter preprocessor and label
vocabulary.

## Type Declaration

### binaryOutput?

> `readonly` `optional` **binaryOutput**: `"logits"` \| `"probabilities"`

Values returned by a single-channel model. Probabilities are in [0, 1]. Defaults to `'logits'`.

### labels

> `readonly` **labels**: readonly `L`[]

Array of class labels matching the model's output vocabulary.

### outInterpolation

> `readonly` **outInterpolation**: [`InterpolationMethod`](../react-native-executorch/namespaces/cv/type-aliases/InterpolationMethod.md)

Interpolation method used when resizing output masks back to input image dimensions.

### resizeMode

> `readonly` **resizeMode**: `"stretch"`

Resize mode for input images. Must be `'stretch'`.

## Type Parameters

### L

`L`
