import { compileJsonSchemaConstraints } from '../../src/extensions/llm/utils/jsonSchemaConstraints';
import { fakeFs } from '../support/blobUtilMock';

const paths = {
  tokenizerPath: '/models/tokenizer.json',
  tokenizerConfigPath: '/models/tokenizer_config.json',
};

const pieces = [
  '{',
  '}',
  '[',
  ']',
  ',',
  ':',
  '"',
  '"method":',
  '"count":',
  '"items":',
  '"card"',
  '"cash"',
  '"bank"',
  '0',
  '2',
  '01',
  '2.5',
  '2e-3',
  'true',
  'false',
  'null',
  '"x"',
  ',"items":[true',
  '"cash"}',
  'Ã',
  '©',
  'ÿ',
  '\\',
  'u00e9',
  '\\q',
  'Ġ',
  'Ċ',
  '"}}',
];

const EOS = pieces.length;
const SPECIAL = EOS + 1;
const id = (piece: string) => {
  const index = pieces.indexOf(piece);
  if (index < 0) throw new Error(`Unknown fixture token ${piece}`);
  return index;
};

const defaultTokenizer = {
  model: { type: 'BPE', vocab: Object.fromEntries(pieces.map((piece, index) => [piece, index])) },
  decoder: { type: 'ByteLevel' },
  // Hugging Face tokenizer JSON field.
  // eslint-disable-next-line camelcase
  added_tokens: [
    { id: EOS, content: '<end>' },
    { id: SPECIAL, content: '<special>' },
  ],
};

function writeTokenizer(tokenizer: unknown) {
  // The fake filesystem stores only ASCII fixtures.
  const json = JSON.stringify(tokenizer).replace(
    /[^ -~]/g,
    (character) => '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0')
  );
  fakeFs.write(paths.tokenizerPath, json);
}

beforeEach(() => {
  writeTokenizer(defaultTokenizer);
  // eslint-disable-next-line camelcase
  fakeFs.write(paths.tokenizerConfigPath, JSON.stringify({ eos_token: { content: '<end>' } }));
});

async function compile(schema: unknown) {
  const createConstraints = await compileJsonSchemaConstraints(schema, paths);
  const constraints = createConstraints();
  return (...generated: string[]) =>
    Array.from(constraints({ generatedTokens: Int32Array.from(generated, id) })!.allowedTokens!);
}

it('enforces required fields and enums across token boundaries', async () => {
  const mask = await compile({
    type: 'object',
    properties: {
      method: { enum: ['card', 'cash'] },
      count: { type: 'integer' },
    },
    required: ['method'],
    additionalProperties: false,
  });

  expect(mask()).toContain(id('{'));
  expect(mask()).not.toContain(EOS);
  expect(mask('{')).not.toContain(id('}'));
  expect(mask('{')).not.toContain(id('"count":'));
  const options = mask('{', '"method":');
  expect(options).toEqual(expect.arrayContaining([id('"card"'), id('"cash"}')]));
  expect(options).not.toContain(id('"bank"'));
  expect(options).not.toContain(SPECIAL);

  const complete = mask('{', '"method":', '"cash"}');
  expect(complete).toContain(EOS);
  expect(complete).not.toContain(id('}'));
  expect(mask('{', '"method":', '"card"', ',', '"count":')).not.toContain(id('2.5'));
  expect(mask('{', '"method":', '"card"', ',', '"count":', '2', '}')).toContain(EOS);
});

it('allows typed nested arrays and rejects trailing commas and invalid number tokens', async () => {
  const mask = await compile({
    type: 'array',
    items: { type: 'array', items: { type: 'number' } },
  });

  expect(mask('[')).toContain(id(']'));
  expect(mask('[', '[')).toEqual(expect.arrayContaining([id('2.5'), id('2e-3')]));
  expect(mask('[', '[')).not.toContain(id('01'));
  expect(mask('[', '[', '2', ',')).not.toContain(id(']'));
  expect(mask('[', '[', '2', ']', ',')).not.toContain(id(']'));
  expect(mask('[', '[', '2.5', ',', '2e-3', ']', ']')).toContain(EOS);
});

it('allows a multi-token UTF-8 character and valid JSON escapes inside strings', async () => {
  const mask = await compile({ type: 'string' });
  expect(mask('"')).toContain(id('Ã'));
  expect(mask('"')).not.toContain(id('©'));
  expect(mask('"')).not.toContain(id('ÿ'));
  expect(mask('"')).not.toContain(id('\\q'));
  expect(mask('"', 'Ã')).toContain(id('©'));
  expect(mask('"', 'Ã')).not.toContain(id('"'));
  expect(mask('"', 'Ã', '©', '"')).toContain(EOS);
  expect(mask('"', '\\', 'u00e9', '"')).toContain(EOS);
  expect(mask('"', 'Ċ')).toEqual([]);
});

it('creates independent callbacks from one compilation', async () => {
  const createConstraints = await compileJsonSchemaConstraints({ type: 'boolean' }, paths);
  const first = createConstraints();
  const second = createConstraints();
  expect(first({ generatedTokens: Int32Array.of(id('true')) })?.allowedTokens).toContain(EOS);
  expect(second({ generatedTokens: new Int32Array() })?.allowedTokens).toContain(id('false'));
  expect(second({ generatedTokens: new Int32Array() })?.allowedTokens).not.toContain(EOS);
});

it('advances through appended tokens and replays after a changed boundary or restart', async () => {
  const mask = await compile({ type: 'string' });

  expect(mask('"', 'Ã')).toContain(id('©'));
  expect(mask('"', 'Ã', '©')).toContain(id('"'));
  expect(mask('"', 'Ã', '©', '"')).toContain(EOS);

  expect(mask('"', 'Ã', '©', '\\')).toContain(id('u00e9'));
  expect(mask('"', 'Ã', '©', '\\', 'u00e9', '"')).toContain(EOS);
  expect(mask()).not.toContain(EOS);
});

it.each([
  [{ type: 'string', pattern: '^x' }, 'INVALID_ARGUMENT'],
  [{ type: 'object', required: ['missing'] }, 'INVALID_ARGUMENT'],
  [{ type: 'array' }, 'INVALID_ARGUMENT'],
  [{ type: 'number', enum: ['wrong'] }, 'INVALID_ARGUMENT'],
])('rejects unsupported or invalid schemas (%j)', async (schema, code) => {
  await expect(compileJsonSchemaConstraints(schema, paths)).rejects.toMatchObject({ code });
});

it('rejects a tokenizer with unsupported decoding', async () => {
  writeTokenizer({ ...defaultTokenizer, decoder: { type: 'WordPiece' } });
  await expect(compileJsonSchemaConstraints({ type: 'null' }, paths)).rejects.toMatchObject({
    code: 'INVALID_ARGUMENT',
  });
});

it('rejects missing tokenizer files', async () => {
  await expect(
    compileJsonSchemaConstraints({ type: 'null' }, { ...paths, tokenizerPath: '/absent.json' })
  ).rejects.toMatchObject({ code: 'LOAD_FAILED' });
});
