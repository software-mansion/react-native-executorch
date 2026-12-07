# Function: createLLMTranslator()

> **createLLMTranslator**(`config`, `runtime?`): `Promise`\<[`Translator`](../react-native-executorch/namespaces/nlp/type-aliases/Translator.md)\>

Defined in: [extensions/llm/tasks/llmTranslation.ts:100](https://github.com/software-mansion/react-native-executorch/blob/102ef3afeb99c36337dd8e7bc0f0d87e8908edad/packages/react-native-executorch/src/extensions/llm/tasks/llmTranslation.ts#L100)

Creates a translator on top of an instruction-tuned LLM such as EuroLLM or
Hy-MT2.

Every line is sent as its own single-turn chat with the model card's
translation prompt, from an empty KV cache, and decoded greedily. One model
translates between any two of its languages, so the pair can change per
call.

## Parameters

### config

[`LLMTranslatorModel`](../type-aliases/LLMTranslatorModel.md)

Model, tokenizer and tokenizer config paths. See
[LLMTranslatorModel](../type-aliases/LLMTranslatorModel.md).

### runtime?

`WorkletRuntime`

Optional worklet runtime thread on which to run the model
execution.

## Returns

`Promise`\<[`Translator`](../react-native-executorch/namespaces/nlp/type-aliases/Translator.md)\>

A promise resolving to the instantiated [LLMTranslator](../type-aliases/LLMTranslator.md).

## Throws

With code `LOAD_FAILED` if the model or
tokenizer fails to load, or `SCHEMA_MISMATCH` if the model schema does not
match a text LLM.
