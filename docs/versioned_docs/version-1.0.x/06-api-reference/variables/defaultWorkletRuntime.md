# Variable: defaultWorkletRuntime

> `const` **defaultWorkletRuntime**: `WorkletRuntime`

Defined in: [core/runtime.ts:25](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/runtime.ts#L25)

The default background worklet runtime used for all model execution.

This runtime runs on a dedicated thread separate from the React Native JS
thread, preventing model loading and inference from blocking the UI. Pass it
explicitly (or a custom `WorkletRuntime`) to [wrapAsync](../functions/wrapAsync.md) when you
need fine-grained control over which thread work executes on.
