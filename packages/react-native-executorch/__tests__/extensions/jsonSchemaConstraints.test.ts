import { compileJsonSchemaConstraints, createLLMRunner } from '../../src/extensions/llm';
import type { JsonSchema } from '../../src/extensions/llm';
import { fakeFs } from '../support/blobUtilMock';
import { registerFakeLLM } from '../support/fakeLLM';
import { tracked } from '../support/lifetime';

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

it('reserves runner stop IDs for completion even when their bytes could extend the JSON', async () => {
  const { compiled, eos } = await prepare({ type: 'string' }, ['"', 'a', 'b', '"a"']);
  const callback = compiled.forGeneration();
  const stopTokenIds = [1, 3];
  const mask = (...ids: number[]) =>
    Array.from(callback({ generatedTokens: Int32Array.from(ids), stopTokenIds })!.allowedTokens!);

  expect(mask()).toEqual([0]);
  expect(mask(0).sort()).toEqual([0, 2]);
  expect(mask(0, 2, 0)).toEqual(stopTokenIds);
  expect(callback({ generatedTokens: Int32Array.of(0, 2, 0) })!.allowedTokens).toEqual(
    Int32Array.of(eos)
  );
});

it('stops the runner with the model EOS when it differs from the tokenizer EOS', async () => {
  const modelPath = '/model.pte';
  registerFakeLLM(modelPath, paths.tokenizerPath, {
    eosToken: '<model-end>',
    generations: [{ response: 'true' }],
  });
  const { compiled } = await prepare({ const: true }, ['<model-end>', 'true']);
  const runner = tracked(await createLLMRunner(modelPath, paths.tokenizerPath));
  const onToken = jest.fn();

  const stats = runner.generate(
    'prompt',
    { constraints: compiled.forGeneration(), maxNewTokens: 4 },
    onToken
  );
  expect(stats.numTokens).toBe(1);
  expect(onToken.mock.calls).toEqual([['true']]);

  runner.reset();
  onToken.mockClear();
  expect(() =>
    runner.generate(
      'prompt',
      { constraints: compiled.forGeneration(), ignoreEos: true, maxNewTokens: 4 },
      onToken
    )
  ).toThrow(expect.objectContaining({ code: 'INVALID_ARGUMENT' }));
  expect(onToken).not.toHaveBeenCalled();
});

it.each<[JsonSchema, string, string]>([
  [{ type: 'array', prefixItems: [{ type: 'integer' }], items: false }, '[1]', '[1,2]'],
  [{ type: 'object', maxProperties: 0 }, '{}', '{"x":1}'],
  [{ type: 'object', required: ['x'] }, '{"x":0}', '{}'],
  [{ type: 'array', items: { type: 'number', multipleOf: 0.25, minimum: 1 } }, '[1.25]', '[1.1]'],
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

const sentencePieceDecoder = {
  type: 'Sequence',
  decoders: [
    { type: 'Replace', pattern: { String: '▁' }, content: ' ' },
    { type: 'ByteFallback' },
    { type: 'Fuse' },
  ],
};

it('preserves duplicate byte pieces and handles SentencePiece byte fallback', async () => {
  const { start, eos } = await prepare(
    { const: ' é' },
    ['"', '▁', '<0x20>', '<0xC3>', '<0xA9>'],
    sentencePieceDecoder
  );
  const mask = start();
  expect(mask(0)).toEqual(expect.arrayContaining([1, 2]));
  expect(mask(0, 2, 3)).toContain(4);
  expect(mask(0, 2, 3, 4, 0)).toContain(eos);
});

it('counts a four-byte emoji split across tokens as one character inside a JSON field', async () => {
  const { start, eos } = await prepare(
    {
      type: 'object',
      properties: { icon: { type: 'string', minLength: 1, maxLength: 1 } },
      required: ['icon'],
      additionalProperties: false,
    },
    ['{"icon":"', '<0xF0>', '<0x9F>', '<0xAB>', '<0x8E>', '"}', 'x'],
    sentencePieceDecoder
  );
  const mask = start();
  expect(mask(0)).not.toContain(5);
  for (const prefix of [
    [0, 1],
    [0, 1, 2],
    [0, 1, 2, 3],
  ]) {
    const allowed = mask(...prefix);
    expect(allowed).toContain(prefix.length);
    expect(allowed).not.toContain(5);
    expect(allowed).not.toContain(eos);
  }
  expect(mask(0, 1, 2, 3, 4)).toEqual([5]);
  expect(mask(0, 1, 2, 3, 4, 5)).toContain(eos);
});

it.each([
  ['missing tokenizer file', undefined, 'LOAD_FAILED'],
  ['malformed tokenizer JSON', '{', 'LOAD_FAILED'],
  [
    'unsupported decoder',
    { model: { type: 'BPE', vocab: { x: 0 } }, decoder: { type: 'WordPiece' } },
    'INVALID_ARGUMENT',
  ],
  [
    'missing EOS token',
    { model: { type: 'BPE', vocab: { x: 0 } }, decoder: { type: 'ByteLevel' } },
    'LOAD_FAILED',
  ],
] as const)('reports a %s during compilation', async (_label, tokenizer, code) => {
  fakeFs.write(paths.tokenizerConfigPath, '{"eos_token":"<end>"}');
  if (tokenizer !== undefined) {
    fakeFs.write(
      paths.tokenizerPath,
      typeof tokenizer === 'string' ? tokenizer : JSON.stringify(tokenizer)
    );
  }
  await expect(compileJsonSchemaConstraints(true, paths)).rejects.toMatchObject({ code });
});

it('limits structural whitespace across and within tokens while preserving string contents', async () => {
  const { start, eos } = await prepare({ type: 'array' }, [
    '[',
    'Ġ',
    'Ġ[',
    'ĠĠ',
    'Ċ',
    '"aĠĠb"',
    'Ġ]',
    ']Ċ',
    ']',
    '"aĠĠb"Ġ]',
  ]);
  const mask = start();
  expect(mask()).toEqual([0]);
  expect(mask(0)).not.toContain(3);
  const afterSpace = mask(0, 1);
  expect(afterSpace).not.toContain(1);
  expect(afterSpace).not.toContain(4);
  expect(afterSpace).toContain(9);
  const afterString = mask(0, 1, 5);
  expect(afterString).toContain(6);
  expect(afterString).not.toContain(7);
  expect(mask(0, 1, 5, 6)).toEqual([eos]);
});

it('allows a root number to end or continue with digits, without trailing whitespace', async () => {
  const { start, eos } = await prepare({ type: 'number' }, ['1', '2', 'Ġ', 'Ġ1', '1Ċ']);
  const mask = start();
  expect(mask().sort()).toEqual([0, 1]);
  expect(mask(0).sort()).toEqual([0, 1, eos]);
  expect(mask(0, 1)).toContain(eos);
});
