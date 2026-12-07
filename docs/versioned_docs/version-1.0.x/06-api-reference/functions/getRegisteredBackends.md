# Function: getRegisteredBackends()

> **getRegisteredBackends**(): readonly `string`[]

Defined in: [utils.ts:49](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/utils.ts#L49)

Retrieves the names of all ExecuTorch backends compiled and registered in the
native binary.

## Returns

readonly `string`[]

An array of registered backend name strings (e.g. 'XnnpackBackend',
'CoreMLBackend').
