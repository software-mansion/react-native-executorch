# Function: quadSize()

> **quadSize**(`ordered`): `object`

Defined in: [extensions/cv/ops/quad.ts:105](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/ops/quad.ts#L105)

Computes the width and height (in pixels) of an ordered TL,TR,BR,BL quad, taking
the longer of each pair of opposite sides.

## Parameters

### ordered

[`Quad`](../type-aliases/Quad.md)

The quad corners ordered TL, TR, BR, BL.

## Returns

`object`

The quad's width and height in pixels.

### height

> **height**: `number`

### width

> **width**: `number`
