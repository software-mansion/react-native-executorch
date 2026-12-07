# Type Alias: SupertonicVoiceStyle

> **SupertonicVoiceStyle** = `object`

Defined in: [extensions/speech/utils/supertonicUtils.ts:181](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/supertonicUtils.ts#L181)

Parsed voice style tensors required by Supertonic 3 for style conditioning.

## Properties

### styleDp

> `readonly` **styleDp**: `Float32Array`

Defined in: [extensions/speech/utils/supertonicUtils.ts:185](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/supertonicUtils.ts#L185)

Duration predictor style embedding tensor data of shape [1, 8, 16] (128 floats).

***

### styleTtl

> `readonly` **styleTtl**: `Float32Array`

Defined in: [extensions/speech/utils/supertonicUtils.ts:183](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/supertonicUtils.ts#L183)

Text-to-latent style embedding tensor data of shape [1, 50, 256] (12,800 floats).
