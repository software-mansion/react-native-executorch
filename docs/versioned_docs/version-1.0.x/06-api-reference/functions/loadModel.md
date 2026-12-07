# Function: loadModel()

> **loadModel**(`modelSource`, `options?`): [`Model`](../type-aliases/Model.md)

Defined in: [core/model.ts:163](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/model.ts#L163)

Loads and compiles an ExecuTorch `.pte` model from local files or callback readers.

The model is loaded synchronously into native memory. Prefer calling this
inside a worklet runtime thread (via [wrapAsync](wrapAsync.md)) to avoid blocking the
JS thread during compilation.

## Parameters

### modelSource

[`ModelSource`](../type-aliases/ModelSource.md)

Local program path, program with external data paths, or
callback readers. See [ModelSource](../type-aliases/ModelSource.md).

### options?

[`LoadModelOptions`](../type-aliases/LoadModelOptions.md)

Optional loading configuration. See [LoadModelOptions](../type-aliases/LoadModelOptions.md).

## Returns

[`Model`](../type-aliases/Model.md)

The compiled [Model](../type-aliases/Model.md) instance, ready for execution.

## Throws

Thrown with code `LOAD_FAILED` if the model file
cannot be opened, has an invalid format, or fails native initialization.
With code `INVALID_ARGUMENT` if a source is malformed or callback loaders
are combined with lazy loading. Exceptions from user callbacks propagate.

## See

[wrapAsync](wrapAsync.md)

## Example

```typescript
const model = loadModel('/path/to/model.pte');
const input = tensor('float32', [1, 3, 224, 224]);
const output = tensor('float32', [1, 1000]);
try {
  model.execute('forward', [input], [output]);
  // ...
} finally {
  input.dispose();
  output.dispose();
  model.dispose();
}
```
