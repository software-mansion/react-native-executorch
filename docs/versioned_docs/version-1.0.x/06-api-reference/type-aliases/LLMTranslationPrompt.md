# Type Alias: LLMTranslationPrompt

> **LLMTranslationPrompt** = `object`

Defined in: [extensions/llm/tasks/llmTranslation.ts:26](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmTranslation.ts#L26)

A translation prompt, as a model card gives it.

## Properties

### languageNames

> `readonly` **languageNames**: `Readonly`\<`Record`\<`string`, `string`\>\>

Defined in: [extensions/llm/tasks/llmTranslation.ts:33](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmTranslation.ts#L33)

The name the template uses for each language, keyed by language code.

***

### template

> `readonly` **template**: `string`

Defined in: [extensions/llm/tasks/llmTranslation.ts:31](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmTranslation.ts#L31)

The user turn, in which `{source}`, `{target}` and `{text}` stand for the
source and target language names and the line to translate.
