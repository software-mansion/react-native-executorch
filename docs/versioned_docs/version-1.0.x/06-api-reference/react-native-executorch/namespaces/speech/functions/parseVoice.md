# Function: parseVoice()

> **parseVoice**(`base64`): `Float32Array`

Defined in: [extensions/speech/utils/kokoroUtils.ts:66](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/kokoroUtils.ts#L66)

Parses a base64-encoded Kokoro voice file into its raw float rows. Each row
holds a [KOKORO\_VOICE\_REF\_SIZE](../variables/KOKORO_VOICE_REF_SIZE.md)-long reference vector for one input
token count.

## Parameters

### base64

`string`

The base64 contents of the voice `.bin` file.

## Returns

`Float32Array`

The flattened voice matrix, row-major.
