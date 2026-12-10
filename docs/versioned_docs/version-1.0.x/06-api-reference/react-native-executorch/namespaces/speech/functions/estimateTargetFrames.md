# Function: estimateTargetFrames()

> **estimateTargetFrames**(`text`, `referenceText`, `referenceFrames`): `number`

Defined in: [extensions/speech/utils/reverbUtils.ts:166](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/reverbUtils.ts#L166)

Estimates the codec frames (25 per second) it takes to speak `text` at a
reference clip's pace, as Echo's `estimate_frames` does.

## Parameters

### text

`string`

The text to speak.

### referenceText

`string`

The reference clip's transcript.

### referenceFrames

`number`

The reference clip's length in frames.

## Returns

`number`

The estimate, at least 1.
