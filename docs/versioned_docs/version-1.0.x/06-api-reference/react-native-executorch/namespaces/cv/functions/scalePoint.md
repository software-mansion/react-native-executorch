# Function: scalePoint()

> **scalePoint**(`point`, `options`): [`Point`](../type-aliases/Point.md)

Defined in: [extensions/cv/ops/point.ts:64](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/ops/point.ts#L64)

Helper function to scale a 2D point based on resize mode and resolution
changes.

## Parameters

### point

[`Point`](../type-aliases/Point.md)

The original coordinate point to scale.

### options

[`ScalePointOptions`](../type-aliases/ScalePointOptions.md)

Options detailing the scaling factors and resize mode.
See [ScalePointOptions](../type-aliases/ScalePointOptions.md).

## Returns

[`Point`](../type-aliases/Point.md)

The scaled coordinate point.
