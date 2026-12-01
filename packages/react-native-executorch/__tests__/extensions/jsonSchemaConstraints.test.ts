import { compileJsonSchemaConstraints } from '../../src/extensions/llm';
import type { JsonSchema } from '../../src/extensions/llm';
import { fakeFs } from '../support/blobUtilMock';

const paths = { tokenizerPath: '/tokenizer.json', tokenizerConfigPath: '/tokenizer_config.json' };

async function prepare(
  schema: JsonSchema,
  pieces: string[],
  decoder: object = { type: 'ByteLevel' }
) {
  const eos = pieces.length;
  const tokenizer = {
    model: { type: 'BPE', vocab: Object.fromEntries(pieces.map((piece, id) => [piece, id])) },
    decoder,
    // eslint-disable-next-line camelcase
    added_tokens: [{ content: '<end>', id: eos }],
  };
  // The test filesystem writes ASCII strings.
  fakeFs.write(
    paths.tokenizerPath,
    JSON.stringify(tokenizer).replace(
      /[^ -~]/g,
      (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0')
    )
  );
  fakeFs.write(paths.tokenizerConfigPath, '{"eos_token":"<end>"}');
  const compiled = await compileJsonSchemaConstraints(schema, paths);
  return {
    eos,
    compiled,
    start() {
      const callback = compiled.forGeneration();
      return (...ids: number[]) =>
        Array.from(callback({ generatedTokens: Int32Array.from(ids) })!.allowedTokens!);
    },
  };
}

it('constrains a nested document across token boundaries and isolates generations', async () => {
  const { start, eos } = await prepare(
    {
      type: 'object',
      properties: { tags: { type: 'array', items: { enum: ['x', 'y'] }, minItems: 1 } },
      required: ['tags'],
      additionalProperties: false,
    },
    ['{', '"tags":[', '"x"]}', '}', ']}', '"z"]}', '{"other":0}', '"y",', ',"tags":[]']
  );
  const first = start();
  const second = start();
  expect(first()).toContain(0);
  expect(first(0, 1)).toEqual(expect.arrayContaining([2, 7]));
  expect(first(0, 1)).not.toContain(4);
  expect(first(0, 1)).not.toContain(5);
  expect(second()).not.toContain(eos);
  expect(first(0, 1, 2)).toContain(eos);
});

it('retains the cursor between samples and starts fresh for the next generation', async () => {
  const { compiled, eos } = await prepare({ const: 'yes' }, ['"', 'yes']);
  const first = compiled.forGeneration();
  const second = compiled.forGeneration();
  const prefix = { generatedTokens: Int32Array.of(0) };
  const initial = { generatedTokens: new Int32Array() };

  const afterQuote = first(prefix)!.allowedTokens!;
  expect(Array.from(afterQuote)).toEqual([1]);
  expect(Array.from(second(initial)!.allowedTokens!)).toEqual([0]);
  expect(first(prefix)!.allowedTokens).toBe(afterQuote);
  expect(first({ generatedTokens: Int32Array.of(0, 1, 0) })!.allowedTokens).toContain(eos);
  const reset = first(initial)!.allowedTokens!;
  expect(Array.from(reset)).toEqual([0]);
  expect(first(initial)!.allowedTokens).toBe(reset);
});

it.each<[JsonSchema, string, string]>([
  [{ type: 'array', prefixItems: [{ type: 'integer' }], items: false }, '[1]', '[1,2]'],
  [{ type: 'object', maxProperties: 0 }, '{}', '{"x":1}'],
  [{ type: 'object', required: ['x'] }, '{"x":0}', '{}'],
  [{ type: 'number', multipleOf: 0.25, minimum: 1 }, '1.25Ġ', '1.1Ġ'],
  [{ type: 'object' }, '{}', '{"x":1,}'],
  [{ type: 'array' }, '[]', '[1,]'],
])('enforces schema %j before accepting a complete token', async (schema, valid, invalid) => {
  const { start, eos } = await prepare(schema, [valid, invalid]);
  const mask = start();
  expect(mask()).toEqual([0]);
  expect(mask(0)).toContain(eos);
});

it('checks recursive local references while emitting the nested value', async () => {
  const schema = {
    type: 'object',
    properties: { child: { $ref: '#' } },
    additionalProperties: false,
  };
  const { start } = await prepare(schema, ['{"child":', '{}', 'false', '}']);
  expect(start()(0)).toContain(1);
  expect(start()(0)).not.toContain(2);
});

it.each<JsonSchema>([
  { items: { uniqueItems: true } },
  { contains: { type: 'string' } },
  { unevaluatedProperties: false },
  { if: true, then: false },
  { oneOf: [true, false] },
  { pattern: '^abc$' },
  { const: { x: 1 } },
  { $ref: 'https://example.org/schema' },
  { $ref: '#' },
  { $schema: 'http://json-schema.org/draft-07/schema#' },
])('rejects unsupported constraints before generation: %j', async (schema) => {
  await expect(compileJsonSchemaConstraints(schema, paths)).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
});

it('handles split UTF-8, invalid bytes, premature EOS, and an empty mask', async () => {
  const { compiled, eos } = await prepare({ type: 'string' }, ['"', 'Ã', '©', 'ÿ', 'abc']);
  const mask = compiled.forGeneration();
  const inside = mask({ generatedTokens: Int32Array.of(0) })!.allowedTokens!;
  expect(inside).toContain(1);
  expect(inside).not.toContain(2);
  expect(inside).not.toContain(3);
  expect(inside).not.toContain(eos);
  expect(mask({ generatedTokens: Int32Array.of(0, 1) })!.allowedTokens).toContain(2);
  expect(mask({ generatedTokens: Int32Array.of(0, 1, 2, 0) })!.allowedTokens).toContain(eos);
  const impossible = await prepare(false, ['a']);
  expect(() => impossible.start()()).toThrow(expect.objectContaining({ code: 'EXECUTION_FAILED' }));
});

it('rejects invalid schemas', async () => {
  await expect(prepare({ type: 'imaginary' }, ['0'])).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
});

it('preserves duplicate byte pieces and handles SentencePiece byte fallback', async () => {
  const decoder = {
    type: 'Sequence',
    decoders: [
      { type: 'Replace', pattern: { String: '▁' }, content: ' ' },
      { type: 'ByteFallback' },
      { type: 'Fuse' },
    ],
  };
  const { start, eos } = await prepare(
    { const: ' é' },
    ['"', '▁', '<0x20>', '<0xC3>', '<0xA9>'],
    decoder
  );
  const mask = start();
  expect(mask(0)).toEqual(expect.arrayContaining([1, 2]));
  expect(mask(0, 2, 3)).toContain(4);
  expect(mask(0, 2, 3, 4, 0)).toContain(eos);
});
