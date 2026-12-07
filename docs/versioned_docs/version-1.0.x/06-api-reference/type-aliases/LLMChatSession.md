# Type Alias: LLMChatSession

> **LLMChatSession** = `object`

Defined in: [extensions/llm/tasks/llmChatSession.ts:103](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L103)

Handle to an active LLM chat session.

## Methods

### dispose()

> **dispose**(): `void`

Defined in: [extensions/llm/tasks/llmChatSession.ts:119](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L119)

Disposes native model weights, KV cache, and tokenizer runtime resources.

#### Returns

`void`

***

### getHistory()

> **getHistory**(): readonly [`ChatMessage`](../react-native-executorch/namespaces/llm/type-aliases/ChatMessage.md)[]

Defined in: [extensions/llm/tasks/llmChatSession.ts:124](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L124)

Returns a snapshot of the current message history in the session.

#### Returns

readonly [`ChatMessage`](../react-native-executorch/namespaces/llm/type-aliases/ChatMessage.md)[]

***

### getKVCacheState()

> **getKVCacheState**(): [`LLMKVCacheState`](../react-native-executorch/namespaces/llm/type-aliases/LLMKVCacheState.md)

Defined in: [extensions/llm/tasks/llmChatSession.ts:129](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L129)

Returns current KV cache occupancy and total capacity statistics for the session runner.

#### Returns

[`LLMKVCacheState`](../react-native-executorch/namespaces/llm/type-aliases/LLMKVCacheState.md)

***

### reset()

> **reset**(): `void`

Defined in: [extensions/llm/tasks/llmChatSession.ts:114](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L114)

Restores the initial messages and rewinds the KV cache position to zero.
The next turn re-prefills those messages using the loaded model.

#### Returns

`void`

#### Throws

With code `RESOURCE_BUSY` if a turn is in progress.

***

### sendMessage()

> **sendMessage**(`message`, `onToken?`, `genConfig?`): `Promise`\<[`LLMChatTurnResult`](LLMChatTurnResult.md)\>

Defined in: [extensions/llm/tasks/llmChatSession.ts:141](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L141)

Sends a user message or chat turn to the model and generates a response.

#### Parameters

##### message

[`ChatMessageContent`](../react-native-executorch/namespaces/llm/type-aliases/ChatMessageContent.md)

Message string or interleaved media payload array.

##### onToken?

(`token`) => `void`

Callback fired on the RN thread for each decoded token.

##### genConfig?

[`LLMGenerationConfig`](../react-native-executorch/namespaces/llm/type-aliases/LLMGenerationConfig.md)

Generation options overriding session defaults.

#### Returns

`Promise`\<[`LLMChatTurnResult`](LLMChatTurnResult.md)\>

A promise resolving to the generated messages and turn stats.

#### Throws

With code `INVALID_ARGUMENT` if the message is
malformed, `INVALID_STATE` if the chat template is non-monotonic, or
`RESOURCE_BUSY` if another turn is in progress.

***

### stop()

> **stop**(): `void`

Defined in: [extensions/llm/tasks/llmChatSession.ts:107](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmChatSession.ts#L107)

Stops active generation and discards the current turn after its tool calls finish.

#### Returns

`void`
