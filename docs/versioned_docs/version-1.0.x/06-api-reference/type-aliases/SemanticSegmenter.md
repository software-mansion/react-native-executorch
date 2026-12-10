# Type Alias: SemanticSegmenter\<L\>

> **SemanticSegmenter**\<`L`\> = `object`

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:80](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L80)

Semantic segmentation task runner.

## Type Parameters

### L

`L` *extends* `PropertyKey` = `string`

The type representing the segmentation labels.

## Properties

### dispose()

> `readonly` **dispose**: () => `void`

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:84](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L84)

Releases all allocated native resources.

#### Returns

`void`

***

### segment()

> `readonly` **segment**: (`input`, `colormap?`) => `Promise`\<[`SemanticSegmentationResult`](SemanticSegmentationResult.md)\<`L`\>\>

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:109](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L109)

Runs semantic segmentation asynchronously.

For models returning logits for all classes, this performs an argmax over
the class dimensions to identify the highest-probability class per pixel,
then maps each class index to an RGBA color from the colormap. The final
mapped colormap is returned in the result.

For single-channel models, this applies sigmoid to logits or uses the
model's probabilities directly when `binaryOutput` is `'probabilities'`. It
scales the probabilities to grayscale (0-255) and returns an RGBA mask
with an undefined colormap.

#### Parameters

##### input

[`ImageBuffer`](../react-native-executorch/namespaces/cv/type-aliases/ImageBuffer.md)

The input image buffer to segment.

##### colormap?

`Partial`\<[`ColorMap`](ColorMap.md)\<`L`\>\>

Optional partial color mapping overrides for labels
(applicable only for multi-class models). If not provided, a default
colormap is automatically generated with distinct, high-contrast colors
(with the first label defaulting to transparent). If a partial map is
provided, any labels omitted from it will default to being rendered as
fully transparent.

#### Returns

`Promise`\<[`SemanticSegmentationResult`](SemanticSegmentationResult.md)\<`L`\>\>

A promise resolving to the segmentation result.

#### Throws

With code `RESOURCE_BUSY` if the model is in
use, or `RESOURCE_DISPOSED` if disposed.

***

### segmentWorklet()

> `readonly` **segmentWorklet**: (`input`, `colormap?`) => [`SemanticSegmentationResult`](SemanticSegmentationResult.md)\<`L`\>

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:118](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L118)

Synchronous version of [segment](#segment) to be executed directly on the
caller or worklet thread.

#### Parameters

##### input

[`ImageBuffer`](../react-native-executorch/namespaces/cv/type-aliases/ImageBuffer.md)

##### colormap?

`Partial`\<[`ColorMap`](ColorMap.md)\<`L`\>\>

#### Returns

[`SemanticSegmentationResult`](SemanticSegmentationResult.md)\<`L`\>
