# Variable: constraint

> `const` **constraint**: `object`

Defined in: [core/schema.ts:386](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L386)

Helper namespace for declaring runtime constraints.

## Type Declaration

### equality()

> **equality**: (...`dims`) => [`EqualityConstraint`](../type-aliases/EqualityConstraint.md)

Declares that all given dimensions must be equal at runtime.

#### Parameters

##### dims

...[`DimRef`](../type-aliases/DimRef.md)[]

Dimensions that must share the same concrete value.

#### Returns

[`EqualityConstraint`](../type-aliases/EqualityConstraint.md)

An [EqualityConstraint](../type-aliases/EqualityConstraint.md) across the given dimensions.

### linear()

> **linear**: (`dimLhs`, `dimRhs`, `a`, `b`) => [`LinearConstraint`](../type-aliases/LinearConstraint.md)

Declares a linear relation between two dimensions: `dimLhs = a * dimRhs +
b`.

#### Parameters

##### dimLhs

[`DimRef`](../type-aliases/DimRef.md)

The left-hand-side dimension.

##### dimRhs

[`DimRef`](../type-aliases/DimRef.md)

The right-hand-side dimension.

##### a

`number`

Slope coefficient.

##### b?

`number` = `0`

Intercept coefficient (defaults to `0`).

#### Returns

[`LinearConstraint`](../type-aliases/LinearConstraint.md)

A [LinearConstraint](../type-aliases/LinearConstraint.md) relating the two dimensions.
