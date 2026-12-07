# Type Alias: SemanticSegmenterModel\<L\>

> **SemanticSegmenterModel**\<`L`\> = `object`

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:47](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L47)

Model configuration required to instantiate a segmenter task runner.

## Type Parameters

### L

`L`

## Properties

### modelOpts

> `readonly` **modelOpts**: [`SemanticSegmenterOptions`](SemanticSegmenterOptions.md)\<`L`\>

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:55](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L55)

Image preprocessing, output mask interpolation, and label vocabulary.
`resizeMode` is fixed to `'stretch'`.
See [SemanticSegmenterOptions](SemanticSegmenterOptions.md).

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/cv/tasks/semanticSegmentation.ts:49](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/semanticSegmentation.ts#L49)

Model source: a local or remote path, program and data paths, or callback loaders.
