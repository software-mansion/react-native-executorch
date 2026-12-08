import { RangeDim, constraint, f32, i64, method } from '../../src/core/schema';
import type { ConcreteDim } from '../../src/core/schema';
import { createVersorTranslator } from '../../src/extensions/nlp/tasks/versorTranslation';
import { fakeJsi } from '../support/fakeJsi';
import { tracked } from '../support/lifetime';
import type { FakeTensor } from '../support/fakeTensor';
import { exported } from '../support/fixtures';

const MODEL_PATH = '/models/versormt.pte';
const TOKENIZER_PATH = '/models/tokenizer.json';

const VOCAB = ['<unk>', '<s>', '</s>', 'hello', 'world', 'hallo', 'welt', 'hi'];
const [BOS, EOS, HELLO, WORLD, HALLO, WELT, HI] = [1, 2, 3, 4, 5, 6, 7];
const NUM_CROSS_KV = 6;

const config = {
  name: 'versor' as const,
  modelPath: MODEL_PATH,
  tokenizerPath: TOKENIZER_PATH,
  languages: ['de', 'en', 'pl'],
};

/** Builds the exported versorMT schema over a source-length domain. */
function versorSchema(source: ConcreteDim, withLanguages = true, vocabSize = VOCAB.length) {
  const kv = Array(NUM_CROSS_KV).fill(f32(2, source, 4));
  const kvIndices = [...Array(NUM_CROSS_KV).keys()];
  const dim = (paramSide: 'input' | 'output', tensorIdx: number) =>
    ({ paramSide, tensorIdx, dimIdx: 1 }) as const;
  const encodeInputs = [i64(1, source), i64(1, source), ...(withLanguages ? [i64(2)] : [])];
  return exported({
    ...method('encode', encodeInputs, kv, [
      constraint.equality(dim('input', 0), dim('input', 1)),
      ...kvIndices.map((i) => constraint.equality(dim('input', 0), dim('output', i))),
    ]),
    ...method(
      'decode',
      [i64(1, 1), i64(1), i64(1, source), ...kv],
      [f32(1, 1, vocabSize)],
      kvIndices.map((i) => constraint.equality(dim('input', 2), dim('input', 3 + i)))
    ),
  });
}

const EN_DE = { sourceLanguage: 'en', targetLanguage: 'de' };

const read = (t: FakeTensor) => Array.from({ length: t.numel }, (_, i) => t.getElement(i));

/** What each `encode` received, and the decoder inputs of each step. */
const encoded: { ids: number[]; mask: number[]; languages: number[] }[] = [];
const decoded: { token: number; position: number }[] = [];

/**
 * Registers a model whose decoder emits `target` (then `</s>`) for every
 * passage, one token per position; `runnerUp` gets the second-highest logit.
 */
function register(
  source: ConcreteDim,
  target: readonly number[] = [HALLO, WELT],
  runnerUp: number = HI,
  tokens: readonly string[] = VOCAB
) {
  encoded.length = 0;
  decoded.length = 0;
  fakeJsi.registerModel(MODEL_PATH, {
    schema: versorSchema(source, true, tokens.length),
    execute: (methodName, inputs, outputs) => {
      if (methodName === 'encode') {
        const [ids, mask, languages] = inputs as [FakeTensor, FakeTensor, FakeTensor];
        encoded.push({ ids: read(ids), mask: read(mask), languages: read(languages) });
        return;
      }
      const [token, position] = inputs as [FakeTensor, FakeTensor];
      const pos = position.getElement(0);
      decoded.push({ token: token.getElement(0), position: pos });
      const logits = outputs[0]!;
      for (let i = 0; i < logits.numel; i++) logits.setElement(i, 0);
      logits.setElement(runnerUp, 1);
      logits.setElement(target[pos] ?? EOS, 2);
    },
  });
  fakeJsi.registerTokenizer(TOKENIZER_PATH, { tokens, specialIds: [BOS, EOS] });
}

describe('createVersorTranslator', () => {
  it('encodes the bare source for the language pair and decodes from <s> until </s>', async () => {
    register(RangeDim(1, 8));
    const translator = tracked(await createVersorTranslator(config));

    expect(await translator.translate('hello world', EN_DE)).toBe('hallo welt');
    expect(encoded).toEqual([{ ids: [HELLO, WORLD], mask: [1, 1], languages: [1, 0] }]);
    expect(decoded).toEqual([
      { token: BOS, position: 0 },
      { token: HALLO, position: 1 },
      { token: WELT, position: 2 },
    ]);
  });

  it('changes the language pair per call without reloading', async () => {
    register(RangeDim(1, 8));
    const translator = tracked(await createVersorTranslator(config));

    await translator.translate('hello', EN_DE);
    await translator.translate('hello', { sourceLanguage: 'pl', targetLanguage: 'en' });
    expect(encoded.map((e) => e.languages)).toEqual([
      [1, 0],
      [2, 1],
    ]);
  });

  it('rejects an unsupported language and a pair of the same language', async () => {
    register(RangeDim(1, 8));
    const translator = tracked(await createVersorTranslator(config));

    await expect(
      translator.translate('hello', { sourceLanguage: 'en', targetLanguage: 'fr' })
    ).rejects.toThrow(/unsupported language 'fr'/);
    await expect(
      translator.translate('hello', { sourceLanguage: 'en', targetLanguage: 'en' })
    ).rejects.toThrow(/must differ/);
    expect(encoded).toHaveLength(0);
  });

  it('pads and masks the source when the export fixes its length', async () => {
    register(RangeDim(4, 4));
    const translator = tracked(await createVersorTranslator(config));

    expect(await translator.translate('hello world', EN_DE)).toBe('hallo welt');
    expect(encoded[0]).toMatchObject({ ids: [HELLO, WORLD, 0, 0], mask: [1, 1, 0, 0] });
  });

  it('truncates a passage to the maximum source length', async () => {
    register(RangeDim(1, 3));
    const translator = tracked(await createVersorTranslator(config));

    await translator.translate('hello world hello world', EN_DE);
    expect(encoded[0]!.ids).toEqual([HELLO, WORLD, HELLO]);
  });

  it('translates the sentences of a line together and keeps line breaks', async () => {
    register(RangeDim(1, 8));
    const translator = tracked(await createVersorTranslator(config));

    const text = await translator.translate('hello. world!\n\nhello', EN_DE);
    expect(text).toBe('hallo welt\n\nhallo welt');
    // One encode per line; the fake tokenizer maps 'hello.' and 'world!' to <unk>.
    expect(encoded.map((e) => e.ids)).toEqual([[0, 0], [HELLO]]);
  });

  it('starts a new passage when a line exceeds 256 source tokens', async () => {
    register(RangeDim(1, 512));
    const translator = tracked(await createVersorTranslator(config));
    const sentence = `${Array(100).fill('hello').join(' ')}.`;

    await translator.translate([sentence, sentence, sentence].join(' '), EN_DE);
    expect(encoded.map((e) => e.ids.length)).toEqual([200, 100]);
  });

  it('never repeats a 3-gram, taking the best allowed token instead', async () => {
    // Without the ban the decoder would write "hallo welt hallo welt hallo".
    register(RangeDim(1, 8), [HALLO, WELT, HALLO, WELT, HALLO]);
    const translator = tracked(await createVersorTranslator(config));

    expect(await translator.translate('hello', EN_DE)).toBe('hallo welt hallo welt hi');
  });

  it('streams pieces that add up to the translation', async () => {
    register(RangeDim(1, 8));
    const translator = tracked(await createVersorTranslator(config));
    const pieces: string[] = [];

    const text = await translator.translate('hello world', EN_DE, (piece) => pieces.push(piece));
    // Pieces are delivered on the RN thread, which the mock defers to a macrotask.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(pieces.join('')).toBe(text);
    expect(pieces.length).toBeGreaterThan(1);
  });

  it('stops when the decoder fills its cache without emitting </s>', async () => {
    // A distinct token per position, so no 3-gram ban interferes.
    const tokens = [...VOCAB, ...Array.from({ length: 600 }, (_, i) => `t${i}`)];
    const target = Array.from({ length: 600 }, (_, i) => VOCAB.length + i);
    register(RangeDim(1, 8), target, HI, tokens);
    const translator = tracked(await createVersorTranslator(config));

    await translator.translate('hello', EN_DE);
    expect(decoded).toHaveLength(512);
  });

  it("packs passages up to a static export's source length", async () => {
    register(RangeDim(128, 128));
    const translator = tracked(await createVersorTranslator(config));
    const sentence = `${Array(100).fill('hello').join(' ')}.`;

    await translator.translate([sentence, sentence].join(' '), EN_DE);
    expect(encoded.map((e) => e.mask.filter(Boolean).length)).toEqual([100, 100]);
  });

  it('rejects a model without the languages input', async () => {
    fakeJsi.registerModel(MODEL_PATH, { schema: versorSchema(RangeDim(1, 8), false) });
    fakeJsi.registerTokenizer(TOKENIZER_PATH, { tokens: VOCAB });

    await expect(createVersorTranslator(config)).rejects.toThrow(
      /doesn't match any of the provided variants/
    );
  });

  it('releases everything on dispose', async () => {
    register(RangeDim(1, 8));
    const translator = tracked(await createVersorTranslator(config));
    await translator.translate('hello world. hello', EN_DE);
    translator.dispose();

    expect(fakeJsi.liveTensors()).toBe(0);
    expect(fakeJsi.liveModels()).toEqual([]);
    expect(fakeJsi.liveTokenizers()).toEqual([]);
  });
});
