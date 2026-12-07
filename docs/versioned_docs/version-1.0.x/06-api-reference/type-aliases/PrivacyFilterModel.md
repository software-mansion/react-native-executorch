# Type Alias: PrivacyFilterModel\<Label\>

> **PrivacyFilterModel**\<`Label`\> = `object`

Defined in: [extensions/nlp/tasks/privacyFilter.ts:64](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/privacyFilter.ts#L64)

Model configuration required to instantiate a privacy filter task runner.

## Type Parameters

### Label

`Label` *extends* `string` = `string`

The model's BIOES label space.

## Properties

### modelOpts

> `readonly` **modelOpts**: [`PrivacyFilterOptions`](PrivacyFilterOptions.md)\<`Label`\>

Defined in: [extensions/nlp/tasks/privacyFilter.ts:73](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/privacyFilter.ts#L73)

Label space and decoding options, defined alongside the model in the
`models` registry.

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/nlp/tasks/privacyFilter.ts:66](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/privacyFilter.ts#L66)

Local path or remote URL of the `.pte` model.

***

### tokenizerPath

> `readonly` **tokenizerPath**: `string`

Defined in: [extensions/nlp/tasks/privacyFilter.ts:68](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/privacyFilter.ts#L68)

Local path or remote URL of the matching `tokenizer.json`.
