import {
  createGemmaEmbedder,
  gemmaEmbeddingSpec,
} from '../../src/extensions/nlp/tasks/gemmaEmbedding';
import { fakeJsi } from '../support/fakeJsi';
import type { FakeTensor } from '../support/fakeTensor';
import { exported, imageBuffer } from '../support/fixtures';
import { tracked } from '../support/lifetime';

const modelPath = '/models/gemma.pte';
const tokenizerPath = '/models/gemma-tokenizer.json';
const config = { modelPath, tokenizerPath };

function register(encode: (text: string) => readonly number[]) {
  fakeJsi.registerTokenizer(tokenizerPath, { tokens: ['<pad>', '<eos>', '<bos>'], encode });
}

describe('createGemmaEmbedder', () => {
  it('adds BOS and EOS and runs text with zero media rows', async () => {
    register(() => [10, 11]);
    fakeJsi.registerModel(modelPath, {
      schema: exported(gemmaEmbeddingSpec),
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
      expect(input).toBe('see <|image><|image|><image|> and <|audio><|audio|><audio|>');
      return [10, 255999, 258880, 258882, 11, 256000, 258881, 258883];
    });
    const methods: string[] = [];
    fakeJsi.registerModel(modelPath, {
      schema: exported(gemmaEmbeddingSpec),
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
          valid!.setElement(1, 1);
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
          expect(media.getElement(6 * 512)).toBe(0);
          expect(media.getElement(7 * 512)).toBe(0.5);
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

  it('encodes sampled video frames with the vision method and video placeholders', async () => {
    register((input) => {
      expect(input).toBe('<|image><|video|><image|><|image><|video|><image|>');
      return [255999, 258884, 258882, 255999, 258884, 258882];
    });
    let frame = 0;
    fakeJsi.registerModel(modelPath, {
      schema: exported(gemmaEmbeddingSpec),
      execute: (name, args, outputs) => {
        if (name === 'preprocess_vision') return;
        if (name === 'encode_vision') {
          frame++;
          outputs[0]!.setElement(0, frame);
          outputs[1]!.setElement(0, 1);
          return;
        }
        expect(name).toBe('forward');
        const media = args[2] as FakeTensor;
        expect(media.getElement(2 * 512)).toBe(1);
        expect(media.getElement(5 * 512)).toBe(2);
      },
    });
    const runner = tracked(await createGemmaEmbedder(config));
    await runner.embed([{ kind: 'video', frames: [imageBuffer(48, 48), imageBuffer(48, 48)] }]);
    expect(frame).toBe(2);
  });

  it('rejects a prompt that exceeds the exported sequence range', async () => {
    register(() => Array(1023).fill(10));
    fakeJsi.registerModel(modelPath, { schema: exported(gemmaEmbeddingSpec) });
    const runner = tracked(await createGemmaEmbedder(config));
    await expect(runner.embed('too long')).rejects.toThrow(/exceeds 1024 tokens/);
  });

  it('releases the model if the tokenizer fails to load', async () => {
    fakeJsi.registerModel(modelPath, { schema: exported(gemmaEmbeddingSpec) });
    await expect(createGemmaEmbedder(config)).rejects.toThrow();
    expect(fakeJsi.liveModels()).toEqual([]);
  });
});
