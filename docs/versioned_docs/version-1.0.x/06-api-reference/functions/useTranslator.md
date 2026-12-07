# Function: useTranslator()

> **useTranslator**\<`C`\>(`config`, `options?`): `object`

Defined in: [hooks/useTranslator.ts:39](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/hooks/useTranslator.ts#L39)

React hook to load and run a translation pipeline: Marian (Opus-MT), one
model per language pair, or an LLM (EuroLLM, Hy-MT2) that translates between
any two of its languages.

This hook manages downloading (if remote URLs are provided) and loading the
model and tokenizer, tracking download progress and load errors, and
releasing native memory when the component unmounts or the configuration
changes.

For imperative usage, see [createMarianTranslator](createMarianTranslator.md) and
[createLLMTranslator](createLLMTranslator.md).

## Type Parameters

### C

`C` *extends* [`TranslatorModel`](../type-aliases/TranslatorModel.md)

## Parameters

### config

`C`

The translation model configuration. See
[TranslatorModel](../type-aliases/TranslatorModel.md).

### options?

[`ResourceOptions`](../type-aliases/ResourceOptions.md)

Load and caching options. See [ResourceOptions](../type-aliases/ResourceOptions.md).

## Returns

The same object as [Translator](../react-native-executorch/namespaces/nlp/type-aliases/Translator.md) (without `dispose`),
combined with loading state and download progress.

### downloadProgress

> **downloadProgress**: `number`

Download progress across every asset, in percent.

### error

> **error**: `Error` \| `undefined`

The download or load error, if any.

### isReady

> **isReady**: `boolean`

Whether the pipeline is loaded and ready to translate.

### resource

> **resource**: `C` \| `undefined`

The config with every remote URL resolved to a local path.

### translate

> **translate**: (`text`, `languages`, `onToken?`) => `Promise`\<`string`\> \| `undefined`

Translates text. Undefined until the pipeline is ready.

### translateStop

> **translateStop**: () => `void` \| `undefined`

Cancels an in-flight translation. Undefined until the pipeline is ready.

## See

[Translator](../react-native-executorch/namespaces/nlp/type-aliases/Translator.md)
