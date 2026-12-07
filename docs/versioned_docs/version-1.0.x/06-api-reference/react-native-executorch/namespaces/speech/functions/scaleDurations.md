# Function: scaleDurations()

> **scaleDurations**(`durations`, `targetDuration`): `void`

Defined in: [extensions/speech/utils/kokoroUtils.ts:128](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/kokoroUtils.ts#L128)

Scales per-token durations in place so that they sum up exactly to
`targetDuration`, distributing the rounding error by largest remainder.

## Parameters

### durations

`Int32Array`

The per-token durations to scale in place.

### targetDuration

`number`

The exact sum the scaled durations must add up to.

## Returns

`void`
