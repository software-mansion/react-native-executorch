# Type Alias: SemanticSegmentationResult\<L\>

> **SemanticSegmentationResult**\<`L`\> = `object`

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:68](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L68)

Result structure representing the output of a semantic segmentation task.

## Type Parameters

### L

`L` *extends* `PropertyKey`

## Properties

### buffer

> `readonly` **buffer**: [`ImageBuffer`](../react-native-executorch/namespaces/cv/type-aliases/ImageBuffer.md)

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:70](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L70)

Generated output RGBA image buffer containing the colored segmentation mask.

***

### colormap?

> `readonly` `optional` **colormap**: [`ColorMap`](ColorMap.md)\<`L`\>

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:72](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L72)

Applied color map mapping each class label to its RGBA tuple.
