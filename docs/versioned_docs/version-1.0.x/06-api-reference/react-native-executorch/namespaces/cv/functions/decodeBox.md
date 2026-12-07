# Function: decodeBox()

> **decodeBox**\<`F`\>(`tuple`, `format`): [`BoundingBox`](../type-aliases/BoundingBox.md)\<`F`\>

Defined in: [extensions/cv/ops/box.ts:57](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/ops/box.ts#L57)

Decodes bounding box coordinates from a 4-tuple into a structured BoundingBox
object.

## Type Parameters

### F

`F` *extends* `"xyxy"` \| `"xywh"` \| `"cxcywh"`

Bounding box coordinate format.

## Parameters

### tuple

\[`number`, `number`, `number`, `number`\]

A 4-tuple array containing coordinates.

### format

`F`

The coordinate format to decode into.

## Returns

[`BoundingBox`](../type-aliases/BoundingBox.md)\<`F`\>

The decoded BoundingBox object.
