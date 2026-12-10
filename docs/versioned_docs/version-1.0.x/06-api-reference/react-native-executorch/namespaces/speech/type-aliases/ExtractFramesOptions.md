# Type Alias: ExtractFramesOptions

> **ExtractFramesOptions** = `object`

Defined in: [extensions/speech/utils/vadUtils.ts:12](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/vadUtils.ts#L12)

Options controlling how [extractFrames](../functions/extractFrames.md) slices and filters the waveform.

## Properties

### hopLength

> `readonly` **hopLength**: `number`

Defined in: [extensions/speech/utils/vadUtils.ts:16](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/vadUtils.ts#L16)

Number of samples between consecutive frames.

***

### numFrames

> `readonly` **numFrames**: `number`

Defined in: [extensions/speech/utils/vadUtils.ts:14](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/vadUtils.ts#L14)

Number of audio frames to extract and write into the destination tensor.

***

### preemphasis

> `readonly` **preemphasis**: `number`

Defined in: [extensions/speech/utils/vadUtils.ts:18](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/vadUtils.ts#L18)

Pre-emphasis filter coefficient.
