# Function: useTextToSpeech()

## Call Signature

> **useTextToSpeech**\<`K`\>(`config`, `options?`): `object`

Defined in: [hooks/useTextToSpeech.ts:36](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/hooks/useTextToSpeech.ts#L36)

React hook to load and run the Kokoro Text-to-Speech pipeline.

This hook manages downloading (if remote URLs are provided) and loading the
model assets, phonemizer files, and voice style vectors, tracking download
progress and load errors, and releasing native memory when the component
unmounts or the configuration changes.

For imperative usage, see [createKokoroTextToSpeech](createKokoroTextToSpeech.md).

### Type Parameters

#### K

`K` *extends* `PropertyKey`

Voice keys record constraint.

### Parameters

#### config

[`KokoroTtsModel`](../type-aliases/KokoroTtsModel.md)\<`K`\>

The Kokoro TTS model configuration. See [KokoroTtsModel](../type-aliases/KokoroTtsModel.md).

#### options?

[`ResourceOptions`](../type-aliases/ResourceOptions.md)

Load and caching options. See [ResourceOptions](../type-aliases/ResourceOptions.md).

### Returns

The same object as [KokoroTextToSpeech](../type-aliases/KokoroTextToSpeech.md) (without `dispose`),
combined with loading state and download progress.

#### downloadProgress

> **downloadProgress**: `number`

Download progress across every asset, in percent.

#### error

> **error**: `Error` \| `undefined`

The download or load error, if any.

#### isReady

> **isReady**: `boolean`

Whether the pipeline is loaded and ready to synthesize.

#### resource

> **resource**: [`KokoroTtsModel`](../type-aliases/KokoroTtsModel.md)\<`K`\> \| `undefined`

The config with every remote URL resolved to a local path.

#### synthesize

> **synthesize**: (`text`, `options`) => `AsyncGenerator`\<[`KokoroTtsChunk`](../type-aliases/KokoroTtsChunk.md)\> \| `undefined`

Streams synthesized audio chunks. Undefined until the pipeline is ready.

#### synthesizeStop

> **synthesizeStop**: () => `void` \| `undefined`

Cancels an in-flight synthesis. Undefined until the pipeline is ready.

### See

[KokoroTextToSpeech](../type-aliases/KokoroTextToSpeech.md)

## Call Signature

> **useTextToSpeech**\<`K`\>(`config`, `options?`): `object`

Defined in: [hooks/useTextToSpeech.ts:72](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/hooks/useTextToSpeech.ts#L72)

React hook to load and run the Supertonic 3 Text-to-Speech pipeline.

This hook manages downloading (if remote URLs are provided) and loading the
model assets, indexer files, and voice style vectors, tracking download
progress and load errors, and releasing native memory when the component
unmounts or the configuration changes.

For imperative usage, see [createSupertonicTextToSpeech](createSupertonicTextToSpeech.md).

### Type Parameters

#### K

`K` *extends* `PropertyKey`

Voice style keys record constraint.

### Parameters

#### config

[`SupertonicTtsModel`](../type-aliases/SupertonicTtsModel.md)\<`K`\>

The Supertonic TTS model configuration.
See [SupertonicTtsModel](../type-aliases/SupertonicTtsModel.md).

#### options?

[`ResourceOptions`](../type-aliases/ResourceOptions.md)

Load and caching options. See [ResourceOptions](../type-aliases/ResourceOptions.md).

### Returns

The same object as [SupertonicTextToSpeech](../type-aliases/SupertonicTextToSpeech.md) (without `dispose`),
combined with loading state and download progress.

#### downloadProgress

> **downloadProgress**: `number`

Download progress across every asset, in percent.

#### error

> **error**: `Error` \| `undefined`

The download or load error, if any.

#### isReady

> **isReady**: `boolean`

Whether the pipeline is loaded and ready to synthesize.

#### resource

> **resource**: [`SupertonicTtsModel`](../type-aliases/SupertonicTtsModel.md)\<`K`\> \| `undefined`

The config with every remote URL resolved to a local path.

#### synthesize

> **synthesize**: (`text`, `options`) => `AsyncGenerator`\<[`SupertonicTtsChunk`](../type-aliases/SupertonicTtsChunk.md)\> \| `undefined`

Streams synthesized audio chunks. Undefined until the pipeline is ready.

#### synthesizeStop

> **synthesizeStop**: () => `void` \| `undefined`

Cancels an in-flight synthesis. Undefined until the pipeline is ready.

### See

[SupertonicTextToSpeech](../type-aliases/SupertonicTextToSpeech.md)

## Call Signature

> **useTextToSpeech**\<`K`\>(`config`, `options?`): `object`

Defined in: [hooks/useTextToSpeech.ts:103](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/hooks/useTextToSpeech.ts#L103)

React hook to download, load, and run the Reverb Text-to-Speech pipeline,
releasing native memory on unmount or config change.

For imperative usage, see [createReverbTextToSpeech](createReverbTextToSpeech.md).

### Type Parameters

#### K

`K` *extends* `PropertyKey` = `never`

Preset voice keys.

### Parameters

#### config

[`ReverbTtsModel`](../type-aliases/ReverbTtsModel.md)\<`K`\>

The Reverb TTS model configuration. See [ReverbTtsModel](../type-aliases/ReverbTtsModel.md).

#### options?

[`ResourceOptions`](../type-aliases/ResourceOptions.md)

Load and caching options. See [ResourceOptions](../type-aliases/ResourceOptions.md).

### Returns

The same object as [ReverbTextToSpeech](../type-aliases/ReverbTextToSpeech.md) (without `dispose`),
combined with loading state and download progress.

#### downloadProgress

> **downloadProgress**: `number`

Download progress across every asset, in percent.

#### encodeVoice

> **encodeVoice**: (`audio`, `transcript`, `language`) => `Promise`\<[`ReverbVoice`](../type-aliases/ReverbVoice.md)\> \| `undefined`

Encodes a recording into a voice. Undefined until the pipeline is ready.

#### error

> **error**: `Error` \| `undefined`

The download or load error, if any.

#### isReady

> **isReady**: `boolean`

Whether the pipeline is loaded and ready to synthesize.

#### resource

> **resource**: [`ReverbTtsModel`](../type-aliases/ReverbTtsModel.md)\<`K`\> \| `undefined`

The config with every remote URL resolved to a local path.

#### synthesize

> **synthesize**: (`text`, `options`) => `AsyncGenerator`\<[`ReverbTtsChunk`](../type-aliases/ReverbTtsChunk.md)\> \| `undefined`

Streams synthesized audio chunks. Undefined until the pipeline is ready.

#### synthesizeStop

> **synthesizeStop**: () => `void` \| `undefined`

Cancels an in-flight synthesis. Undefined until the pipeline is ready.

### See

[ReverbTextToSpeech](../type-aliases/ReverbTextToSpeech.md)
