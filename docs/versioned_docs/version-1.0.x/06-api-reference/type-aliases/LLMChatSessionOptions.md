# Type Alias: LLMChatSessionOptions

> **LLMChatSessionOptions** = `object`

Defined in: [extensions/llm/tasks/llmChatSession.ts:65](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L65)

Options for configuring an LLM chat session.

## Properties

### generationConfig?

> `readonly` `optional` **generationConfig**: [`LLMGenerationConfig`](../react-native-executorch/namespaces/llm/type-aliases/LLMGenerationConfig.md)

Defined in: [extensions/llm/tasks/llmChatSession.ts:67](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L67)

Default generation configuration options.

***

### initialMessages?

> `readonly` `optional` **initialMessages**: readonly [`ChatMessage`](../react-native-executorch/namespaces/llm/type-aliases/ChatMessage.md)[]

Defined in: [extensions/llm/tasks/llmChatSession.ts:69](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L69)

Initial conversation history to prefill into the model KV cache.

***

### resetOnTurn?

> `readonly` `optional` **resetOnTurn**: `boolean`

Defined in: [extensions/llm/tasks/llmChatSession.ts:78](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L78)

When true, keeps the full history and re-prefills it on every turn.
Defaults to `false`.

***

### stopRegex?

> `readonly` `optional` **stopRegex**: `RegExp`

Defined in: [extensions/llm/tasks/llmChatSession.ts:71](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L71)

Optional regex pattern used to stop generation early when matched.

***

### toolOpts?

> `readonly` `optional` **toolOpts**: [`LLMToolOpts`](LLMToolOpts.md)

Defined in: [extensions/llm/tasks/llmChatSession.ts:73](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L73)

Tool calling configuration options.
