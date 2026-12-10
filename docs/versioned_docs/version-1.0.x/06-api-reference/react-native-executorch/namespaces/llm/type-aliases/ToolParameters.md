# Type Alias: ToolParameters

> **ToolParameters** = `object`

Defined in: [extensions/llm/utils/toolCalling.ts:12](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/utils/toolCalling.ts#L12)

JSON Schema definition for tool parameter inputs.

## Indexable

\[`key`: `string`\]: `unknown`

## Properties

### properties?

> `readonly` `optional` **properties**: `Record`\<`string`, `unknown`\>

Defined in: [extensions/llm/utils/toolCalling.ts:16](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/utils/toolCalling.ts#L16)

JSON Schema properties mapping parameter names to their schemas.

***

### required?

> `readonly` `optional` **required**: readonly `string`[]

Defined in: [extensions/llm/utils/toolCalling.ts:18](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/utils/toolCalling.ts#L18)

Names of required parameters.

***

### type?

> `readonly` `optional` **type**: `"object"` \| `string`

Defined in: [extensions/llm/utils/toolCalling.ts:14](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/utils/toolCalling.ts#L14)

JSON Schema type, typically `'object'`.
