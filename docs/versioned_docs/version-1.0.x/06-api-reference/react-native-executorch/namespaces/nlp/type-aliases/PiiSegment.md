# Type Alias: PiiSegment\<Label\>

> **PiiSegment**\<`Label`\> = \{ `kind`: `"plain"`; `text`: `string`; \} \| \{ `kind`: `"entity"`; `label`: `Label`; `text`: `string`; \}

Defined in: [extensions/nlp/utils/privacyFilterUtils.ts:485](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/utils/privacyFilterUtils.ts#L485)

One run in a segmentation of source text: either a plain (uncovered) run or
a labeled entity slice. Adjacent segments cover the input without gaps or
overlaps; concatenating every `text` reproduces the input.

## Type Parameters

### Label

`Label` *extends* `string` = `string`

The entity label type; narrows to a specific model's
entity types when known, or `string` for an arbitrary model.
