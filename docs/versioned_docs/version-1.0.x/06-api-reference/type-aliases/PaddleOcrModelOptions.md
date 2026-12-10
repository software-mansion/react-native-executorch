# Type Alias: PaddleOcrModelOptions

> **PaddleOcrModelOptions** = `object`

Defined in: [extensions/cv/tasks/paddleOcr.ts:66](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/paddleOcr.ts#L66)

Options for the PP-OCRv6 pipeline.

## Properties

### defaultConfidenceThreshold

> `readonly` **defaultConfidenceThreshold**: `number`

Defined in: [extensions/cv/tasks/paddleOcr.ts:71](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/cv/tasks/paddleOcr.ts#L71)

Drop detections whose confidence falls below this, unless a call overrides
it.
