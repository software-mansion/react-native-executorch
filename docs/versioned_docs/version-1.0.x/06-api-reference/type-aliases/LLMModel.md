# Type Alias: LLMModel

> **LLMModel** = `object`

Defined in: [extensions/llm/tasks/llmChatSession.ts:35](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L35)

Model configuration required to instantiate an LLM chat session.

## Properties

### modalities?

> `readonly` `optional` **modalities**: readonly [`Modality`](../react-native-executorch/namespaces/llm/type-aliases/Modality.md)[]

Defined in: [extensions/llm/tasks/llmChatSession.ts:43](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L43)

Supported input non-text modalities (e.g. `['image']`).

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/llm/tasks/llmChatSession.ts:37](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L37)

Local/remote program path, program with data paths, or callback readers.

***

### preprocessorConfig?

> `readonly` `optional` **preprocessorConfig**: [`LLMMediaPreprocessorConfig`](../react-native-executorch/namespaces/llm/type-aliases/LLMMediaPreprocessorConfig.md)

Defined in: [extensions/llm/tasks/llmChatSession.ts:45](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L45)

Media preprocessor configuration.

***

### tokenizerConfigPath

> `readonly` **tokenizerConfigPath**: `string`

Defined in: [extensions/llm/tasks/llmChatSession.ts:41](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L41)

Local path or remote URL of the `tokenizer_config.json` file.

***

### tokenizerPath

> `readonly` **tokenizerPath**: `string`

Defined in: [extensions/llm/tasks/llmChatSession.ts:39](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L39)

Local path or remote URL of the `tokenizer.json` file.
