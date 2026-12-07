# Function: parseVoiceStyle()

> **parseVoiceStyle**(`json`): [`SupertonicVoiceStyle`](../type-aliases/SupertonicVoiceStyle.md)

Defined in: [extensions/speech/utils/supertonicUtils.ts:196](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/supertonicUtils.ts#L196)

Parses raw JSON voice style object data into Float32Arrays.

## Parameters

### json

`any`

The parsed JSON voice style object.

## Returns

[`SupertonicVoiceStyle`](../type-aliases/SupertonicVoiceStyle.md)

Parsed SupertonicVoiceStyle containing styleTtl and styleDp Float32Arrays.

## Throws

With code `LOAD_FAILED` if the voice style JSON
format is invalid or missing required tensor data.
