import { transformFileSync } from '@babel/core';
import { runInNewContext } from 'node:vm';
import type * as JsonEngine from '../../src/extensions/llm/utils/json/json';

it('resolves local references after the Worklets plugin captures the matcher helpers', () => {
  const filename = require.resolve('../../src/extensions/llm/utils/json/json');
  const compiled = transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    presets: ['module:@react-native/babel-preset'],
    plugins: ['react-native-worklets/plugin'],
  });
  const engine = {} as typeof JsonEngine;
  runInNewContext(compiled!.code!, { exports: engine, global: { Error }, require });

  const schema = { $ref: '#/$defs/answer', $defs: { answer: { const: true } } };
  engine.validateJsonSchema(schema);
  const matcher = engine.createJsonMatcher(schema);
  const consume = (text: string) =>
    Array.from(text).reduce(
      (state, char) => matcher.transition(state, char.charCodeAt(0)),
      matcher.initial
    );

  expect(matcher.accepting(consume('true'))).toBe(true);
  expect(matcher.viable(consume('false'))).toBe(false);
});
