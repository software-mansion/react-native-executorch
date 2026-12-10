# Function: RangeDim()

> **RangeDim**(`min`, `max`, `step?`): [`ConcreteDim`](../type-aliases/ConcreteDim.md)

Defined in: [core/schema.ts:294](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L294)

Creates a range dimension matching values from `min` to `max` in increments
of `step`.

## Parameters

### min

`number`

The smallest allowed dimension size.

### max

`number`

The largest allowed dimension size.

### step?

`number`

The increment between allowed sizes. Defaults to 1.

## Returns

[`ConcreteDim`](../type-aliases/ConcreteDim.md)

The concrete dimension.

## Throws

With code `INVALID_ARGUMENT` if the range
bounds or step are not valid positive integers.
