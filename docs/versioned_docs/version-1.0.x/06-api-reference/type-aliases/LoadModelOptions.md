# Type Alias: LoadModelOptions

> **LoadModelOptions** = `object`

Defined in: [core/model.ts:83](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/model.ts#L83)

Configuration options for loading an ExecuTorch model into native memory.

## Properties

### eagerLoadMethods?

> `readonly` `optional` **eagerLoadMethods**: `boolean`

Defined in: [core/model.ts:97](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/model.ts#L97)

Whether to eagerly load and compile all model methods and delegate subgraphs
during initialization.

When `true` (the default), all exported methods are fully loaded and backend
delegates (such as CoreML or Vulkan) are compiled into memory upfront,
guaranteeing instantaneous first-inference latency.

Set to `false` to lazily load and compile methods on their first execution.
Callback sources require `true` because their callbacks are released when
initialization finishes.

#### Default

```ts
true
```
