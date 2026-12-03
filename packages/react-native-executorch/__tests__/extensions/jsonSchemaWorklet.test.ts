import { transformFileSync } from '@babel/core';
import { runInNewContext } from 'node:vm';
import type { JsonSchema } from '../../src/extensions/llm';
import type * as JsonEngine from '../../src/extensions/llm/utils/json/json';

const cases: [string, JsonSchema, string, string][] = [
  [
    'local reference',
    { $ref: '#/$defs/answer', $defs: { answer: { const: true } } },
    'true',
    'false',
  ],
  [
    'decimal multiple',
    { type: 'number', minimum: 0.13, maximum: 0.22, multipleOf: 0.05 },
    '1.5e-1',
    '0.19',
  ],
  [
    'escaped required key',
    { required: ['😀'], maxProperties: 1 },
    '{"\\ud83d\\ude00":true}',
    '{"\\ud83e',
  ],
  [
    'contradictory optional property',
    {
      type: 'object',
      properties: { a: { type: 'string', minLength: 3, maxLength: 1 }, b: { type: 'number' } },
      required: ['b'],
      additionalProperties: false,
    },
    '{"b":1}',
    '{"a',
  ],
];

let engine: typeof JsonEngine;

beforeAll(() => {
  const filename = require.resolve('../../src/extensions/llm/utils/json/json');
  const compiled = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    presets: ['module:@react-native/babel-preset'],
    plugins: ['react-native-worklets/plugin'],
  });
  engine = {} as typeof JsonEngine;
  runInNewContext(compiled!.code!, { exports: engine, global: { Error }, require });
});

it.each(cases)(
  'checks a %s after the Worklets plugin transforms the matcher',
  (_label, schema, valid, dead) => {
    engine.validateJsonSchema(schema);
    const matcher = engine.createJsonMatcher(schema);
    const consume = (text: string) =>
      Array.from(text).reduce(
        (state, char) => matcher.transition(state, char.charCodeAt(0)),
        matcher.initial
      );

    expect(matcher.accepting(consume(valid))).toBe(true);
    expect(matcher.viable(consume(dead))).toBe(false);
  }
);
