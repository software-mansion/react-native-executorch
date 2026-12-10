# Function: splitSentences()

> **splitSentences**(`text`): [`SentenceSegment`](../type-aliases/SentenceSegment.md)[]

Defined in: [extensions/nlp/utils/translationUtils.ts:70](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/utils/translationUtils.ts#L70)

Splits text into sentences for sentence-level translation models. Line
breaks are kept as separators so the translation keeps the source layout.

## Parameters

### text

`string`

The text to split.

## Returns

[`SentenceSegment`](../type-aliases/SentenceSegment.md)[]

The sentences in order, each with the separator that followed it.
The last separator is empty.
