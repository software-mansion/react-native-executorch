# Type Alias: MarianTranslator

> **MarianTranslator** = [`Translator`](../react-native-executorch/namespaces/nlp/type-aliases/Translator.md) & `object`

Defined in: [extensions/nlp/tasks/marianTranslation.ts:59](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/nlp/tasks/marianTranslation.ts#L59)

Marian (Opus-MT) translation task runner. The text is split into sentences,
which are translated one at a time.

## Type Declaration

### translateWorklet()

> `readonly` **translateWorklet**: (`text`, `languages`, `onToken?`) => `string`

Synchronous version of [Translator.translate](../react-native-executorch/namespaces/nlp/type-aliases/Translator.md#translate) to be executed
directly on the caller or worklet thread.

#### Parameters

##### text

`string`

##### languages

[`TranslationLanguages`](../react-native-executorch/namespaces/nlp/type-aliases/TranslationLanguages.md)

##### onToken?

(`token`) => `void`

#### Returns

`string`
