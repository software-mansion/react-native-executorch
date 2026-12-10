# Type Alias: LLMTranslatorModel

> **LLMTranslatorModel** = [`LLMModel`](LLMModel.md) & `object`

Defined in: [extensions/llm/tasks/llmTranslation.ts:41](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmTranslation.ts#L41)

Paths and prompt required to instantiate an LLM translator. One model
translates between any two of its supported languages.

## Type Declaration

### name

> `readonly` **name**: `"llm"`

Identifies the pipeline this config belongs to.

### prompt

> `readonly` **prompt**: [`LLMTranslationPrompt`](LLMTranslationPrompt.md)

The model card's translation prompt. Its `languageNames` are the languages
the model translates between.

### promptOverrides?

> `readonly` `optional` **promptOverrides**: `Readonly`\<`Record`\<`string`, [`LLMTranslationPrompt`](LLMTranslationPrompt.md)\>\>

Prompts used instead of `prompt` when the source or target language is
their key, such as a Chinese prompt for pairs with Chinese.
