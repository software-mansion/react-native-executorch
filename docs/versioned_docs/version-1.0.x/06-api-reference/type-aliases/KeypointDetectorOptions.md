# Type Alias: KeypointDetectorOptions\<F, L\>

> **KeypointDetectorOptions**\<`F`, `L`\> = `Omit`\<[`ImagePreprocessorOptions`](../react-native-executorch/namespaces/cv/type-aliases/ImagePreprocessorOptions.md), `"resizeMode"`\> & `object`

Defined in: [extensions/cv/tasks/keypointDetection.ts:25](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/keypointDetection.ts#L25)

Options for configuring a keypoint detector runner.

## Type Declaration

### boxFormat

> `readonly` **boxFormat**: `F`

How bounding box coordinates are interpreted [BoxFormat](../react-native-executorch/namespaces/cv/type-aliases/BoxFormat.md).

### defaultConfidenceThreshold

> `readonly` **defaultConfidenceThreshold**: `number`

Default minimum confidence score threshold for keypoint detections.

### defaultIouThreshold

> `readonly` **defaultIouThreshold**: `number`

Default Intersection over Union (IoU) threshold for Non-Maximum Suppression (NMS).

### landmarks

> `readonly` **landmarks**: readonly `L`[]

Array of landmark names matching the model output keypoint locations.

### resizeMode

> `readonly` **resizeMode**: `Exclude`\<[`ResizeMode`](../react-native-executorch/namespaces/cv/type-aliases/ResizeMode.md), `"crop"`\>

Resize mode for preprocessing input images (excluding `'crop'`).

## Type Parameters

### F

`F` *extends* [`BoxFormat`](../react-native-executorch/namespaces/cv/type-aliases/BoxFormat.md)

### L

`L` *extends* `PropertyKey`
