# Function: repeatInterleave()

> **repeatInterleave**\<`T`\>(`values`, `repeats`): `T`

Defined in: [extensions/math.ts:198](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/math.ts#L198)

Repeats each element of `values` as many times as the matching entry of
`repeats`, concatenating the runs into a newly allocated array of the same
kind — the equivalent of PyTorch's `repeat_interleave` over a 1-D input.

Non-positive repeat counts drop their element.

## Type Parameters

### T

`T` *extends* `ArrayLike`\<`number`\> \| `ArrayLike`\<`bigint`\>

The array kind of `values` (any typed array or a plain array),
preserved in the result.

## Parameters

### values

`T`

The values to repeat.

### repeats

`ArrayLike`\<`number`\>

The repeat count for each value. Must be the same length as
`values`.

## Returns

`T`

A new array of the same kind holding the repeated runs.

## Throws

With code `INVALID_ARGUMENT` if `repeats` and
`values` have different lengths.
