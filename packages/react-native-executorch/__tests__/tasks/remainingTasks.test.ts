/**
 * Schema acceptance and disposal for the pipelines that are not exercised
 * end to end elsewhere.
 *
 * Keypoint detection, instance segmentation, VAD, Whisper and SDXS each carry
 * a long stateful `worklet` — a decode loop, a rolling audio window, a
 * diffusion step — whose behavior depends on real model weights rather than on
 * the TypeScript around them. Faking a whole Whisper decode would mostly test
 * the fixture.
 *
 * What is worth pinning down here is the part that is pure contract: the exact
 * signature each pipeline accepts, that a mismatch is rejected rather than
 * crashing later inside `execute`, and that `dispose()` releases every native
 * handle the pipeline took — including the nested ones (Whisper owns a
 * tokenizer and a whole VAD pipeline).
 */
import { RangeDim, f32, i64, method } from '../../src/core/schema';
import { createInstanceSegmenter } from '../../src/extensions/cv/tasks/instanceSegmentation';
import { createKeypointDetector } from '../../src/extensions/cv/tasks/keypointDetection';
import { createSdxsTextToImage } from '../../src/extensions/cv/tasks/sdxsTextToImage';
import { createFsmnVoiceActivityDetector } from '../../src/extensions/speech/tasks/fsmnVoiceActivityDetection';
import { createWhisperSpeechToText } from '../../src/extensions/speech/tasks/whisperSpeechToText';
import { models } from '../../src/models';
import { fakeJsi } from '../support/fakeJsi';
import type { FakeTensor } from '../support/fakeTensor';
import { tracked } from '../support/lifetime';
import { STRETCH_PREPROCESSING, exported, imageBuffer, writesOutputs } from '../support/fixtures';

const MODEL_PATH = '/models/task.pte';
const TOKENIZER_PATH = '/models/tokenizer.json';
const VAD_PATH = '/models/vad.pte';

// ============================================================================
// Keypoint detection
// ============================================================================

describe('createKeypointDetector', () => {
  const LANDMARKS = ['nose', 'left_eye', 'right_eye'] as const;
  const config = {
    modelPath: MODEL_PATH,
    modelOpts: {
      ...STRETCH_PREPROCESSING,
      resizeMode: 'stretch',
      boxFormat: 'xyxy',
      landmarks: LANDMARKS,
      defaultIouThreshold: 0.5,
      defaultConfidenceThreshold: 0.5,
    },
  } as const;

  it('maps short-range BlazeFace landmarks back through letterboxing at the default threshold', async () => {
    const { modelOpts } = models.keypointDetection.BLAZEFACE_SHORT.XNNPACK_FP32;
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported(method('forward', [f32(1, 3, 128, 128)], [f32(1, 4), f32(1), f32(1, 6, 3)])),
      execute: writesOutputs([32, 48, 96, 80], [0.6], Array(6).fill([64, 64, 1]).flat()),
    });
    const detector = tracked(await createKeypointDetector({ modelPath: MODEL_PATH, modelOpts }));
    const image = imageBuffer(256, 128);
    const [face] = await detector.detectKeypoints(image);
    expect(face?.landmarks.noseTip).toMatchObject({ x: 128, y: 64 });
    expect(await detector.detectKeypoints(image, { confidenceThreshold: 0.75 })).toEqual([]);
  });

  it('accepts a model whose keypoint output matches the landmark count', async () => {
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported(
        method('forward', [f32(1, 3, 8, 8)], [f32(2, 4), f32(2), f32(2, LANDMARKS.length, 3)])
      ),
    });

    const detector = await createKeypointDetector(config);
    expect(detector.detectKeypoints).toBeInstanceOf(Function);

    detector.dispose();
    expect(fakeJsi.liveTensors()).toBe(0);
    expect(fakeJsi.liveModels()).toEqual([]);
  });

  it('rejects a model whose keypoint output has a different landmark count', async () => {
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported(method('forward', [f32(1, 3, 8, 8)], [f32(2, 4), f32(2), f32(2, 17, 3)])),
    });

    await expect(createKeypointDetector(config)).rejects.toThrow(/Constant dimension mismatch/);
  });

  /**
   * Face-mesh style models regress a depth per landmark and so publish a
   * fourth keypoint channel. The first three keep their meaning, so the only
   * things worth pinning are that the wider output is accepted, that the
   * stride moves with it, and that `depth` scales the way `x` does.
   */
  describe('a fourth keypoint channel', () => {
    const withDepth = (keypoints: readonly number[]) =>
      fakeJsi.registerModel(MODEL_PATH, {
        schema: exported(
          method('forward', [f32(1, 3, 8, 8)], [f32(1, 4), f32(1), f32(1, LANDMARKS.length, 4)])
        ),
        // Powers of two throughout: the weighted-NMS pass divides by the score
        // sum, so any other value comes back with float32 rounding on it.
        execute: writesOutputs([0, 0, 8, 8], [0.5], keypoints),
      });

    it('reads x, y and confidence from the same slots as a 3-channel model', async () => {
      // prettier-ignore
      withDepth([
        1, 2, 0.75, 10,
        3, 4, 0.5, 20,
        5, 6, 0.25, 30,
      ]);
      const detector = tracked(await createKeypointDetector(config));

      const [detection] = await detector.detectKeypoints(imageBuffer(8, 8));

      expect(detection!.landmarks.nose).toEqual({ x: 1, y: 2, confidence: 0.75, depth: 10 });
      expect(detection!.landmarks.right_eye).toEqual({ x: 5, y: 6, confidence: 0.25, depth: 30 });
    });

    it('scales depth by the same factor as x', async () => {
      // prettier-ignore
      withDepth([
        1, 2, 0.75, 10,
        3, 4, 0.5, 20,
        5, 6, 0.25, 30,
      ]);
      const detector = tracked(await createKeypointDetector(config));

      // A 16x8 image stretched into the model's 8x8 box doubles x, so depth doubles.
      const [detection] = await detector.detectKeypoints(imageBuffer(16, 8));

      expect(detection!.landmarks.nose).toEqual({ x: 2, y: 2, confidence: 0.75, depth: 20 });
    });

    it('leaves depth undefined on a 3-channel model', async () => {
      fakeJsi.registerModel(MODEL_PATH, {
        schema: exported(
          method('forward', [f32(1, 3, 8, 8)], [f32(1, 4), f32(1), f32(1, LANDMARKS.length, 3)])
        ),
        execute: writesOutputs([0, 0, 8, 8], [0.5], [1, 2, 0.75, 3, 4, 0.5, 5, 6, 0.25]),
      });
      const detector = tracked(await createKeypointDetector(config));

      const [detection] = await detector.detectKeypoints(imageBuffer(8, 8));

      expect(detection!.landmarks.nose).toEqual({ x: 1, y: 2, confidence: 0.75 });
    });

    it('rejects a fifth channel', async () => {
      fakeJsi.registerModel(MODEL_PATH, {
        schema: exported(
          method('forward', [f32(1, 3, 8, 8)], [f32(1, 4), f32(1), f32(1, LANDMARKS.length, 5)])
        ),
      });

      await expect(createKeypointDetector(config)).rejects.toThrow(
        /doesn't match any of the provided/
      );
    });
  });

  it('has no unbatched variant', async () => {
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported(
        method('forward', [f32(3, 8, 8)], [f32(2, 4), f32(2), f32(2, LANDMARKS.length, 3)])
      ),
    });

    await expect(createKeypointDetector(config)).rejects.toThrow(/Rank mismatch/);
  });

  /**
   * Weighted NMS merges a group of overlapping boxes into one detection. The
   * box and the landmarks are score-weighted, so a near-zero member barely
   * moves them; the reported confidence has to behave the same way, otherwise
   * it silently rescales with the caller's confidence threshold — a lower
   * threshold lets more weak boxes into the group and drags the mean down.
   */
  describe('merged detection confidence', () => {
    const SIZE = 16;
    // Two boxes with IoU 49/79 = 0.62, so they always merge into one group.
    const BOXES = [0, 0, 8, 8, 1, 1, 9, 9];
    const SCORES = [0.9, 0.01];
    const KEYPOINTS = [1, 1, 0.9, 2, 2, 0.8, 3, 3, 0.7, 1, 1, 0.01, 2, 2, 0.01, 3, 3, 0.01];

    const detectorConfig = {
      modelPath: MODEL_PATH,
      modelOpts: { ...config.modelOpts, defaultIouThreshold: 0.5 },
    } as const;

    beforeEach(() => {
      fakeJsi.registerModel(MODEL_PATH, {
        schema: exported(
          method(
            'forward',
            [f32(1, 3, SIZE, SIZE)],
            [f32(2, 4), f32(2), f32(2, LANDMARKS.length, 3)]
          )
        ),
        execute: writesOutputs(BOXES, SCORES, KEYPOINTS),
      });
    });

    it('reports the peak score of the group, not its mean', async () => {
      const detector = tracked(await createKeypointDetector(detectorConfig));

      const detections = await detector.detectKeypoints(imageBuffer(SIZE, SIZE), {
        confidenceThreshold: 0.001,
      });

      expect(detections).toHaveLength(1);
      expect(detections[0]!.confidence).toBeCloseTo(0.9, 5);
    });

    it('keeps the confidence stable when a lower threshold widens the group', async () => {
      const detector = tracked(await createKeypointDetector(detectorConfig));
      const image = imageBuffer(SIZE, SIZE);

      // At 0.5 only the peak box is a candidate; at 0.001 the near-zero box
      // joins its group. The detection is the same one either way.
      const strict = await detector.detectKeypoints(image, { confidenceThreshold: 0.5 });
      const loose = await detector.detectKeypoints(image, { confidenceThreshold: 0.001 });

      expect(strict).toHaveLength(1);
      expect(loose).toHaveLength(1);
      expect(loose[0]!.confidence).toBeCloseTo(strict[0]!.confidence, 5);
    });
  });
});

// ============================================================================
// Instance segmentation
// ============================================================================

describe('createInstanceSegmenter', () => {
  const config = {
    modelPath: MODEL_PATH,
    modelOpts: {
      ...STRETCH_PREPROCESSING,
      resizeMode: 'stretch',
      labels: ['person', 'car'],
      boxFormat: 'xyxy',
      defaultIouThreshold: 0.5,
      defaultMaskThreshold: 0.5,
      defaultConfidenceThreshold: 0.5,
    },
  } as const;

  const outputs = [f32(2, 4), f32(2), f32(2), f32(2, 6, 6)];

  it.each([
    ['batched', [f32(1, 3, 8, 8)]],
    ['unbatched', [f32(3, 8, 8)]],
  ])('accepts the %s variant and disposes cleanly', async (_variant, inputs) => {
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported(method('forward', inputs, outputs)),
    });

    const segmenter = await createInstanceSegmenter(config);
    expect(segmenter.segmentInstances).toBeInstanceOf(Function);

    segmenter.dispose();
    expect(fakeJsi.liveTensors()).toBe(0);
    expect(fakeJsi.liveModels()).toEqual([]);
  });

  it('allows the mask resolution to differ from the input resolution', async () => {
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported(
        method('forward', [f32(1, 3, 32, 32)], [f32(2, 4), f32(2), f32(2), f32(2, 6, 10)])
      ),
    });

    const segmenter = await createInstanceSegmenter(config);
    expect(segmenter.segmentInstances).toBeInstanceOf(Function);
    segmenter.dispose();
  });

  it('requires every output to agree on the instance count', async () => {
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported(
        method('forward', [f32(1, 3, 8, 8)], [f32(2, 4), f32(2), f32(2), f32(3, 6, 6)])
      ),
    });

    await expect(createInstanceSegmenter(config)).rejects.toThrow(/inconsistent bindings/);
  });
});

// ============================================================================
// Voice activity detection
// ============================================================================

// The exported spec is concrete: `frames` is a real range in both the input
// and the output, which is what the pipeline's `Dyn('frames')` binds to.
const FRAMES = RangeDim(1, 500);
const VAD_SCHEMA = exported(method('forward', [f32(FRAMES, 400)], [f32(1, FRAMES, 2)]));

const VAD_CONFIG = {
  modelPath: VAD_PATH,
  defaultOptions: {
    speechThreshold: 0.5,
    minSpeechDurationMs: 250,
    minSilenceDurationMs: 100,
    speechPadMs: 30,
    mergeGapMs: 100,
  },
} as const;

describe('createFsmnVoiceActivityDetector', () => {
  it('accepts a model with a dynamic frame count and disposes cleanly', async () => {
    fakeJsi.registerModel(VAD_PATH, { schema: VAD_SCHEMA });

    const vad = await createFsmnVoiceActivityDetector(VAD_CONFIG);
    expect(vad.detectVoice).toBeInstanceOf(Function);

    vad.dispose();
    expect(fakeJsi.liveTensors()).toBe(0);
    expect(fakeJsi.liveModels()).toEqual([]);
  });

  it('rejects a model whose frame count is static', async () => {
    fakeJsi.registerModel(VAD_PATH, {
      schema: exported(method('forward', [f32(100, 400)], [f32(1, 100, 2)])),
    });

    await expect(createFsmnVoiceActivityDetector(VAD_CONFIG)).rejects.toThrow(
      /Cannot match symbolic 'dynamic' with concrete 'constant'/
    );
  });

  it('requires the input and output frame dimensions to share a domain', async () => {
    fakeJsi.registerModel(VAD_PATH, {
      schema: exported(
        method('forward', [f32(RangeDim(1, 500), 400)], [f32(1, RangeDim(1, 250), 2)])
      ),
    });

    await expect(createFsmnVoiceActivityDetector(VAD_CONFIG)).rejects.toThrow(
      /inconsistent bindings/
    );
  });

  it('returns no segments for a waveform shorter than one analysis frame', async () => {
    fakeJsi.registerModel(VAD_PATH, { schema: VAD_SCHEMA });

    const vad = await createFsmnVoiceActivityDetector(VAD_CONFIG);
    expect(await vad.detectVoice(new Float32Array(100))).toEqual([]);
    vad.dispose();
  });

  it('falls back to the default options for fields passed as undefined', async () => {
    // Every frame scores 0 non-speech probability, so the defaults find speech.
    fakeJsi.registerModel(VAD_PATH, { schema: VAD_SCHEMA });

    const vad = await createFsmnVoiceActivityDetector(VAD_CONFIG);
    const waveform = new Float32Array(16000);
    const expected = await vad.detectVoice(waveform);
    expect(expected.length).toBeGreaterThan(0);
    expect(
      await vad.detectVoice(waveform, {
        speechThreshold: undefined,
        minSpeechDurationMs: undefined,
        minSilenceDurationMs: undefined,
        speechPadMs: undefined,
        mergeGapMs: undefined,
      })
    ).toEqual(expected);
    vad.dispose();
  });
});

// ============================================================================
// Whisper speech to text
// ============================================================================

describe('createWhisperSpeechToText', () => {
  // Whisper pads internally, so the exported encode input is a dynamic range.
  const AUDIO_SAMPLES = RangeDim(1, 480000);
  const config = {
    modelPath: MODEL_PATH,
    tokenizerPath: TOKENIZER_PATH,
    supportedLanguages: ['en'],
    vadModel: VAD_CONFIG,
  } as const;

  const register = () => {
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported({
        ...method('encode', [f32(AUDIO_SAMPLES)], [f32(1, 1500, 384)]),
        ...method('decode', [i64(1, 1), i64(1), f32(1, 1500, 384)], [f32(1, 1, 51865)]),
      }),
    });
    fakeJsi.registerModel(VAD_PATH, { schema: VAD_SCHEMA });
    fakeJsi.registerTokenizer(TOKENIZER_PATH, {
      tokens: ['<|endoftext|>', 'hello', 'world'],
      specialIds: [0],
    });
  };

  it('accepts a model exporting both encode and decode', async () => {
    register();

    const stt = await createWhisperSpeechToText(config);
    expect(stt.transcribe).toBeInstanceOf(Function);
    expect(stt.stream).toBeInstanceOf(Function);

    stt.dispose();
  });

  it('releases the model, the tokenizer and the nested VAD pipeline on dispose', async () => {
    register();

    const stt = await createWhisperSpeechToText(config);
    expect(fakeJsi.liveModels()).toEqual([MODEL_PATH, VAD_PATH]);

    stt.dispose();

    expect(fakeJsi.liveModels()).toEqual([]);
    expect(fakeJsi.liveTokenizers()).toEqual([]);
    expect(fakeJsi.liveTensors()).toBe(0);
  });

  it('rejects a model missing the decode method', async () => {
    register();
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported(method('encode', [f32(AUDIO_SAMPLES)], [f32(1, 1500, 384)])),
    });

    await expect(createWhisperSpeechToText(config)).rejects.toThrow(
      /Method 'decode' not found in exported model spec/
    );
  });

  it('requires encode and decode to agree on the encoder state shape', async () => {
    register();
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported({
        ...method('encode', [f32(AUDIO_SAMPLES)], [f32(1, 1500, 384)]),
        ...method('decode', [i64(1, 1), i64(1), f32(1, 1500, 512)], [f32(1, 1, 51865)]),
      }),
    });

    await expect(createWhisperSpeechToText(config)).rejects.toThrow(/inconsistent bindings/);
  });

  it('fails when the tokenizer has no end-of-text token', async () => {
    register();
    fakeJsi.registerTokenizer(TOKENIZER_PATH, { tokens: ['hello'] });

    await expect(createWhisperSpeechToText(config)).rejects.toThrow(/<\|endoftext\|>/);
  });

  it('encodes each stretch of speech the VAD finds, skipping the pause between', async () => {
    register();
    const encoded: number[] = [];
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported({
        ...method('encode', [f32(AUDIO_SAMPLES)], [f32(1, 1500, 384)]),
        ...method('decode', [i64(1, 1), i64(1), f32(1, 1500, 384)], [f32(1, 1, 51865)]),
      }),
      execute: (name, inputs) => {
        if (name === 'encode') encoded.push((inputs[0] as FakeTensor).numel);
      },
    });
    // Speech in every frame that is not all zeros.
    fakeJsi.registerModel(VAD_PATH, {
      schema: VAD_SCHEMA,
      execute: (_, inputs, outputs) => {
        const frames = inputs[0] as FakeTensor;
        const [rows, width] = frames.shape as [number, number];
        for (let r = 0; r < rows; r++) {
          let silent = true;
          for (let c = 0; c < width && silent; c++) silent = frames.getElement(r * width + c) === 0;
          outputs[0]!.setElement(r * 2, silent ? 1 : 0);
        }
      },
    });
    fakeJsi.registerTokenizer(TOKENIZER_PATH, {
      tokens: ['<|endoftext|>', '<|startoftranscript|>', '<|notimestamps|>'],
      specialIds: [0, 1, 2],
    });
    const stt = await createWhisperSpeechToText(config);

    // 40 s with a 2 s pause at 20 s: cut there, not at 29 s. Pieces carry the
    // 30 ms VAD padding, plus 20 ms where a 25 ms frame overlaps the speech.
    const audio = new Float32Array(40 * 16000).map((_, i) => (i % 2 ? 0.5 : -0.5));
    audio.fill(0, 20 * 16000, 22 * 16000);
    await stt.transcribe(audio, { language: 'en' });
    expect(encoded).toEqual([20.03 * 16000, 18.05 * 16000]);

    // Pure silence is not transcribed at all.
    encoded.length = 0;
    expect(await stt.transcribe(new Float32Array(5 * 16000), { language: 'en' })).toBe('');
    expect(encoded).toEqual([]);
    stt.dispose();
  });
});

// ============================================================================
// SDXS text to image
// ============================================================================

describe('createSdxsTextToImage', () => {
  const config = { modelPath: MODEL_PATH, tokenizerPath: TOKENIZER_PATH };

  const SDXS_SCHEMA = exported({
    ...method('encode', [i64(1, 77)], [f32(1, 77, 768)]),
    ...method('denoise', [f32(1, 4, 64, 64), i64(1), f32(1, 77, 768)], [f32(1, 4, 64, 64)]),
    ...method('decode', [f32(1, 4, 64, 64)], [f32(1, 3, 512, 512)]),
  });

  it('accepts the three-method SDXS contract and disposes cleanly', async () => {
    fakeJsi.registerModel(MODEL_PATH, { schema: SDXS_SCHEMA });
    fakeJsi.registerTokenizer(TOKENIZER_PATH, { tokens: ['a', 'cat'] });

    const tti = await createSdxsTextToImage(config);
    expect(tti.generate).toBeInstanceOf(Function);

    tti.dispose();
    expect(fakeJsi.liveTensors()).toBe(0);
    expect(fakeJsi.liveModels()).toEqual([]);
    expect(fakeJsi.liveTokenizers()).toEqual([]);
  });

  /** Generates once and returns the token ids passed to `encode`. */
  const encodedIds = async (vocabulary: string[], prompt: string) => {
    const encoded: number[][] = [];
    fakeJsi.registerModel(MODEL_PATH, {
      schema: SDXS_SCHEMA,
      execute: (methodName, inputs) => {
        if (methodName !== 'encode') return;
        const ids = inputs[0] as FakeTensor;
        encoded.push(Array.from({ length: ids.numel }, (_, i) => ids.getElement(i)));
      },
    });
    fakeJsi.registerTokenizer(TOKENIZER_PATH, { tokens: vocabulary });
    const tti = tracked(await createSdxsTextToImage(config));
    await tti.generate(prompt, 0);
    return encoded;
  };

  it('frames the prompt with <|startoftext|> and pads with <|endoftext|>', async () => {
    const encoded = await encodedIds(['a', 'cat'], 'a cat');

    expect(encoded).toEqual([[49406, 0, 1, ...new Array<number>(74).fill(49407)]]);
  });

  it('keeps <|endoftext|> after a prompt longer than the context', async () => {
    const encoded = await encodedIds(['word'], new Array(100).fill('word').join(' '));

    expect(encoded).toEqual([[49406, ...new Array<number>(75).fill(0), 49407]]);
  });

  it('rejects a model that is missing the denoise method', async () => {
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported({
        ...method('encode', [i64(1, 77)], [f32(1, 77, 768)]),
        ...method('decode', [f32(1, 4, 64, 64)], [f32(1, 3, 512, 512)]),
      }),
    });
    fakeJsi.registerTokenizer(TOKENIZER_PATH, { tokens: ['a'] });

    await expect(createSdxsTextToImage(config)).rejects.toThrow(/Method 'denoise' not found/);
  });

  it('rejects a text encoder with a different hidden size', async () => {
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported({
        ...method('encode', [i64(1, 77)], [f32(1, 77, 512)]),
        ...method('denoise', [f32(1, 4, 64, 64), i64(1), f32(1, 77, 512)], [f32(1, 4, 64, 64)]),
        ...method('decode', [f32(1, 4, 64, 64)], [f32(1, 3, 512, 512)]),
      }),
    });
    fakeJsi.registerTokenizer(TOKENIZER_PATH, { tokens: ['a'] });

    await expect(createSdxsTextToImage(config)).rejects.toThrow(/Constant dimension mismatch/);
  });
});
