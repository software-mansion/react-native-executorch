# Type Alias: SdxsTextToImage

> **SdxsTextToImage** = `object`

Defined in: [extensions/cv/tasks/sdxsTextToImage.ts:58](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/sdxsTextToImage.ts#L58)

SDXS single-step text-to-image generation task runner.

## Properties

### dispose()

> `readonly` **dispose**: () => `void`

Defined in: [extensions/cv/tasks/sdxsTextToImage.ts:62](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/sdxsTextToImage.ts#L62)

Releases all allocated native resources.

#### Returns

`void`

***

### generate()

> `readonly` **generate**: (`prompt`, `seed?`) => `Promise`\<[`ImageBuffer`](../react-native-executorch/namespaces/cv/type-aliases/ImageBuffer.md)\>

Defined in: [extensions/cv/tasks/sdxsTextToImage.ts:73](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/sdxsTextToImage.ts#L73)

Generates an image from a text prompt.

#### Parameters

##### prompt

`string`

The text prompt describing the desired image.

##### seed?

`number`

Seed for the initial latent noise (same seed → same image).
Defaults to a time-based value so omitting it yields a fresh image each call.

#### Returns

`Promise`\<[`ImageBuffer`](../react-native-executorch/namespaces/cv/type-aliases/ImageBuffer.md)\>

A promise resolving to the generated RGBA image buffer.

#### Throws

With code `RESOURCE_BUSY` if the model is in
use, or `RESOURCE_DISPOSED` if disposed.

***

### generateWorklet()

> `readonly` **generateWorklet**: (`prompt`, `seed?`) => [`ImageBuffer`](../react-native-executorch/namespaces/cv/type-aliases/ImageBuffer.md)

Defined in: [extensions/cv/tasks/sdxsTextToImage.ts:79](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/sdxsTextToImage.ts#L79)

Synchronous version of [generate](#generate) to be executed directly on the
caller or worklet thread.

#### Parameters

##### prompt

`string`

##### seed?

`number`

#### Returns

[`ImageBuffer`](../react-native-executorch/namespaces/cv/type-aliases/ImageBuffer.md)
