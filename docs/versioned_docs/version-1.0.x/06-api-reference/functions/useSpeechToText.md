# Function: useSpeechToText()

## Call Signature

> **useSpeechToText**\<`L`\>(`config`, `options?`): `object`

Defined in: [hooks/useSpeechToText.ts:32](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/hooks/useSpeechToText.ts#L32)

React hook to load and run a Whisper speech-to-text (ASR) model.

This hook manages downloading (if remote URLs are provided) and loading the
model assets, tokenizer, and voice activity detector, tracking download
progress and load errors, and releasing native memory when the component
unmounts or the configuration changes.

For imperative usage, see [createWhisperSpeechToText](createWhisperSpeechToText.md).

### Type Parameters

#### L

`L` *extends* `"en"` \| `"zh"` \| `"de"` \| `"es"` \| `"ru"` \| `"ko"` \| `"fr"` \| `"ja"` \| `"pt"` \| `"tr"` \| `"pl"` \| `"ca"` \| `"nl"` \| `"ar"` \| `"sv"` \| `"it"` \| `"id"` \| `"hi"` \| `"fi"` \| `"vi"` \| `"he"` \| `"uk"` \| `"el"` \| `"ms"` \| `"cs"` \| `"ro"` \| `"da"` \| `"hu"` \| `"ta"` \| `"no"` \| `"th"` \| `"ur"` \| `"hr"` \| `"bg"` \| `"lt"` \| `"la"` \| `"mi"` \| `"ml"` \| `"cy"` \| `"sk"` \| `"te"` \| `"fa"` \| `"lv"` \| `"bn"` \| `"sr"` \| `"az"` \| `"sl"` \| `"kn"` \| `"et"` \| `"mk"` \| `"br"` \| `"eu"` \| `"is"` \| `"hy"` \| `"ne"` \| `"mn"` \| `"bs"` \| `"kk"` \| `"sq"` \| `"sw"` \| `"gl"` \| `"mr"` \| `"pa"` \| `"si"` \| `"km"` \| `"sn"` \| `"yo"` \| `"so"` \| `"af"` \| `"oc"` \| `"ka"` \| `"be"` \| `"tg"` \| `"sd"` \| `"gu"` \| `"am"` \| `"yi"` \| `"lo"` \| `"uz"` \| `"fo"` \| `"ht"` \| `"ps"` \| `"tk"` \| `"nn"` \| `"mt"` \| `"sa"` \| `"lb"` \| `"my"` \| `"bo"` \| `"tl"` \| `"mg"` \| `"as"` \| `"tt"` \| `"haw"` \| `"ln"` \| `"ha"` \| `"ba"` \| `"jw"` \| `"su"` \| `"yue"` = `"en"` \| `"zh"` \| `"de"` \| `"es"` \| `"ru"` \| `"ko"` \| `"fr"` \| `"ja"` \| `"pt"` \| `"tr"` \| `"pl"` \| `"ca"` \| `"nl"` \| `"ar"` \| `"sv"` \| `"it"` \| `"id"` \| `"hi"` \| `"fi"` \| `"vi"` \| `"he"` \| `"uk"` \| `"el"` \| `"ms"` \| `"cs"` \| `"ro"` \| `"da"` \| `"hu"` \| `"ta"` \| `"no"` \| `"th"` \| `"ur"` \| `"hr"` \| `"bg"` \| `"lt"` \| `"la"` \| `"mi"` \| `"ml"` \| `"cy"` \| `"sk"` \| `"te"` \| `"fa"` \| `"lv"` \| `"bn"` \| `"sr"` \| `"az"` \| `"sl"` \| `"kn"` \| `"et"` \| `"mk"` \| `"br"` \| `"eu"` \| `"is"` \| `"hy"` \| `"ne"` \| `"mn"` \| `"bs"` \| `"kk"` \| `"sq"` \| `"sw"` \| `"gl"` \| `"mr"` \| `"pa"` \| `"si"` \| `"km"` \| `"sn"` \| `"yo"` \| `"so"` \| `"af"` \| `"oc"` \| `"ka"` \| `"be"` \| `"tg"` \| `"sd"` \| `"gu"` \| `"am"` \| `"yi"` \| `"lo"` \| `"uz"` \| `"fo"` \| `"ht"` \| `"ps"` \| `"tk"` \| `"nn"` \| `"mt"` \| `"sa"` \| `"lb"` \| `"my"` \| `"bo"` \| `"tl"` \| `"mg"` \| `"as"` \| `"tt"` \| `"haw"` \| `"ln"` \| `"ha"` \| `"ba"` \| `"jw"` \| `"su"` \| `"yue"`

### Parameters

#### config

[`WhisperSttModel`](../type-aliases/WhisperSttModel.md)\<`L`\>

The Whisper speech-to-text model configuration.
See [WhisperSttModel](../type-aliases/WhisperSttModel.md).

#### options?

[`ResourceOptions`](../type-aliases/ResourceOptions.md)

Load and caching options. See [ResourceOptions](../type-aliases/ResourceOptions.md).

### Returns

The same object as [WhisperSpeechToText](../type-aliases/WhisperSpeechToText.md) (without `dispose`),
combined with loading state and download progress.

#### downloadProgress

> **downloadProgress**: `number`

Download progress across every asset, in percent.

#### error

> **error**: `Error` \| `undefined`

The download or load error, if any.

#### isReady

> **isReady**: `boolean`

Whether the model is loaded and ready to transcribe.

#### resource

> **resource**: [`WhisperSttModel`](../type-aliases/WhisperSttModel.md)\<`L`\> \| `undefined`

The config with every remote URL resolved to a local path.

#### stream

> **stream**: (`options`) => `AsyncGenerator`\<\{ `committed`: `string`; `nonCommitted`: `string`; \}\> \| `undefined`

#### streamInsert

> **streamInsert**: (`audioChunk`) => `void` \| `undefined`

#### streamStop

> **streamStop**: () => `void` \| `undefined`

#### transcribe

> **transcribe**: (`audio`, `options`, `onToken?`) => `Promise`\<`string`\> \| `undefined`

#### transcribeStop

> **transcribeStop**: () => `void` \| `undefined`

#### transcribeWorklet

> **transcribeWorklet**: (`audio`, `options`, `onToken?`) => `string` \| `undefined`

### See

[WhisperSpeechToText](../type-aliases/WhisperSpeechToText.md)

## Call Signature

> **useSpeechToText**(`config`, `options?`): `object`

Defined in: [hooks/useSpeechToText.ts:72](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/hooks/useSpeechToText.ts#L72)

React hook to load and run a Qwen3-ASR speech-to-text model.

This hook manages downloading (if remote URLs are provided) and loading the
model assets, tokenizer, and voice activity detector, tracking download
progress and load errors, and releasing native memory when the component
unmounts or the configuration changes.

For imperative usage, see [createQwen3AsrSpeechToText](createQwen3AsrSpeechToText.md).

### Parameters

#### config

[`Qwen3AsrSttModel`](../type-aliases/Qwen3AsrSttModel.md)

The Qwen3-ASR model configuration. See [Qwen3AsrSttModel](../type-aliases/Qwen3AsrSttModel.md).

#### options?

[`ResourceOptions`](../type-aliases/ResourceOptions.md)

Load and caching options. See [ResourceOptions](../type-aliases/ResourceOptions.md).

### Returns

The same object as [Qwen3AsrSpeechToText](../type-aliases/Qwen3AsrSpeechToText.md) (without `dispose`),
combined with loading state and download progress.

#### downloadProgress

> **downloadProgress**: `number`

Download progress across every asset, in percent.

#### error

> **error**: `Error` \| `undefined`

The download or load error, if any.

#### isReady

> **isReady**: `boolean`

Whether the model is loaded and ready to transcribe.

#### resource

> **resource**: [`Qwen3AsrSttModel`](../type-aliases/Qwen3AsrSttModel.md) \| `undefined`

The config with every remote URL resolved to a local path.

#### stream

> **stream**: (`options?`) => `AsyncGenerator`\<\{ `committed`: `string`; `nonCommitted`: `string`; \}\> \| `undefined`

#### streamInsert

> **streamInsert**: (`audioChunk`) => `void` \| `undefined`

#### streamStop

> **streamStop**: () => `void` \| `undefined`

#### transcribe

> **transcribe**: (`audio`, `options?`, `onToken?`) => `Promise`\<`string`\> \| `undefined`

#### transcribeStop

> **transcribeStop**: () => `void` \| `undefined`

#### transcribeWorklet

> **transcribeWorklet**: (`audio`, `options?`, `onToken?`) => `string` \| `undefined`

### See

[Qwen3AsrSpeechToText](../type-aliases/Qwen3AsrSpeechToText.md)

## Call Signature

> **useSpeechToText**\<`L`\>(`config`, `options?`): `object`

Defined in: [hooks/useSpeechToText.ts:105](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/hooks/useSpeechToText.ts#L105)

React hook to load and run either speech-to-text pipeline, for callers that
pick the model at runtime (e.g. from a list mixing Whisper and Qwen3-ASR).

### Type Parameters

#### L

`L` *extends* `"en"` \| `"zh"` \| `"de"` \| `"es"` \| `"ru"` \| `"ko"` \| `"fr"` \| `"ja"` \| `"pt"` \| `"tr"` \| `"pl"` \| `"ca"` \| `"nl"` \| `"ar"` \| `"sv"` \| `"it"` \| `"id"` \| `"hi"` \| `"fi"` \| `"vi"` \| `"he"` \| `"uk"` \| `"el"` \| `"ms"` \| `"cs"` \| `"ro"` \| `"da"` \| `"hu"` \| `"ta"` \| `"no"` \| `"th"` \| `"ur"` \| `"hr"` \| `"bg"` \| `"lt"` \| `"la"` \| `"mi"` \| `"ml"` \| `"cy"` \| `"sk"` \| `"te"` \| `"fa"` \| `"lv"` \| `"bn"` \| `"sr"` \| `"az"` \| `"sl"` \| `"kn"` \| `"et"` \| `"mk"` \| `"br"` \| `"eu"` \| `"is"` \| `"hy"` \| `"ne"` \| `"mn"` \| `"bs"` \| `"kk"` \| `"sq"` \| `"sw"` \| `"gl"` \| `"mr"` \| `"pa"` \| `"si"` \| `"km"` \| `"sn"` \| `"yo"` \| `"so"` \| `"af"` \| `"oc"` \| `"ka"` \| `"be"` \| `"tg"` \| `"sd"` \| `"gu"` \| `"am"` \| `"yi"` \| `"lo"` \| `"uz"` \| `"fo"` \| `"ht"` \| `"ps"` \| `"tk"` \| `"nn"` \| `"mt"` \| `"sa"` \| `"lb"` \| `"my"` \| `"bo"` \| `"tl"` \| `"mg"` \| `"as"` \| `"tt"` \| `"haw"` \| `"ln"` \| `"ha"` \| `"ba"` \| `"jw"` \| `"su"` \| `"yue"` = `"en"` \| `"zh"` \| `"de"` \| `"es"` \| `"ru"` \| `"ko"` \| `"fr"` \| `"ja"` \| `"pt"` \| `"tr"` \| `"pl"` \| `"ca"` \| `"nl"` \| `"ar"` \| `"sv"` \| `"it"` \| `"id"` \| `"hi"` \| `"fi"` \| `"vi"` \| `"he"` \| `"uk"` \| `"el"` \| `"ms"` \| `"cs"` \| `"ro"` \| `"da"` \| `"hu"` \| `"ta"` \| `"no"` \| `"th"` \| `"ur"` \| `"hr"` \| `"bg"` \| `"lt"` \| `"la"` \| `"mi"` \| `"ml"` \| `"cy"` \| `"sk"` \| `"te"` \| `"fa"` \| `"lv"` \| `"bn"` \| `"sr"` \| `"az"` \| `"sl"` \| `"kn"` \| `"et"` \| `"mk"` \| `"br"` \| `"eu"` \| `"is"` \| `"hy"` \| `"ne"` \| `"mn"` \| `"bs"` \| `"kk"` \| `"sq"` \| `"sw"` \| `"gl"` \| `"mr"` \| `"pa"` \| `"si"` \| `"km"` \| `"sn"` \| `"yo"` \| `"so"` \| `"af"` \| `"oc"` \| `"ka"` \| `"be"` \| `"tg"` \| `"sd"` \| `"gu"` \| `"am"` \| `"yi"` \| `"lo"` \| `"uz"` \| `"fo"` \| `"ht"` \| `"ps"` \| `"tk"` \| `"nn"` \| `"mt"` \| `"sa"` \| `"lb"` \| `"my"` \| `"bo"` \| `"tl"` \| `"mg"` \| `"as"` \| `"tt"` \| `"haw"` \| `"ln"` \| `"ha"` \| `"ba"` \| `"jw"` \| `"su"` \| `"yue"`

### Parameters

#### config

A Whisper or Qwen3-ASR model configuration.

[`Qwen3AsrSttModel`](../type-aliases/Qwen3AsrSttModel.md) | [`WhisperSttModel`](../type-aliases/WhisperSttModel.md)\<`L`\>

#### options?

[`ResourceOptions`](../type-aliases/ResourceOptions.md)

Load and caching options. See [ResourceOptions](../type-aliases/ResourceOptions.md).

### Returns

The runner of whichever pipeline `config` names, combined with
loading state and download progress.

#### downloadProgress

> **downloadProgress**: `number`

Download progress across every asset, in percent.

#### error

> **error**: `Error` \| `undefined`

The download or load error, if any.

#### isReady

> **isReady**: `boolean`

Whether the model is loaded and ready to transcribe.

#### resource

> **resource**: [`Qwen3AsrSttModel`](../type-aliases/Qwen3AsrSttModel.md) \| [`WhisperSttModel`](../type-aliases/WhisperSttModel.md)\<`L`\> \| `undefined`

The config with every remote URL resolved to a local path.

#### stream

> **stream**: (`options?`) => `AsyncGenerator`\<\{ `committed`: `string`; `nonCommitted`: `string`; \}\> \| (`options`) => `AsyncGenerator`\<\{ `committed`: `string`; `nonCommitted`: `string`; \}\> \| `undefined`

#### streamInsert

> **streamInsert**: (`audioChunk`) => `void` \| (`audioChunk`) => `void` \| `undefined`

#### streamStop

> **streamStop**: () => `void` \| () => `void` \| `undefined`

#### transcribe

> **transcribe**: (`audio`, `options?`, `onToken?`) => `Promise`\<`string`\> \| (`audio`, `options`, `onToken?`) => `Promise`\<`string`\> \| `undefined`

#### transcribeStop

> **transcribeStop**: () => `void` \| () => `void` \| `undefined`

#### transcribeWorklet

> **transcribeWorklet**: (`audio`, `options?`, `onToken?`) => `string` \| (`audio`, `options`, `onToken?`) => `string` \| `undefined`
