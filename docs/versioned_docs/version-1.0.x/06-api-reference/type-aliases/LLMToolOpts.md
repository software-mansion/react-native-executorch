# Type Alias: LLMToolOpts

> **LLMToolOpts** = `object`

Defined in: [extensions/llm/tasks/llmChatSession.ts:52](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L52)

Configuration options for tool calling in an LLM chat session.

## Properties

### maxToolTurns?

> `readonly` `optional` **maxToolTurns**: `number`

Defined in: [extensions/llm/tasks/llmChatSession.ts:58](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L58)

Maximum consecutive tool execution turns to prevent runaway loops. Defaults to `5`.

***

### parseToolCalls

> `readonly` **parseToolCalls**: [`ToolParser`](../react-native-executorch/namespaces/llm/type-aliases/ToolParser.md)

Defined in: [extensions/llm/tasks/llmChatSession.ts:56](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L56)

Parser function to extract tool calls from generated output.

***

### tools

> `readonly` **tools**: readonly [`ToolDefinition`](../react-native-executorch/namespaces/llm/type-aliases/ToolDefinition.md)[]

Defined in: [extensions/llm/tasks/llmChatSession.ts:54](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L54)

Tool definitions available to the model.
