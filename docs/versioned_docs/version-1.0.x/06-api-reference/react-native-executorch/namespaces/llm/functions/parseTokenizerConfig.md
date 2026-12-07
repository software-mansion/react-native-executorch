# Function: parseTokenizerConfig()

> **parseTokenizerConfig**(`config`): [`TokenizerChatConfig`](../type-aliases/TokenizerChatConfig.md)

Defined in: [extensions/llm/utils/tokenizerConfig.ts:41](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/utils/tokenizerConfig.ts#L41)

Parses raw JSON configuration from `tokenizer_config.json` into a normalized format.

## Parameters

### config

`any`

Raw JSON object from tokenizer_config.json.

## Returns

[`TokenizerChatConfig`](../type-aliases/TokenizerChatConfig.md)

A parsed TokenizerChatConfig object.

## Throws

With code `LOAD_FAILED` if `chat_template` is not
a string or `eos_token` is missing.
