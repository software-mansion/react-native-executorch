# Type Alias: DataLoader

> **DataLoader** = `object`

Defined in: [core/model.ts:114](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/model.ts#L114)

Synchronous random-access reader used only during model initialization.

Reads must return exactly the requested bytes. Native code copies each range
into independently owned memory; its release timing depends on the backend.
The callbacks are released before [loadModel](../functions/loadModel.md) returns, including on
failure. Backends requiring later reads or reads on worker threads are not
supported by callback sources.

When passed through [wrapAsync](../functions/wrapAsync.md), callbacks and their captures must be
worklet-compatible. Avoid capturing a complete weight archive when the goal
is to reduce memory use.

## Methods

### load()

> **load**(`byteOffset`, `byteLength`): `ArrayBuffer`

Defined in: [core/model.ts:118](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/model.ts#L118)

Returns exactly `byteLength` bytes starting at `byteOffset`.

#### Parameters

##### byteOffset

`number`

##### byteLength

`number`

#### Returns

`ArrayBuffer`

***

### size()

> **size**(): `number`

Defined in: [core/model.ts:116](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/model.ts#L116)

Returns the source byte length as a non-negative integer.

#### Returns

`number`
