# Type Alias: Translator

> **Translator** = `object`

Defined in: [extensions/nlp/utils/translationUtils.ts:20](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/utils/translationUtils.ts#L20)

Translation task runner, shared by every translation pipeline.

## Properties

### dispose()

> `readonly` **dispose**: () => `void`

Defined in: [extensions/nlp/utils/translationUtils.ts:24](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/utils/translationUtils.ts#L24)

Releases all allocated native resources.

#### Returns

`void`

***

### translate()

> `readonly` **translate**: (`text`, `languages`, `onToken?`) => `Promise`\<`string`\>

Defined in: [extensions/nlp/utils/translationUtils.ts:38](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/utils/translationUtils.ts#L38)

Asynchronously translates text. Line breaks are kept.

#### Parameters

##### text

`string`

The text to translate.

##### languages

[`TranslationLanguages`](TranslationLanguages.md)

The source and target language. A model built for one
language pair accepts only that pair.

##### onToken?

(`token`) => `void`

Optional callback fired on the RN thread with each newly
decoded piece of the translation.

#### Returns

`Promise`\<`string`\>

A promise resolving to the translated text.

#### Throws

With code `INVALID_ARGUMENT` if the model does
not translate between `languages`, `RESOURCE_BUSY` if the model is in use,
or `RESOURCE_DISPOSED` if disposed.

***

### translateStop()

> `readonly` **translateStop**: () => `void`

Defined in: [extensions/nlp/utils/translationUtils.ts:48](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/utils/translationUtils.ts#L48)

Interrupts an active translation call, which returns the text translated
so far.

#### Returns

`void`
