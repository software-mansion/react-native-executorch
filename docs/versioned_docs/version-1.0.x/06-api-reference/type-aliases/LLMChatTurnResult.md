# Type Alias: LLMChatTurnResult

> **LLMChatTurnResult** = `object`

Defined in: [extensions/llm/tasks/llmChatSession.ts:85](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L85)

Result returned by an LLM chat turn.

## Properties

### finishReason

> `readonly` **finishReason**: `"stop"` \| `"cancelled"` \| `"maxToolTurns"`

Defined in: [extensions/llm/tasks/llmChatSession.ts:96](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L96)

Reason why the chat turn completed.
- `stop`: The model completed its answer naturally without further tool calls.
- `cancelled`: The session was stopped and the current turn was discarded.
- `maxToolTurns`: The turn was terminated because it reached `maxToolTurns`.

***

### messages

> `readonly` **messages**: readonly [`ChatMessage`](../react-native-executorch/namespaces/llm/type-aliases/ChatMessage.md)[]

Defined in: [extensions/llm/tasks/llmChatSession.ts:87](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L87)

The messages added to history during this chat turn.

***

### stats

> `readonly` **stats**: readonly [`LLMGenerationStats`](../react-native-executorch/namespaces/llm/type-aliases/LLMGenerationStats.md)[]

Defined in: [extensions/llm/tasks/llmChatSession.ts:89](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L89)

Generation performance statistics for each generation step in this turn.
