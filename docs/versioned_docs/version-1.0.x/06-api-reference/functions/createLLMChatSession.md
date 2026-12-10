# Function: createLLMChatSession()

> **createLLMChatSession**(`config`, `options?`, `runtime?`): `Promise`\<[`LLMChatSession`](../type-aliases/LLMChatSession.md)\>

Defined in: [extensions/llm/tasks/llmChatSession.ts:186](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L186)

Instantiates an LLM chat session using background thread execution.

## Parameters

### config

[`LLMModel`](../type-aliases/LLMModel.md)

Model configuration containing model, tokenizer, and tokenizer config paths.

### options?

[`LLMChatSessionOptions`](../type-aliases/LLMChatSessionOptions.md) = `{}`

Custom generation, tool calling, and state options.

### runtime?

`WorkletRuntime`

The worklet runtime thread to run native generation on.

## Returns

`Promise`\<[`LLMChatSession`](../type-aliases/LLMChatSession.md)\>

A promise resolving to the instantiated [LLMChatSession](../type-aliases/LLMChatSession.md) session.
