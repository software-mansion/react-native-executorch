# Type Alias: ResourceScope

> **ResourceScope** = `object`

Defined in: [core/lifetime.ts:26](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/lifetime.ts#L26)

A set of native resources with a single teardown.

## Properties

### dispose()

> `readonly` **dispose**: () => `void`

Defined in: [core/lifetime.ts:40](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/lifetime.ts#L40)

Releases every tracked resource, most recently allocated first. Safe to
call more than once: a second call has nothing left to release.

#### Returns

`void`

***

### track()

> `readonly` **track**: \<`R`\>(`resource`) => `R`

Defined in: [core/lifetime.ts:34](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/core/lifetime.ts#L34)

Takes ownership of a resource and returns it unchanged, so it can wrap an
allocation in place.

#### Type Parameters

##### R

`R` *extends* [`NativeResource`](NativeResource.md)

The concrete [NativeResource](NativeResource.md) type being tracked.

#### Parameters

##### resource

`R`

The resource to take ownership of.

#### Returns

`R`

The same `resource`, unchanged.
