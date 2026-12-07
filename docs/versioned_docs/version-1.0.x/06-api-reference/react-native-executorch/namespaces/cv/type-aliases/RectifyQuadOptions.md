# Type Alias: RectifyQuadOptions

> **RectifyQuadOptions** = `object`

Defined in: [extensions/cv/ops/quad.ts:149](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/ops/quad.ts#L149)

Options for [rectifyQuad](../functions/rectifyQuad.md).

## Properties

### align?

> `readonly` `optional` **align**: `"left"` \| `"center"`

Defined in: [extensions/cv/ops/quad.ts:153](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/ops/quad.ts#L153)

Where the content sits in the canvas. Default `'left'`.

***

### contentWidth

> `readonly` **contentWidth**: `number`

Defined in: [extensions/cv/ops/quad.ts:151](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/ops/quad.ts#L151)

Width in px the rectified content occupies inside the destination canvas.

***

### padValue?

> `readonly` `optional` **padValue**: `number`

Defined in: [extensions/cv/ops/quad.ts:155](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/ops/quad.ts#L155)

Value the canvas is filled with outside the content. Default `0`.
