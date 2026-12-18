import { constraint, f32, i64, method, RangeDim, ui8 } from '../../src/core/schema';
import { createD1DecisionMaker } from '../../src/extensions/nlp/tasks/d1DecisionMaking';

import { fakeJsi } from '../support/fakeJsi';
import type { FakeTensor } from '../support/fakeTensor';
import { exported } from '../support/fixtures';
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
];

const question = { state: 'state', instructions: 'question' };

function read(tensor: FakeTensor) {
  return Array.from({ length: tensor.numel }, (_, i) => tensor.getElement(i));
}

function register(logits: number[], capacity = 4) {
  const calls: number[][][] = [];
  const length = RangeDim(2, 64);

  fakeJsi.registerTokenizer(config.tokenizerPath, { tokens });
  fakeJsi.registerModel(config.modelPath, {
    schema: exported(
      method(
        'forward',
        [i64(1, length), ui8(1, length), i64(1, capacity), ui8(1, capacity), i64(1)],
        [f32(1, capacity)],
        [
          constraint.equality(
            { paramSide: 'input', tensorIdx: 0, dimIdx: 1 },
            { paramSide: 'input', tensorIdx: 1, dimIdx: 1 }
          ),
        ]
      )
    ),
    execute: (_, inputs, [output]) => {
      calls.push((inputs as FakeTensor[]).map(read));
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
      state: '<|mask|> ' + 'state '.repeat(100),
    });

    const [ids, , positions, , type] = calls[0]!;

    expect(ids).toHaveLength(64);
    expect(ids![2]).toBe(13);
    expect(positions!.slice(0, 2).map((i) => ids![i])).toEqual([7, 7]);
    expect(type).toEqual([2]);

    expect(result.value).toBe(true);
    expect(result.probability).toBeCloseTo(1 / (1 + Math.exp(-1 / 1.6663223505020142)));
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

  it('rejects an incompatible model at construction', async () => {
    fakeJsi.registerModel(config.modelPath, {
      schema: exported(method('forward', [i64(1, 32)], [f32(1, 4)])),
    });

    await expect(createD1DecisionMaker(config)).rejects.toMatchObject({ code: 'SCHEMA_MISMATCH' });
  });
});
