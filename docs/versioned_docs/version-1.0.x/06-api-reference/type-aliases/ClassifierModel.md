# Type Alias: ClassifierModel\<L\>

> **ClassifierModel**\<`L`\> = `object`

Defined in: [extensions/cv/tasks/classification.ts:33](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/classification.ts#L33)

Model configuration required to instantiate a classifier task runner.

## Type Parameters

### L

`L`

## Properties

### modelOpts

> `readonly` **modelOpts**: [`ClassifierOptions`](ClassifierOptions.md)\<`L`\>

Defined in: [extensions/cv/tasks/classification.ts:41](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/classification.ts#L41)

Image preprocessing and label vocabulary. The `labels` array length must
match the model's output dimension.
See [ClassifierOptions](ClassifierOptions.md).

***

### modelPath

> `readonly` **modelPath**: [`ModelSource`](ModelSource.md)

Defined in: [extensions/cv/tasks/classification.ts:35](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/classification.ts#L35)

Model source: a local or remote path, program and data paths, or callback loaders.
