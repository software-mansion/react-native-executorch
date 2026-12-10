# Type Alias: Quad

> **Quad** = readonly \[[`Point`](Point.md), [`Point`](Point.md), [`Point`](Point.md), [`Point`](Point.md)\]

Defined in: [extensions/cv/ops/quad.ts:20](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/ops/quad.ts#L20)

A quadrilateral in pixel space: exactly four corners, in no guaranteed order.
Helpers that need them as top-left, top-right, bottom-right, bottom-left say
so on their `ordered` parameter; pass the quad through [orderQuad](../functions/orderQuad.md)
first. Never assume a `Quad` you were handed is already ordered.
