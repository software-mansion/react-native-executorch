# Type Alias: ReverbSamplingOptions

> **ReverbSamplingOptions** = `object`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:134](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L134)

Sampler settings; the defaults are the measured ones.

## Properties

### remaskRatio?

> `readonly` `optional` **remaskRatio**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:141](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L141)

Held codes re-masked per new commit, in `[0, 1]`. Defaults to 0.25.

***

### seed?

> `readonly` `optional` **seed**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:143](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L143)

Integer seed for reproducible takes. Random by default.

***

### steps?

> `readonly` `optional` **steps**: `number`

Defined in: [extensions/speech/tasks/reverbTextToSpeech.ts:139](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/tasks/reverbTextToSpeech.ts#L139)

Main passes. Defaults to 6.
NOTE: total number of steps (including polish pass) is always N + 2
