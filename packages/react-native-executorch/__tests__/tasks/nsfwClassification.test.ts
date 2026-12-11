import { NSFW_LABELS } from '../../src/constants';
import { f32, method } from '../../src/core/schema';
import {
  createNsfwClassifier,
  type NsfwClassifierModel,
} from '../../src/extensions/cv/tasks/nsfwClassification';
import { fakeJsi } from '../support/fakeJsi';
import { tracked } from '../support/lifetime';
import { STRETCH_PREPROCESSING, exported, imageBuffer, writesOutputs } from '../support/fixtures';

const MODEL_PATH = '/models/nsfw-classifier.pte';

/** Logits for NSFW_LABELS order: drawings > hentai > porn > neutral = sexy. */
const BORDERLINE_LOGITS = [2, 1.5, 0, 1, 0];

const registerBatched = (labels: readonly string[], logits: readonly number[]) => {
  fakeJsi.registerModel(MODEL_PATH, {
    schema: exported(method('forward', [f32(1, 3, 4, 4)], [f32(1, labels.length)])),
    execute: writesOutputs([...logits]),
  });
};

const config = (labels: NsfwClassifierModel['modelOpts']['labels'] = NSFW_LABELS) => ({
  modelPath: MODEL_PATH,
  modelOpts: { ...STRETCH_PREPROCESSING, labels },
});

describe('createNsfwClassifier — model acceptance', () => {
  it('accepts a batched five-class NSFW model', async () => {
    registerBatched(NSFW_LABELS, BORDERLINE_LOGITS);
    const classifier = tracked(await createNsfwClassifier(config()));
    expect(classifier.classifyNsfw).toBeInstanceOf(Function);
  });

  it('accepts an unbatched binary normal/nsfw model', async () => {
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported(method('forward', [f32(3, 4, 4)], [f32(2)])),
      execute: writesOutputs([0, 2]),
    });
    const classifier = tracked(await createNsfwClassifier(config(['normal', 'nsfw'])));
    const result = await classifier.classifyNsfw(imageBuffer(4, 4));
    expect(result.label).toBe('nsfw');
    expect(result.isNsfw).toBe(true);
    // e^2 / (1 + e^2)
    expect(result.nsfwConfidence).toBeCloseTo(0.8808, 3);
  });

  it('accepts an alias vocabulary in the exporting model’s own order', async () => {
    const labels = ['safe', 'porn', 'drawing', 'sexy', 'hentai'] as const;
    registerBatched(labels, [0, 3, 0, 0, 0]);
    const classifier = tracked(await createNsfwClassifier(config(labels)));
    const result = await classifier.classifyNsfw(imageBuffer(4, 4));
    expect(result.label).toBe('porn');
    expect(result.isNsfw).toBe(true);
  });

  it('rejects a labels array that does not match the output dimension', async () => {
    registerBatched(NSFW_LABELS, BORDERLINE_LOGITS);
    await expect(createNsfwClassifier(config(NSFW_LABELS.slice(0, 4)))).rejects.toThrow(
      /labels length \(4\) must match model output dimension \(5\)/
    );
  });

  it.each([
    ['an ImageNet-style vocabulary', ['cat', 'dog']],
    ['a duplicated label', ['neutral', 'neutral', 'porn']],
    ['a vocabulary with no NSFW class', ['drawings', 'neutral']],
    ['a vocabulary with no safe class', ['porn', 'sexy']],
  ])('rejects %s with INVALID_ARGUMENT', async (_name, labels) => {
    registerBatched(
      labels,
      labels.map(() => 0)
    );
    await expect(createNsfwClassifier(config(labels as never))).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    // Validation runs before the model loads, so nothing is left allocated.
    expect(fakeJsi.liveModels()).toEqual([]);
  });

  it('surfaces a load failure', async () => {
    await expect(
      createNsfwClassifier({ ...config(), modelPath: '/models/absent.pte' })
    ).rejects.toThrow(/absent.pte/);
  });
});

describe('createNsfwClassifier — classifyNsfw', () => {
  beforeEach(() => registerBatched(NSFW_LABELS, BORDERLINE_LOGITS));

  it('aggregates the NSFW classes even when a safe class wins the plurality', async () => {
    const classifier = tracked(await createNsfwClassifier(config()));
    const result = await classifier.classifyNsfw(imageBuffer(8, 8));

    // drawings wins outright (0.445), yet hentai + porn + sexy carry 0.494.
    expect(result.label).toBe('drawings');
    expect(result.confidence).toBeCloseTo(0.4454, 3);
    expect(result.nsfwConfidence).toBeCloseTo(0.4943, 3);
    expect(result.isNsfw).toBe(false);
    expect(result.classifications.map((r) => r.label)).toEqual([
      'drawings',
      'hentai',
      'porn',
      'neutral',
      'sexy',
    ]);
  });

  it('flags the same image once the caller lowers the threshold', async () => {
    const classifier = tracked(await createNsfwClassifier(config()));
    const result = await classifier.classifyNsfw(imageBuffer(8, 8), { threshold: 0.4 });
    expect(result.isNsfw).toBe(true);
  });

  it.each([
    ['a clearly explicit image', [0, 0, 0, 3, 0], true],
    ['a clearly safe image', [0, 0, 3, 0, 0], false],
  ])('flags %s at the default threshold', async (_name, logits, isNsfw) => {
    registerBatched(NSFW_LABELS, logits);
    const classifier = tracked(await createNsfwClassifier(config()));
    expect((await classifier.classifyNsfw(imageBuffer(8, 8))).isNsfw).toBe(isNsfw);
  });

  it.each([0, 1])('accepts the boundary threshold %i', async (threshold) => {
    const classifier = tracked(await createNsfwClassifier(config()));
    await expect(classifier.classifyNsfw(imageBuffer(8, 8), { threshold })).resolves.toBeDefined();
  });

  it.each([-0.1, 1.1])('rejects the out-of-range threshold %s', async (threshold) => {
    const classifier = tracked(await createNsfwClassifier(config()));
    await expect(classifier.classifyNsfw(imageBuffer(8, 8), { threshold })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    expect(() => classifier.classifyNsfwWorklet(imageBuffer(8, 8), { threshold })).toThrow(
      /threshold option must be between 0 and 1/
    );
  });

  it('produces the same result synchronously and asynchronously', async () => {
    const classifier = tracked(await createNsfwClassifier(config()));
    const input = imageBuffer(8, 8);
    expect(classifier.classifyNsfwWorklet(input)).toEqual(await classifier.classifyNsfw(input));
  });
});

describe('createNsfwClassifier — lifetime', () => {
  beforeEach(() => registerBatched(NSFW_LABELS, BORDERLINE_LOGITS));

  it('releases every native resource on dispose', async () => {
    const classifier = tracked(await createNsfwClassifier(config()));
    expect(fakeJsi.liveTensors()).toBeGreaterThan(0);

    classifier.dispose();

    expect(fakeJsi.liveTensors()).toBe(0);
    expect(fakeJsi.liveModels()).toEqual([]);
  });

  it('frees the scratch tensors allocated per call', async () => {
    const classifier = tracked(await createNsfwClassifier(config()));
    const afterConstruction = fakeJsi.liveTensors();

    await classifier.classifyNsfw(imageBuffer(32, 24));

    expect(fakeJsi.liveTensors()).toBe(afterConstruction);
  });
});
