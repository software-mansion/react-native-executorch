# Function: createPhonemizer()

> **createPhonemizer**(`config`): [`Phonemizer`](../type-aliases/Phonemizer.md)

Defined in: [extensions/speech/utils/phonemizer.ts:119](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/phonemizer.ts#L119)

Creates a grapheme-to-phoneme (G2P) pipeline for the configured language.

## Parameters

### config

[`PhonemizerConfig`](../type-aliases/PhonemizerConfig.md)

Phonemizer configuration and asset paths.
See [PhonemizerConfig](../type-aliases/PhonemizerConfig.md).

## Returns

[`Phonemizer`](../type-aliases/Phonemizer.md)

The native [Phonemizer](../type-aliases/Phonemizer.md) instance.

## Throws

With code `INVALID_STATE` if the native build
lacks phonemizer support, or `LOAD_FAILED` if phonemizer assets fail to load.
