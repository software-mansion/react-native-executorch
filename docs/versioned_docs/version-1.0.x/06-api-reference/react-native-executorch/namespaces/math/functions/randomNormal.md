# Function: randomNormal()

> **randomNormal**(`size`, `options?`): `Float32Array`

Defined in: [extensions/math.ts:164](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/math.ts#L164)

Draws normally distributed values using the Box–Muller transform, seeded via
[mulberry32](mulberry32.md) so a fixed `seed` reproduces the same sequence.

## Parameters

### size

`number`

The number of values to draw.

### options?

[`RandomNormalOptions`](../type-aliases/RandomNormalOptions.md)

Distribution parameters. When options or any individual
properties are omitted, defaults to `mean: 0`, `std: 1`, and a random seed.
See [RandomNormalOptions](../type-aliases/RandomNormalOptions.md).

## Returns

`Float32Array`

A `Float32Array` of `size` normally distributed values.
