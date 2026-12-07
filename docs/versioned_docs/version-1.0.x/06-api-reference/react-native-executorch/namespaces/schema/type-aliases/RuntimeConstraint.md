# Type Alias: RuntimeConstraint

> **RuntimeConstraint** = [`LinearConstraint`](LinearConstraint.md) \| [`EqualityConstraint`](EqualityConstraint.md)

Defined in: [core/schema.ts:191](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/schema.ts#L191)

A requirement on the runtime values of a method's tensor dimensions: the
concrete tensors passed to and produced by the method must satisfy it in
any given execution. Matched as a declaration during spec validation.
