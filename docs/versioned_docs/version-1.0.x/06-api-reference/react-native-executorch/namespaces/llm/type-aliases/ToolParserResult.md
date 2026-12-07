# Type Alias: ToolParserResult

> **ToolParserResult** = `object`

Defined in: [extensions/llm/utils/toolCalling.ts:66](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/utils/toolCalling.ts#L66)

Structured tool parsing result containing detected tool calls and remaining text.

## Properties

### textContent?

> `readonly` `optional` **textContent**: `string`

Defined in: [extensions/llm/utils/toolCalling.ts:70](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/utils/toolCalling.ts#L70)

Remaining text content after tool call extraction.

***

### toolCalls

> `readonly` **toolCalls**: readonly [`ToolCall`](ToolCall.md)[]

Defined in: [extensions/llm/utils/toolCalling.ts:68](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/utils/toolCalling.ts#L68)

Detected tool calls extracted from the model output.
