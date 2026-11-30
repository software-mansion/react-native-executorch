import { compileJsonSchemaConstraints } from '../../src/extensions/llm';
import type { JsonSchema } from '../../src/extensions/llm';
import { fakeFs } from '../support/blobUtilMock';

const paths = { tokenizerPath: '/tokenizer.json', tokenizerConfigPath: '/tokenizer_config.json' };

async function prepare(
  schema: JsonSchema,
  pieces: string[],
  references?: Record<string, JsonSchema>,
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
  const compiled = await compileJsonSchemaConstraints(schema, { ...paths, references });
  return {
    eos,
    compiled,
    start() {
      const callback = compiled.createCallback([eos]);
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

it.each<[JsonSchema, string, string]>([
  [
    { prefixItems: [true], contains: { type: 'string' }, unevaluatedItems: false },
    '[1,"foo"]',
    '[1,2,"foo"]',
  ],
  [
    {
      $schema: 'http://json-schema.org/draft-07/schema#',
      $ref: '#/definitions/any',
      definitions: { any: { type: 'string' } },
      const: 'ignored',
    },
    '"yes"',
    'false',
  ],
  [
    {
      $dynamicAnchor: 'node',
      anyOf: [{ const: 'leaf' }, { type: 'array', items: { $dynamicRef: '#node' } }],
    },
    '[["leaf"]]',
    '[[false]]',
  ],
  [{ type: 'array', uniqueItems: true }, '[1,2]', '[1,1]'],
  [{ type: 'array', contains: { const: 'x' } }, '["x"]', '["y"]'],
  [{ type: 'array', prefixItems: [{ type: 'integer' }], items: false }, '[1]', '[1,2]'],
  [
    {
      type: 'object',
      allOf: [{ properties: { x: { type: 'number' } } }],
      unevaluatedProperties: false,
    },
    '{"x":1}',
    '{"y":1}',
  ],
  [{ oneOf: [{ type: 'number' }, { type: 'integer' }] }, '1.5Ġ', '1Ġ'],
  [{ type: 'string', pattern: '^a[0-9]$', minLength: 2 }, '"a1"', '"aa"'],
  [{ if: { const: 'x' }, then: false }, '"y"', '"x"'],
  [{ type: 'number', multipleOf: 0.25, minimum: 1 }, '1.25Ġ', '1.1Ġ'],
  [{ type: 'object' }, '{}', '{"x":1,}'],
  [{ type: 'array' }, '[]', '[1,]'],
])('enforces schema %j before accepting a complete token', async (schema, valid, invalid) => {
  const { start, eos } = await prepare(schema, [valid, invalid]);
  const mask = start();
  expect(mask()).toEqual([0]);
  expect(mask(0)).toContain(eos);
});

it('resolves recursive local and supplied external references', async () => {
  const tree = { anyOf: [{ type: 'null' }, { type: 'array', items: { $ref: '#' } }] };
  const local = await prepare(tree, ['[[null]]', '[1]']);
  expect(local.start()()).toEqual([0]);
  const external = await prepare({ $ref: 'urn:test:item' }, ['"yes"', '"no"'], {
    'urn:test:item': { const: 'yes' },
  });
  expect(external.start()()).toEqual([0]);
});

it('handles split UTF-8, invalid bytes, extra stop tokens, and an empty mask', async () => {
  const { compiled, eos } = await prepare({ type: 'string' }, ['"', 'Ã', '©', 'ÿ', 'abc']);
  const mask = compiled.createCallback([eos, 4]);
  const inside = mask({ generatedTokens: Int32Array.of(0) })!.allowedTokens!;
  expect(inside).toContain(1);
  expect(inside).not.toContain(2);
  expect(inside).not.toContain(3);
  expect(inside).not.toContain(4);
  expect(mask({ generatedTokens: Int32Array.of(0, 1) })!.allowedTokens).toContain(2);
  expect(mask({ generatedTokens: Int32Array.of(0, 1, 2, 0) })!.allowedTokens).toContain(eos);
  const impossible = await prepare(false, ['a']);
  expect(() => impossible.start()()).toThrow(expect.objectContaining({ code: 'EXECUTION_FAILED' }));
});

it('rejects invalid schemas and incompatible EOS configuration', async () => {
  await expect(prepare({ type: 'imaginary' }, ['0'])).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
  const { compiled } = await prepare(true, ['0']);
  expect(() => compiled.createCallback([])).toThrow(
    expect.objectContaining({ code: 'INVALID_ARGUMENT' })
  );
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
    undefined,
    decoder
  );
  const mask = start();
  expect(mask(0)).toEqual(expect.arrayContaining([1, 2]));
  expect(mask(0, 2, 3)).toContain(4);
  expect(mask(0, 2, 3, 4, 0)).toContain(eos);
});
