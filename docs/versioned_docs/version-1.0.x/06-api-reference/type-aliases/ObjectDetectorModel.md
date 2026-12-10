# Type Alias: ObjectDetectorModel\<F, L\>

> **ObjectDetectorModel**\<`F`, `L`\> = `object`

Defined in: [extensions/cv/tasks/objectDetection.ts:45](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/objectDetection.ts#L45)

Model configuration required to instantiate an object detector task runner.

## Type Parameters

### F

`F` *extends* [`BoxFormat`](../react-native-executorch/namespaces/cv/type-aliases/BoxFormat.md)

### L

`L`

## Properties

### modelOpts

> `readonly` **modelOpts**: [`ObjectDetectorOptions`](ObjectDetectorOptions.md)\<`F`, `L`\>

Defined in: [extensions/cv/tasks/objectDetection.ts:53](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/objectDetection.ts#L53)

Image preprocessing, label vocabulary, and default NMS/confidence
thresholds. Used as fallbacks when per-call overrides are omitted.
See [ObjectDetectorOptions](ObjectDetectorOptions.md).

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/cv/tasks/objectDetection.ts:47](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/objectDetection.ts#L47)

Model source: a local or remote path, program and data paths, or callback loaders.
