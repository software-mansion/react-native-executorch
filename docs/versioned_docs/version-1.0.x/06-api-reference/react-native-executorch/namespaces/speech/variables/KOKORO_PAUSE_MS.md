# Variable: KOKORO\_PAUSE\_MS

> `const` **KOKORO\_PAUSE\_MS**: `Record`\<`string`, `number`\>

Defined in: [extensions/speech/utils/kokoroUtils.ts:44](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/speech/utils/kokoroUtils.ts#L44)

Silence (in milliseconds) appended after a chunk ending with a given phoneme,
so pauses between subsentences sound natural. Phonemes absent from the map
get no pause.
