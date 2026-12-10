# Type Alias: KeypointDetectorModel\<F, L\>

> **KeypointDetectorModel**\<`F`, `L`\> = `object`

Defined in: [extensions/cv/tasks/keypointDetection.ts:45](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/keypointDetection.ts#L45)

Model configuration required to instantiate a keypoint detector task runner.

## Type Parameters

### F

`F` *extends* [`BoxFormat`](../react-native-executorch/namespaces/cv/type-aliases/BoxFormat.md)

### L

`L` *extends* `PropertyKey`

## Properties

### modelOpts

> `readonly` **modelOpts**: [`KeypointDetectorOptions`](KeypointDetectorOptions.md)\<`F`, `L`\>

Defined in: [extensions/cv/tasks/keypointDetection.ts:53](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/keypointDetection.ts#L53)

Image preprocessing, landmark names, bounding box format, and default
NMS/confidence thresholds.
See [KeypointDetectorOptions](KeypointDetectorOptions.md).

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/cv/tasks/keypointDetection.ts:47](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/keypointDetection.ts#L47)

Model source: a local or remote path, program and data paths, or callback loaders.
