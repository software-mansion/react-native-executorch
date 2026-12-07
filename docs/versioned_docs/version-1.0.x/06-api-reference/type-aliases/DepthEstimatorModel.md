# Type Alias: DepthEstimatorModel

> **DepthEstimatorModel** = `object`

Defined in: [extensions/cv/tasks/depthEstimation.ts:49](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/depthEstimation.ts#L49)

Model configuration required to instantiate a depth estimator task runner.

## Properties

### modelOpts

> `readonly` **modelOpts**: [`DepthEstimatorOptions`](DepthEstimatorOptions.md)

Defined in: [extensions/cv/tasks/depthEstimation.ts:56](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/depthEstimation.ts#L56)

Input preprocessing and output depth map interpolation. `resizeMode` is
fixed to `'stretch'`. See [DepthEstimatorOptions](DepthEstimatorOptions.md).

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/cv/tasks/depthEstimation.ts:51](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/depthEstimation.ts#L51)

Model source: a local or remote path, program and data paths, or callback loaders.
