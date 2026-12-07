# Type Alias: BoundingBox\<F\>

> **BoundingBox**\<`F`\> = `F` *extends* `any` ? `object` & [`BoxMap`](BoxMap.md)\[`F`\] : `never`

Defined in: [extensions/cv/ops/box.ts:31](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/ops/box.ts#L31)

Representation of a bounding box under a specific format.

## Type Parameters

### F

`F` *extends* [`BoxFormat`](BoxFormat.md)
