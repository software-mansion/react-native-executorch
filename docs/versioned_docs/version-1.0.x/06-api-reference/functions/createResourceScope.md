# Function: createResourceScope()

> **createResourceScope**(): [`ResourceScope`](../type-aliases/ResourceScope.md)

Defined in: [core/lifetime.ts:68](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/lifetime.ts#L68)

Creates a [ResourceScope](../type-aliases/ResourceScope.md) for semi-automatic lifetime management of
native resources.

Wrap the allocating body in `try`/`catch`, `track` each resource as it is
created, and return `scope.dispose` as the resulting object's `dispose`. A
failure part-way through then releases everything allocated so far, and a
successful build hands the caller the same teardown path.

## Returns

[`ResourceScope`](../type-aliases/ResourceScope.md)

A scope that tracks resources and releases them on `dispose`.

## Example

```typescript
const scope = createResourceScope();
const dispose = scope.dispose;
try {
  const model = scope.track(await wrapAsync(loadModel, runtime)(modelSource));
  const { dims } = validateSpec(model.schema, { ... }); // may throw
  const tensors = [scope.track(tensor('float32', shape))];
  return { run, dispose };
} catch (error) {
  dispose();
  throw error;
}
```
