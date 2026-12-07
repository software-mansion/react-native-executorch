# Translation

Translation models turn text in one language into another without sending it off the device. Two kinds are available behind the same API:

* [Opus-MT](https://github.com/Helsinki-NLP/Opus-MT): small (\~110 MB) and fast, one model per language pair, such as English to German.
* [EuroLLM-1.7B-Instruct](https://huggingface.co/utter-project/EuroLLM-1.7B-Instruct): one 1.7 GB model that translates between any two of its 35 languages.
* [Hy-MT2-1.8B](https://huggingface.co/tencent/Hy-MT2-1.8B): one 1.2 GB model that translates between any two of its 38 languages and dialects, and is stronger than EuroLLM on Chinese.

iOS

[]()

Android

[]()

## Quick Start[​](#quick-start "Direct link to Quick Start")

The [`useTranslator`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/functions/useTranslator) hook downloads the `.pte` model and tokenizer, loads the pipeline, and manages its lifecycle. Every call names its language pair as ISO 639-1 codes:

```tsx
import { models, useTranslator } from 'react-native-executorch';

function MyComponent() {
  const translator = useTranslator(models.translation.OPUS_MT_EN_DE.DEFAULT);

  // Hook state:
  // translator.isReady          — true once model and tokenizer are loaded
  // translator.downloadProgress — 0 to 100 download progress
  // translator.error            — Error instance if download or load failed

  const handleTranslate = async (text: string) => {
    if (!translator.isReady || !translator.translate) return;

    const german = await translator.translate(text, { sourceLanguage: 'en', targetLanguage: 'de' });
    console.log(german);
  };
}

```

An Opus-MT model accepts only its own pair. With `models.translation.EUROLLM_1_7B.DEFAULT` or `models.translation.HY_MT2_1_8B.DEFAULT`, the pair can change on every call without reloading the model.

![](data:image/svg+xml,%3csvg%20width='21'%20height='20'%20viewBox='0%200%2021%2020'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cpath%20d='M10.5%2014.99V15'%20stroke='%23001A72'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10.5%205V12'%20stroke='%23001A72'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10.5%2019C15.4706%2019%2019.5%2014.9706%2019.5%2010C19.5%205.02944%2015.4706%201%2010.5%201C5.52944%201%201.5%205.02944%201.5%2010C1.5%2014.9706%205.52944%2019%2010.5%2019Z'%20stroke='%23001A72'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3c/svg%3e)![](data:image/svg+xml,%3csvg%20width='20'%20height='20'%20viewBox='0%200%2020%2020'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cpath%20d='M10%2014.99V15'%20stroke='%23F8F9FF'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10%205V12'%20stroke='%23F8F9FF'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10%2019C14.9706%2019%2019%2014.9706%2019%2010C19%205.02944%2014.9706%201%2010%201C5.02944%201%201%205.02944%201%2010C1%2014.9706%205.02944%2019%2010%2019Z'%20stroke='%23F8F9FF'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3c/svg%3e)Full Interactive Example in Gallery App

See [`src/app/(screens)/translation.tsx`](https://github.com/software-mansion-labs/react-native-executorch-gallery/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/src/app/\(screens\)/translation.tsx) in the [React Native ExecuTorch Gallery](https://github.com/software-mansion-labs/react-native-executorch-gallery) for a complete, runnable screen for English-to-German translation with Opus-MT.

## Streaming[​](#streaming "Direct link to Streaming")

Pass a callback to receive the translation as it is decoded. Each call gets the newly decoded piece of text; joined together, the pieces equal the returned translation.

```typescript
let partial = '';
const result = await translator.translate('How are you? I am fine.', languages, (piece) => {
  partial += piece;
  setText(partial);
});

```

Call [`translateStop()`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/react-native-executorch/namespaces/nlp/type-aliases/Translator#translatestop) to cancel; [`translate()`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/react-native-executorch/namespaces/nlp/type-aliases/Translator#translate) then resolves with the text translated so far.

## How Input Is Processed[​](#how-input-is-processed "Direct link to How Input Is Processed")

Line breaks are kept in the output for both kinds of model.

* **Opus-MT** models are trained on single sentences, so the input is split after sentence-ending punctuation (`.`, `!`, `?`) and at line breaks, and each sentence is translated on its own. A single sentence longer than the model's maximum source length (256 tokens) is truncated, and one sentence translates to at most 256 tokens.
* **EuroLLM** and **Hy-MT2** translate each line on their own with the model card's prompt, decoding greedily. A line and its translation together must fit the 1024-token context.

EuroLLM supports Arabic (`ar`), Bulgarian (`bg`), Catalan (`ca`), Chinese (`zh`), Croatian (`hr`), Czech (`cs`), Danish (`da`), Dutch (`nl`), English (`en`), Estonian (`et`), Finnish (`fi`), French (`fr`), Galician (`gl`), German (`de`), Greek (`el`), Hindi (`hi`), Hungarian (`hu`), Irish (`ga`), Italian (`it`), Japanese (`ja`), Korean (`ko`), Latvian (`lv`), Lithuanian (`lt`), Maltese (`mt`), Norwegian (`no`), Polish (`pl`), Portuguese (`pt`), Romanian (`ro`), Russian (`ru`), Slovak (`sk`), Slovenian (`sl`), Spanish (`es`), Swedish (`sv`), Turkish (`tr`) and Ukrainian (`uk`).

Hy-MT2 supports Arabic (`ar`), Bengali (`bn`), Burmese (`my`), Cantonese (`yue`), Chinese (`zh`), Traditional Chinese (`zh-Hant`), Czech (`cs`), Dutch (`nl`), English (`en`), Filipino (`tl`), French (`fr`), German (`de`), Gujarati (`gu`), Hebrew (`he`), Hindi (`hi`), Indonesian (`id`), Italian (`it`), Japanese (`ja`), Kazakh (`kk`), Khmer (`km`), Korean (`ko`), Malay (`ms`), Marathi (`mr`), Mongolian (`mn`), Persian (`fa`), Polish (`pl`), Portuguese (`pt`), Russian (`ru`), Spanish (`es`), Tamil (`ta`), Telugu (`te`), Thai (`th`), Tibetan (`bo`), Turkish (`tr`), Ukrainian (`uk`), Urdu (`ur`), Uyghur (`ug`) and Vietnamese (`vi`).

## Imperative API[​](#imperative-api "Direct link to Imperative API")

For use outside React components, create the pipeline with [`createMarianTranslator`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/functions/createMarianTranslator) or [`createLLMTranslator`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/functions/createLLMTranslator):

```typescript
import { createLLMTranslator, download, models } from 'react-native-executorch';

const model = await download(models.translation.EUROLLM_1_7B.DEFAULT);
const translator = await createLLMTranslator(model);

try {
  console.log(
    await translator.translate('The weather is nice today.', {
      sourceLanguage: 'en',
      targetLanguage: 'pl',
    })
  );
} finally {
  translator.dispose();
}

```

[`translateWorklet`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/type-aliases/MarianTranslator#translateworklet) runs the Opus-MT pipeline synchronously on a worklet runtime. See [Worklets & Threading](https://docs.swmansion.com/react-native-executorch/docs/core-and-advanced/worklets-and-threading.md).

## Available Models[​](#available-models "Direct link to Available Models")

The models are available in [`models.translation`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/variables/models#translation):

| Model           | Direction               | Size                | Supported Backends            |
| --------------- | ----------------------- | ------------------- | ----------------------------- |
| `OPUS_MT_EN_DE` | English → German        | 107 MB              | XNNPACK (CPU)                 |
| `OPUS_MT_DE_EN` | German → English        | 107 MB              | XNNPACK (CPU)                 |
| `OPUS_MT_EN_ES` | English → Spanish       | 114 MB              | XNNPACK (CPU)                 |
| `OPUS_MT_ES_EN` | Spanish → English       | 114 MB              | XNNPACK (CPU)                 |
| `OPUS_MT_EN_FR` | English → French        | 108 MB              | XNNPACK (CPU)                 |
| `OPUS_MT_FR_EN` | French → English        | 108 MB              | XNNPACK (CPU)                 |
| `EUROLLM_1_7B`  | Any of its 35 languages | 1.7 GB              | XNNPACK (CPU), MLX (iOS, GPU) |
| `HY_MT2_1_8B`   | Any of its 38 languages | 1.2 GB (MLX 1.8 GB) | XNNPACK (CPU), MLX (iOS, GPU) |

![](data:image/svg+xml,%3csvg%20width='21'%20height='20'%20viewBox='0%200%2021%2020'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cpath%20d='M10.5%2014.99V15'%20stroke='%23001A72'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10.5%205V12'%20stroke='%23001A72'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10.5%2019C15.4706%2019%2019.5%2014.9706%2019.5%2010C19.5%205.02944%2015.4706%201%2010.5%201C5.52944%201%201.5%205.02944%201.5%2010C1.5%2014.9706%205.52944%2019%2010.5%2019Z'%20stroke='%23001A72'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3c/svg%3e)![](data:image/svg+xml,%3csvg%20width='20'%20height='20'%20viewBox='0%200%2020%2020'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cpath%20d='M10%2014.99V15'%20stroke='%23F8F9FF'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10%205V12'%20stroke='%23F8F9FF'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10%2019C14.9706%2019%2019%2014.9706%2019%2010C19%205.02944%2014.9706%201%2010%201C5.02944%201%201%205.02944%201%2010C1%2014.9706%205.02944%2019%2010%2019Z'%20stroke='%23F8F9FF'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3c/svg%3e)License

`OPUS_MT_EN_DE` is licensed under [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) and requires attribution to the [Helsinki-NLP Opus-MT](https://huggingface.co/Helsinki-NLP/opus-mt-en-de) project. The other Opus-MT pairs, EuroLLM and Hy-MT2 are Apache-2.0.

## API Reference[​](#api-reference "Direct link to API Reference")

### Hooks & Pipelines[​](#hooks--pipelines "Direct link to Hooks & Pipelines")

* [`useTranslator()`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/functions/useTranslator) — React hook for translation model downloading, state, and lifecycle.
* [`createMarianTranslator()`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/functions/createMarianTranslator) — Imperative factory for Opus-MT translation pipelines.
* [`createLLMTranslator()`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/functions/createLLMTranslator) — Imperative factory for EuroLLM and Hy-MT2 translation pipelines.

### Types[​](#types "Direct link to Types")

* [`nlp.TranslationLanguages`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/react-native-executorch/namespaces/nlp/type-aliases/TranslationLanguages) — Source and target language of one call.
* [`TranslatorModel`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/type-aliases/TranslatorModel) — Any translation model configuration.
* [`MarianTranslator`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/type-aliases/MarianTranslator) — Opus-MT runner, which adds [`translateWorklet`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/type-aliases/MarianTranslator#translateworklet).
* [`MarianTranslatorModel`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/type-aliases/MarianTranslatorModel) — Opus-MT configuration with model path, tokenizer path, and language pair.
* [`LLMTranslator`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/type-aliases/LLMTranslator) — EuroLLM and Hy-MT2 runner.
* [`LLMTranslatorModel`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/type-aliases/LLMTranslatorModel) — EuroLLM or Hy-MT2 configuration with model, tokenizer, and tokenizer config paths and the translation prompt.

### Model Presets[​](#model-presets "Direct link to Model Presets")

* [`models.translation`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/variables/models#translation) — Pre-configured translation models registry.

![](data:image/svg+xml,%3csvg%20width='21'%20height='20'%20viewBox='0%200%2021%2020'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cpath%20d='M10.5%2014.99V15'%20stroke='%23001A72'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10.5%205V12'%20stroke='%23001A72'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10.5%2019C15.4706%2019%2019.5%2014.9706%2019.5%2010C19.5%205.02944%2015.4706%201%2010.5%201C5.52944%201%201.5%205.02944%201.5%2010C1.5%2014.9706%205.52944%2019%2010.5%2019Z'%20stroke='%23001A72'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3c/svg%3e)![](data:image/svg+xml,%3csvg%20width='20'%20height='20'%20viewBox='0%200%2020%2020'%20fill='none'%20xmlns='http://www.w3.org/2000/svg'%3e%3cpath%20d='M10%2014.99V15'%20stroke='%23F8F9FF'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10%205V12'%20stroke='%23F8F9FF'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3cpath%20d='M10%2019C14.9706%2019%2019%2014.9706%2019%2010C19%205.02944%2014.9706%201%2010%201C5.02944%201%201%205.02944%201%2010C1%2014.9706%205.02944%2019%2010%2019Z'%20stroke='%23F8F9FF'%20stroke-width='1.5'%20stroke-linecap='round'%20stroke-linejoin='round'/%3e%3c/svg%3e)Source Code

View the implementation on GitHub:

* [`src/extensions/nlp/tasks/marianTranslation.ts` ↗](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/marianTranslation.ts)
* [`src/extensions/llm/tasks/llmTranslation.ts` ↗](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmTranslation.ts)
