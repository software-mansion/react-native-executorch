# Function: scaleQuad()

> **scaleQuad**(`quad`, `options`): [`Quad`](../type-aliases/Quad.md)

Defined in: [extensions/cv/ops/quad.ts:135](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/ops/quad.ts#L135)

Rescales a quad from one frame to another, clamping the result to the target
bounds. The counterpart of [scaleBox](scaleBox.md) for quads.

## Parameters

### quad

[`Quad`](../type-aliases/Quad.md)

The quad, expressed in the `from` frame.

### options

[`ScaleQuadOptions`](../type-aliases/ScaleQuadOptions.md)

Options detailing the scaling factors and resize mode.
See [ScaleQuadOptions](../type-aliases/ScaleQuadOptions.md).

## Returns

[`Quad`](../type-aliases/Quad.md)

The four corners in `to` pixels.
