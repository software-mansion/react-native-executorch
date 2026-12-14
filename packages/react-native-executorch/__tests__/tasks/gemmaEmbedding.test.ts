import { constraint, f32, i32, i64, method, RangeDim } from '../../src/core/schema';
import { createGemmaEmbedder } from '../../src/extensions/nlp/tasks/gemmaEmbedding';

import type { FakeTensor } from '../support/fakeTensor';
import { fakeJsi } from '../support/fakeJsi';
import { exported, imageBuffer } from '../support/fixtures';
import { tracked } from '../support/lifetime';

const modelPath = '/models/gemma.pte';
const tokenizerPath = '/models/gemma-tokenizer.json';
const config = { modelPath, tokenizerPath };

const L = RangeDim(2, 1024);
const visionInputs = [f32(1, 630, 768), i64(1, 630, 2)];
const audioInputs = [f32(1, 1120, 128), i32(1, 1120)];
const schema = exported({
  ...method(
    'forward',
    [i64(1, L), i32(1, L), f32(1, L, 512)],
    [f32(1, 768)],
    [
      constraint.equality(
        { paramSide: 'input', tensorIdx: 0, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 1, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 2, dimIdx: 1 }
      ),
    ]
  ),
  ...method('preprocess_vision', [f32(1, 483840), i32(2)], visionInputs),
  ...method('preprocess_audio', [f32(1, 179360), i32(1)], audioInputs),
  ...method('encode_vision', visionInputs, [f32(1, 70, 512), i32(1, 70)]),
  ...method('encode_audio', audioInputs, [f32(1, 280, 512), i32(1, 280)]),
});

function register(encode: (text: string) => readonly number[]) {
  fakeJsi.registerTokenizer(tokenizerPath, { tokens: ['<pad>', '<eos>', '<bos>'], encode });
}

describe('createGemmaEmbedder', () => {
  it('adds BOS and EOS and runs text with zero media rows', async () => {
    register(() => [10, 11]);
    fakeJsi.registerModel(modelPath, {
      schema,
      execute: (name, args, outputs) => {
        expect(name).toBe('forward');
        const [ids, mask, media] = args as [FakeTensor, FakeTensor, FakeTensor];
        expect(Array.from({ length: 4 }, (_, i) => ids.getElement(i))).toEqual([2, 10, 11, 1]);
        expect(Array.from({ length: 4 }, (_, i) => mask.getElement(i))).toEqual([1, 1, 1, 1]);
        expect(Array.from({ length: media.numel }, (_, i) => media.getElement(i))).toEqual(
          Array(4 * 512).fill(0)
        );
        outputs[0]!.setElement(0, 0.75);
      },
    });
    const runner = tracked(await createGemmaEmbedder(config));
    const vector = await runner.embed('hello');
    expect(vector).toHaveLength(768);
    expect(vector[0]).toBe(0.75);
    runner.dispose();
    expect(fakeJsi.liveTensors()).toBe(0);
  });

  it('inserts valid vision and audio rows at the matching token positions', async () => {
    register((input) => {
      expect(input).toBe('see <|image><|image|><|image|><image|> and <|audio><|audio|><audio|>');
      return [10, 255999, 258880, 258880, 258882, 11, 256000, 258881, 258883];
    });
    const methods: string[] = [];
    fakeJsi.registerModel(modelPath, {
      schema,
      execute: (name, args, outputs) => {
        methods.push(name);
        const [features, valid] = outputs;
        if (name === 'preprocess_vision') {
          const [rgb, size] = args as [FakeTensor, FakeTensor];
          expect(rgb.shape).toEqual([1, 483840]);
          expect([size.getElement(0), size.getElement(1)]).toEqual([384, 384]);
          valid!.setElement(2, 1);
          valid!.setElement(2 * 629, -1);
        } else if (name === 'encode_vision') {
          const [, positions] = args as [FakeTensor, FakeTensor];
          expect(positions.getElement(2)).toBe(1);
          expect(positions.getElement(2 * 629)).toBe(-1);
          features!.setElement(0, 0.125);
          features!.setElement(512, 0.25);
          features!.setElement(3 * 512, 0.375);
          valid!.setElement(1, 1);
          valid!.setElement(3, 1);
        } else if (name === 'preprocess_audio') {
          const [pcm, count] = args as [FakeTensor, FakeTensor];
          expect(pcm.shape).toEqual([1, 179360]);
          expect(count.getElement(0)).toBe(320);
          expect(pcm.getElement(0)).toBe(0.5);
          features!.setElement(0, Math.log(0.001));
          valid!.setElement(0, 1);
        } else if (name === 'encode_audio') {
          const [mel, mask] = args as [FakeTensor, FakeTensor];
          expect(mel.getElement(0)).toBeCloseTo(Math.log(0.001), 6);
          expect(mask.getElement(0)).toBe(1);
          expect(mask.getElement(1)).toBe(0);
          features!.setElement(0, 0.5);
          valid!.setElement(0, 1);
        } else {
          const media = args[2] as FakeTensor;
          expect(media.getElement(2 * 512)).toBe(0);
          expect(media.getElement(3 * 512)).toBe(0.25);
          expect(media.getElement(4 * 512)).toBe(0.375);
          expect(media.getElement(7 * 512)).toBe(0);
          expect(media.getElement(8 * 512)).toBe(0.5);
        }
      },
    });
    const runner = tracked(await createGemmaEmbedder(config));
    await runner.embed([
      { kind: 'text', text: 'see ' },
      { kind: 'image', image: imageBuffer(48, 48) },
      { kind: 'text', text: ' and ' },
      { kind: 'audio', samples: new Float32Array(320).fill(0.5) },
    ]);
    expect(methods).toEqual([
      'preprocess_vision',
      'encode_vision',
      'preprocess_audio',
      'encode_audio',
      'forward',
    ]);
  });

  it.each([
    [1, 100, [3360, 48]],
    [100, 1, [48, 3360]],
  ])('fits a %i × %i image to the vision patch budget', async (width, height, expectedSize) => {
    register(() => [258880]);
    const execute = jest.fn(
      (name: string, args: readonly unknown[], outputs: readonly FakeTensor[]) => {
        if (name === 'preprocess_vision') {
          const size = args[1] as FakeTensor;
          expect([size.getElement(0), size.getElement(1)]).toEqual(expectedSize);
        } else if (name === 'encode_vision') {
          outputs[1]!.setElement(0, 1);
        }
      }
    );
    fakeJsi.registerModel(modelPath, { schema, execute });
    const runner = tracked(await createGemmaEmbedder(config));

    await runner.embed([{ kind: 'image', image: imageBuffer(width, height) }]);

    expect(execute.mock.calls.map(([name]) => name)).toEqual([
      'preprocess_vision',
      'encode_vision',
      'forward',
    ]);
  });

  it.each([161, 179360])('accepts audio with %i samples', async (length) => {
    register(() => [258881]);
    const execute = jest.fn(
      (name: string, args: readonly unknown[], outputs: readonly FakeTensor[]) => {
        if (name === 'preprocess_audio') {
          const count = args[1] as FakeTensor;
          expect(count.getElement(0)).toBe(length);
        } else if (name === 'encode_audio') {
          outputs[1]!.setElement(0, 1);
        }
      }
    );
    fakeJsi.registerModel(modelPath, { schema, execute });
    const runner = tracked(await createGemmaEmbedder(config));

    await runner.embed([{ kind: 'audio', samples: new Float32Array(length) }]);

    expect(execute.mock.calls.map(([name]) => name)).toEqual([
      'preprocess_audio',
      'encode_audio',
      'forward',
    ]);
  });

  it.each([160, 179361])('rejects audio with %i samples', async (length) => {
    register(() => [258881]);
    const execute = jest.fn();
    fakeJsi.registerModel(modelPath, { schema, execute });
    const runner = tracked(await createGemmaEmbedder(config));

    await expect(
      runner.embed([{ kind: 'audio', samples: new Float32Array(length) }])
    ).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: expect.stringContaining('161 to 179360 samples'),
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it('rejects a video placeholder in a text prompt', async () => {
    register(() => [258884]);
    fakeJsi.registerModel(modelPath, { schema });

    const runner = tracked(await createGemmaEmbedder(config));

    await expect(runner.embed('<|video|>')).rejects.toThrow(/do not support video/);
  });

  it('rejects an empty string or part list with INVALID_ARGUMENT', async () => {
    register((input) => {
      expect(input).toBe('');
      return [];
    });
    const execute = jest.fn();
    fakeJsi.registerModel(modelPath, { schema, execute });
    const runner = tracked(await createGemmaEmbedder(config));

    const error = {
      code: 'INVALID_ARGUMENT',
      message: 'Gemma prompt tokenized to zero tokens.',
    };
    await expect(runner.embed('')).rejects.toMatchObject(error);
    await expect(runner.embed([])).rejects.toMatchObject(error);
    await expect(runner.embed([{ kind: 'text', text: '' }])).rejects.toMatchObject(error);
    expect(execute).not.toHaveBeenCalled();
  });

  it('rejects a prompt that exceeds the exported sequence range', async () => {
    register(() => Array(1023).fill(10));
    fakeJsi.registerModel(modelPath, { schema });
    const runner = tracked(await createGemmaEmbedder(config));
    await expect(runner.embed('too long')).rejects.toThrow(/exceeds 1024 tokens/);
  });

  it('releases the model if the tokenizer fails to load', async () => {
    fakeJsi.registerModel(modelPath, { schema });
    await expect(createGemmaEmbedder(config)).rejects.toThrow();
    expect(fakeJsi.liveModels()).toEqual([]);
  });
});
