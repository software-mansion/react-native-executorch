# Function: useDepthEstimator()

> **useDepthEstimator**(`config`, `options?`): `object`

Defined in: [hooks/useDepthEstimator.ts:25](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/hooks/useDepthEstimator.ts#L25)

React hook to load and run a depth estimation model.

This hook manages downloading (if remote URLs are provided) and loading the
model assets, compiling them, tracking download progress and load errors, and
releasing native memory when the component unmounts or the configuration
changes.

For imperative usage, see [createDepthEstimator](createDepthEstimator.md).

## Parameters

### config

[`DepthEstimatorModel`](../type-aliases/DepthEstimatorModel.md)

The depth estimation model configuration.
See [DepthEstimatorModel](../type-aliases/DepthEstimatorModel.md).

### options?

[`ResourceOptions`](../type-aliases/ResourceOptions.md)

Load and caching options. See [ResourceOptions](../type-aliases/ResourceOptions.md).

## Returns

`object`

The same object as [DepthEstimator](../type-aliases/DepthEstimator.md) (without `dispose`),
combined with loading state and download progress.

### downloadProgress

> **downloadProgress**: `number`

### error

> **error**: `Error` \| `undefined`

### estimateDepth

> **estimateDepth**: (`input`) => `Promise`\<[`DepthMap`](../type-aliases/DepthMap.md)\> \| `undefined` = `model.estimateDepth`

### estimateDepthWorklet

> **estimateDepthWorklet**: (`input`) => [`DepthMap`](../type-aliases/DepthMap.md) \| `undefined` = `model.estimateDepthWorklet`

### isReady

> **isReady**: `boolean` = `!!model`

### resource

> **resource**: [`DepthEstimatorModel`](../type-aliases/DepthEstimatorModel.md) \| `undefined`

## See

[DepthEstimator](../type-aliases/DepthEstimator.md)
