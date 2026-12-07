# Function: createChatPreprocessor()

> **createChatPreprocessor**(`config`): [`ChatPreprocessor`](../type-aliases/ChatPreprocessor.md)

Defined in: [extensions/llm/utils/chatPreprocessor.ts:310](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/utils/chatPreprocessor.ts#L310)

Handles Jinja template formatting and media tensor preprocessing for chat
turns.

## Parameters

### config

[`ChatPreprocessorConfig`](../type-aliases/ChatPreprocessorConfig.md)

Preprocessor configuration including template and preprocessor
settings.

## Returns

[`ChatPreprocessor`](../type-aliases/ChatPreprocessor.md)

A ChatPreprocessor object containing process, render, buildPrompt,
clear, and dispose methods.
