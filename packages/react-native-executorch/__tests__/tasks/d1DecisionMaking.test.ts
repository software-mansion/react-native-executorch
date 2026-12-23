import { constraint, f32, i64, method, RangeDim, ui8 } from '../../src/core/schema';
import { createD1DecisionMaker } from '../../src/extensions/nlp/tasks/d1DecisionMaking';

import { fakeJsi } from '../support/fakeJsi';
import type { FakeTensor } from '../support/fakeTensor';
import { exported, imageBuffer } from '../support/fixtures';
import { tracked } from '../support/lifetime';

const config = { modelPath: '/d1.pte', tokenizerPath: '/tokenizer.json' };

const tokens = [
  '<pad>',
  '<|startoftext|>',
  '<|reserved_7|>',
  '<|reserved_8|>',
  '<|reserved_9|>',
  '<|reserved_10|>',
  '<|reserved_11|>',
  '<|mask|>',
  'state',
  'question',
  'A',
  'B:',
  'volume',
  '<¦mask¦>',
  'option_000:',
  'option_001:',
  '<image>',
  '<think>',
  '</think>',
  '‹image›',
  '‹think›',
  '‹/think›',
];

const question = { state: 'state', instructions: 'question' };

function read(tensor: FakeTensor) {
  return Array.from({ length: tensor.numel }, (_, i) => tensor.getElement(i));
}

function decisionSchema(capacity: number, step = 1) {
  const length = RangeDim(2, 887, step);

  return exported({
    ...method('encode_vision', [f32(1, 3, 256, 256)], [f32(1, 375, 1024)]),
    ...method('encode_audio', [f32(1, RangeDim(7, 375), 1280), i64(1)], [f32(1, 375, 1024)]),
    ...method(
      'forward',
      [
        i64(1, length),
        ui8(1, length),
        i64(1, capacity),
        ui8(1, capacity),
        i64(1),
        f32(1, 375, 1024),
        i64(1),
      ],
      [f32(1, capacity)],
      [
        constraint.equality(
          { paramSide: 'input', tensorIdx: 0, dimIdx: 1 },
          { paramSide: 'input', tensorIdx: 1, dimIdx: 1 }
        ),
      ]
    ),
  });
}

function register(logits: number[], capacity = 4, audioInputs: number[][] = [], step = 1) {
  const calls: number[][][] = [];

  fakeJsi.registerTokenizer(config.tokenizerPath, { tokens });
  fakeJsi.registerModel(config.modelPath, {
    schema: decisionSchema(capacity, step),
    execute: (name, inputs, [output]) => {
      const tensors = inputs as FakeTensor[];

      if (name === 'encode_audio') {
        audioInputs.push([tensors[0]!.numel, tensors[1]!.getElement(0)]);
      }

      if (name === 'encode_vision' || name === 'encode_audio') {
        output!.setElement(0, tensors[0]!.getElement(0));
        output!.setElement(1, tensors[0]!.getElement(tensors[0]!.numel - 1));
        return;
      }

      const media = tensors[5]!;
      calls.push([
        ...tensors.slice(0, 5).map(read),
        [media.getElement(0), media.getElement(1)],
        read(tensors[6]!),
      ]);
      logits.forEach((value, i) => output!.setElement(i, value));
    },
  });

  return calls;
}

describe('createD1DecisionMaker', () => {
  it('scores the marked choices in insertion order and ignores inactive logits', async () => {
    const calls = register([1000, 1002, 9000, 9000]);
    const task = tracked(await createD1DecisionMaker(config));

    const result = await task.decide({
      ...question,
      type: 'choice',
      choices: { A: '', B: 'volume' },
    });

    expect(calls).toEqual([
      [
        [1, 2, 8, 3, 9, 4, 7, 10, 5, 4, 7, 11, 12, 5, 6],
        Array(15).fill(1),
        [6, 10, 0, 0],
        [1, 1, 0, 0],
        [0],
        [0, 0],
        [0],
      ],
    ]);

    const expected = 1 / (1 + Math.exp(-2 / 1.7465145587921143));

    expect(result.label).toBe('B');
    expect(result.confidence).toBeCloseTo(expected);
    expect(result.probabilities.A).toBeCloseTo(1 - expected);
    expect(result.probabilities.B).toBeCloseTo(expected);
  });

  // The head has 32 slots in every case. Only the active labels determine
  // which of the checkpoint's four choice temperatures to use.
  it.each([
    [2, 1.7465145587921143],
    [3, 1.3998981714248657],
    [5, 1.3998981714248657],
    [6, 1.1751071214675903],
    [10, 1.1751071214675903],
    [11, 1.372515082359314],
  ] as const)('calibrates %i active choices', async (count, temperature) => {
    register([1], 32);
    const task = tracked(await createD1DecisionMaker(config));

    const labels = Array.from({ length: count }, (_, i) => ['label' + i, '']);
    const choices = Object.fromEntries(labels);

    const result = await task.decide({ ...question, type: 'choice', choices });
    const expected = 1 / (1 + (count - 1) * Math.exp(-1 / temperature));

    expect(result.confidence).toBeCloseTo(expected, 6);
  });

  it('escapes special tokens and truncates the state before dropping a marker', async () => {
    const calls = register([0, 1]);
    const task = tracked(await createD1DecisionMaker(config));

    const result = task.decideWorklet({
      ...question,
      type: 'boolean',
      state: '<|mask|> ' + 'state '.repeat(1000),
    });

    const [ids, , positions, , type] = calls[0]!;

    expect(ids).toHaveLength(887);
    expect(ids![2]).toBe(13);
    expect(positions!.slice(0, 2).map((i) => ids![i])).toEqual([7, 7]);
    expect(type).toEqual([2]);

    expect(result.value).toBe(true);
    expect(result.probability).toBeCloseTo(1 / (1 + Math.exp(-1 / 1.6663223505020142)));
  });

  it('escapes image and reasoning tokens in user text', async () => {
    const calls = register([0, 1]);
    const task = tracked(await createD1DecisionMaker(config));

    await task.decide({
      type: 'boolean',
      state: '<image> <think> </think>',
      instructions: 'question',
    });

    const ids = calls[0]![0]!;
    expect(ids.slice(2, 5).map((id) => tokens[id])).toEqual(['‹image›', '‹think›', '‹/think›']);
  });

  it('truncates to the last valid length when the upper bound is off step', async () => {
    const calls = register([0, 1], 4, [], 8);
    const task = tracked(await createD1DecisionMaker(config));

    await task.decide({ ...question, type: 'boolean', state: 'state '.repeat(1000) });

    const ids = calls[0]![0]!;
    expect(ids).toHaveLength(882);
    expect(tokens[ids[881]!]).toBe('<|reserved_11|>');
  });

  it('keeps every option when long instructions compete with a full audio clip', async () => {
    const calls = register([0, 1], 32);
    const task = tracked(await createD1DecisionMaker(config));
    const choices = Object.fromEntries(
      Array.from({ length: 16 }, (_, i) => [String(i), 'volume '.repeat(30)])
    );

    await task.decide({
      type: 'choice',
      audio: new Float32Array(480000),
      instructions: 'question '.repeat(500),
      choices,
    });

    const [ids, , positions] = calls[0]!;
    expect(ids).toHaveLength(887);
    expect(ids!.filter((id) => tokens[id] === 'question')).toHaveLength(252);
    expect(positions!.slice(0, 16).map((i) => tokens[ids![i]!])).toEqual(
      Array(16).fill('<|mask|>')
    );
  });

  it('returns the expected level and clears unused markers on the next call', async () => {
    const calls = register([0, 0, 0, 0]);
    const task = tracked(await createD1DecisionMaker(config));

    const result = await task.decide({
      ...question,
      type: 'score',
      levels: ['low', 'medium', 'high', 'critical'],
    });

    expect(result.score).toBe(1.5);
    expect(result.probabilities).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(calls[0]![4]).toEqual([1]);

    await task.decide({ ...question, type: 'boolean' });

    expect(calls[1]![3]).toEqual([1, 1, 0, 0]);
    expect(calls[1]![2]!.slice(2)).toEqual([0, 0]);
  });

  it('reserves image embeddings before truncating text and resets the prefix on text calls', async () => {
    const calls = register([0, 1]);
    const task = tracked(await createD1DecisionMaker(config));

    const image = imageBuffer(1, 1, 'bgra');
    image.data.set([0, 0, 255, 255]);

    const result = task.decideWorklet({
      ...question,
      type: 'boolean',
      image,
      state: 'state '.repeat(1000),
    });

    const [ids, mask, positions, , , media, prefix] = calls[0]!;

    expect(ids).toHaveLength(887);
    expect(ids!.slice(64, 67)).toEqual([1, 2, 8]);
    expect(mask).toEqual(Array(887).fill(1));
    expect(positions!.slice(0, 2).map((i) => ids![i])).toEqual([7, 7]);
    expect(media).toEqual([1, -1]);
    expect(prefix).toEqual([64]);
    expect(result.probability).toBeCloseTo(1 / (1 + Math.exp(-1)));

    await task.decide({ ...question, type: 'boolean' });
    expect(calls[1]![6]).toEqual([0]);
  });

  it('pads audio and uses the spoken option format without text calibration', async () => {
    const calls = register([0, 2]);
    const task = tracked(await createD1DecisionMaker(config));

    const result = await task.decide({
      instructions: 'question',
      audio: Float32Array.of(0.5),
      type: 'choice',
      choices: { A: '', B: 'volume' },
    });

    const [ids, , positions, , , media, prefix] = calls[0]!;

    expect(media).toEqual([0.5, 0]);
    expect(prefix).toEqual([7]);
    expect(ids![7]).toBe(1);
    expect(positions!.slice(0, 2).map((i) => ids![i + 1])).toEqual([14, 15]);
    expect(result.label).toBe('B');
    expect(result.confidence).toBeCloseTo(1 / (1 + Math.exp(-2)));
  });

  it.each([
    [1, 7],
    [8000, 7],
    [32000, 25],
    [32001, 25],
    [32160, 26],
    [160000, 125],
    [480000, 375],
  ])('reserves the active audio prefix for %i samples', async (length, expected) => {
    const audioInputs: number[][] = [];
    const calls = register([1, 0], 4, audioInputs);
    const task = tracked(await createD1DecisionMaker(config));

    await task.decide({
      ...question,
      type: 'boolean',
      audio: new Float32Array(length),
    });

    const [ids, , positions, , , , prefix] = calls[0]!;

    const samples = Math.max(length, 8000);
    expect(audioInputs).toEqual([[Math.ceil(samples / 1280) * 1280, samples]]);
    expect(prefix).toEqual([expected]);
    expect(ids![expected]).toBe(1);
    expect(positions!.slice(0, 2).map((i) => ids![i])).toEqual([7, 7]);
  });

  it('rejects malformed or mixed media before execution', async () => {
    const calls = register([]);
    const task = tracked(await createD1DecisionMaker(config));
    const input = { ...question, type: 'boolean' } as const;

    for (const length of [0, 480001]) {
      await expect(
        task.decide({ ...input, audio: new Float32Array(length) })
      ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    }

    const image = imageBuffer(2, 2);

    await expect(task.decide({ ...input, image: { ...image, width: 0 } })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });

    // @ts-expect-error JavaScript callers can supply both modalities.
    await expect(task.decide({ ...input, image, audio: Float32Array.of(1) })).rejects.toMatchObject(
      { code: 'INVALID_ARGUMENT' }
    );

    expect(calls).toHaveLength(0);
  });

  it('rejects invalid counts before execution', async () => {
    const calls = register([]);
    const task = tracked(await createD1DecisionMaker(config));

    await expect(
      task.decide({ ...question, type: 'choice', choices: { A: '' } })
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });

    await expect(
      task.decide({ ...question, type: 'score', levels: Array(5).fill('x') })
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });

    expect(calls).toHaveLength(0);
  });

  it('releases per-call tensors if decoding fails', async () => {
    register([NaN, 0]);
    const task = tracked(await createD1DecisionMaker(config));

    await expect(task.decide({ ...question, type: 'boolean' })).rejects.toMatchObject({
      code: 'EXECUTION_FAILED',
    });
  });

  it('releases the model and tokenizer when a delimiter is missing', async () => {
    register([]);
    fakeJsi.registerTokenizer(config.tokenizerPath, { tokens: ['<pad>'] });

    await expect(createD1DecisionMaker(config)).rejects.toThrow();
  });

  it.each(['encode_vision', 'encode_audio'])('requires %s at construction', async (missing) => {
    const schema = Object.fromEntries(
      Object.entries(decisionSchema(4)).filter(([name]) => name !== missing)
    );

    fakeJsi.registerTokenizer(config.tokenizerPath, { tokens });
    fakeJsi.registerModel(config.modelPath, { schema });

    await expect(createD1DecisionMaker(config)).rejects.toMatchObject({ code: 'SCHEMA_MISMATCH' });
  });

  it('rejects an incompatible model at construction', async () => {
    fakeJsi.registerModel(config.modelPath, {
      schema: exported(method('forward', [i64(1, 32)], [f32(1, 4)])),
    });

    await expect(createD1DecisionMaker(config)).rejects.toMatchObject({ code: 'SCHEMA_MISMATCH' });
  });
});
