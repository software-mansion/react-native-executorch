# Type Alias: InstanceSegmenterModel\<F, L\>

> **InstanceSegmenterModel**\<`F`, `L`\> = `object`

Defined in: [extensions/cv/tasks/instanceSegmentation.ts:59](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/instanceSegmentation.ts#L59)

Model configuration required to instantiate an instance segmenter task runner.

## Type Parameters

### F

`F` *extends* [`BoxFormat`](../react-native-executorch/namespaces/cv/type-aliases/BoxFormat.md)

The format type of the bounding box.

### L

`L`

The label type.

## Properties

### modelOpts

> `readonly` **modelOpts**: [`InstanceSegmenterOptions`](InstanceSegmenterOptions.md)\<`F`, `L`\>

Defined in: [extensions/cv/tasks/instanceSegmentation.ts:67](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/instanceSegmentation.ts#L67)

Image preprocessing, label vocabulary, bounding box format, and default
NMS/mask/confidence thresholds.
See [InstanceSegmenterOptions](InstanceSegmenterOptions.md).

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/cv/tasks/instanceSegmentation.ts:61](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/instanceSegmentation.ts#L61)

Model source: a local or remote path, program and data paths, or callback loaders.
