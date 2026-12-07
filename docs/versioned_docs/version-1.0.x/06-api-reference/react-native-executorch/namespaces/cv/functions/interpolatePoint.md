# Function: interpolatePoint()

> **interpolatePoint**(`a`, `b`, `t`): [`Point`](../type-aliases/Point.md)

Defined in: [extensions/cv/ops/point.ts:37](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/ops/point.ts#L37)

Linearly interpolates between two points: `t = 0` returns `a`, `t = 1`
returns `b`, values in between interpolate along the segment.

## Parameters

### a

[`Point`](../type-aliases/Point.md)

The start point.

### b

[`Point`](../type-aliases/Point.md)

The end point.

### t

`number`

The interpolation factor.

## Returns

[`Point`](../type-aliases/Point.md)

The interpolated point.
