import type { WorkletRuntime } from 'react-native-worklets';

import { RnExecuTorchError } from '../../../core/error';
import { createResourceScope } from '../../../core/lifetime';
import { loadModel, type ModelSource } from '../../../core/model';
import { wrapAsync } from '../../../core/runtime';
import {
  constraint,
  DynamicDim as Dyn,
  f32,
  i64,
  method,
  RangeDim,
  ui8,
  validateSpec,
} from '../../../core/schema';
import { tensor } from '../../../core/tensor';

import type { ImageBuffer } from '../../cv/image';
import {
  createImagePreprocessor,
  type ImagePreprocessorOptions,
} from '../../cv/utils/imagePreprocessor';
import { loadTokenizer } from '../tokenizer';

import { d1Tokens, prepareDecision } from '../utils/d1Prompt';

const IMAGE_SHAPE = [1, 3, 256, 256];
const IMAGE_OPTIONS: ImagePreprocessorOptions = {
  resizeMode: 'stretch',
  interpolation: 'linear',
  normalizeOpts: { alpha: 1 / 127.5, beta: -1 },
};

const FRAME_HOP = 160;
const FRAMES_PER_TOKEN = 8;
const MIN_AUDIO_SAMPLES = 8000;
const MAX_AUDIO_SAMPLES = 480000;
const SAMPLES_PER_TOKEN = FRAME_HOP * FRAMES_PER_TOKEN;
const MIN_BLOCKS = Math.ceil(MIN_AUDIO_SAMPLES / SAMPLES_PER_TOKEN);
const MEDIA_SLOTS = MAX_AUDIO_SAMPLES / SAMPLES_PER_TOKEN;

const IMAGE_TOKENS = 64;
const HIDDEN_SIZE = 1024;

const MEDIA = f32(1, MEDIA_SLOTS, HIDDEN_SIZE);

const D1_DECISION_SPEC = {
  ...method('encode_vision', [f32(...IMAGE_SHAPE)], [MEDIA]),
  ...method(
    'encode_audio',
    [f32(1, RangeDim(MIN_BLOCKS, MEDIA_SLOTS), SAMPLES_PER_TOKEN), i64(1)],
    [MEDIA]
  ),
  ...method(
    'forward',
    [i64(1, Dyn('S')), ui8(1, Dyn('S')), i64(1, 'K'), ui8(1, 'K'), i64(1), MEDIA, i64(1)],
    [f32(1, 'K')],
    [
      constraint.equality(
        { paramSide: 'input', tensorIdx: 0, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 1, dimIdx: 1 }
      ),
    ]
  ),
};

/**
 * Multimodal D1 program and matching tokenizer.
 * @category NLP / Types
 */
export type D1DecisionModel = {
  /** ExecuTorch program containing the vision and audio encoders, backbone and decision head. */
  readonly modelPath: ModelSource;

  /** Path or URL of the checkpoint's tokenizer.json. */
  readonly tokenizerPath: string;
};

/**
 * A question in `instructions` and the input to evaluate. Provide text in
 * `state`, or supply one image or audio clip with optional text context.
 *
 * - `choice` maps labels to descriptions in `choices` (2–32 for D1 Omni 600M).
 * - `boolean` asks a yes-or-no question.
 * - `score` takes 2–10 `levels` ordered from lowest to highest.
 *
 * Images are resized to 256 × 256 RGB. Audio is mono 16 kHz PCM in [-1, 1],
 * up to 30 seconds. Clips shorter than half a second are padded with silence.
 * D1 truncates long instructions and option descriptions before fitting
 * the beginning of the text state into the remaining context.
 * @category NLP / Types
 */
export type DecisionInput = {
  readonly instructions: string;
} & (
  | { readonly state: string; readonly image?: never; readonly audio?: never }
  | { readonly state?: string; readonly image: ImageBuffer; readonly audio?: never }
  | { readonly state?: string; readonly image?: never; readonly audio: Float32Array }
) &
  (
    | { readonly type: 'boolean' }
    | { readonly type: 'choice'; readonly choices: Readonly<Record<string, string>> }
    | { readonly type: 'score'; readonly levels: readonly string[] }
  );

/**
 * The answer to a {@link DecisionInput}, narrowed by the question type.
 *
 * - `choice` returns the winning label, its confidence and each label's probability.
 * - `boolean` returns the predicted value and the probability of `true`.
 * - `score` returns the probability-weighted average of the zero-based level
 *   indices and the probabilities in the original level order.
 * @category NLP / Types
 */
export type DecisionResult =
  | {
      readonly type: 'choice';
      readonly label: string;
      readonly confidence: number;
      readonly probabilities: Readonly<Record<string, number>>;
    }
  | {
      readonly type: 'boolean';
      readonly value: boolean;
      readonly probability: number;
    }
  | {
      readonly type: 'score';
      readonly score: number;
      readonly probabilities: readonly number[];
    };

type ResultFor<T extends DecisionInput> = Extract<DecisionResult, { type: T['type'] }>;

/**
 * Decision-making task runner.
 * @category NLP / Types
 */
export type DecisionMaker = {
  /**
   * Releases all allocated native resources.
   */
  readonly dispose: () => void;

  /**
   * Asynchronously scores the possible answers to one question.
   * @typeParam T The input type that determines the shape of the result.
   * @param input The question and the text, image or audio to evaluate.
   * See {@link DecisionInput}.
   * @returns A promise resolving to the {@link DecisionResult} matching
   * the question type.
   * @throws {RnExecuTorchError} With code `INVALID_ARGUMENT` if the input is
   * invalid or the question exceeds the model context, `EXECUTION_FAILED`
   * if inference fails or produces non-finite logits, `RESOURCE_BUSY` if a
   * resource is in use, or `RESOURCE_DISPOSED` if disposed.
   */
  readonly decide: <T extends DecisionInput>(input: T) => Promise<ResultFor<T>>;

  /**
   * Synchronous version of {@link DecisionMaker.decide} to be executed
   * directly on the caller or worklet thread.
   * @typeParam T The input type that determines the shape of the result.
   * @param input The question and the text, image or audio to evaluate.
   * @returns The {@link DecisionResult} matching the question type.
   */
  readonly decideWorklet: <T extends DecisionInput>(input: T) => ResultFor<T>;
};

/**
 * Counts the valid media tokens after D1 drops the incomplete mel frame
 * and produces one token per group of up to eight frames.
 * @param samples Number of mono PCM samples at 16 kHz.
 * @returns Number of audio positions preceding the question.
 */
function audioTokenCount(samples: number) {
  'worklet';

  if (!samples || samples > MAX_AUDIO_SAMPLES) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      'decide: Expected nonempty mono 16 kHz PCM up to 30 seconds.'
    );
  }

  const frames = Math.floor(Math.max(samples, MIN_AUDIO_SAMPLES) / FRAME_HOP);
  return Math.ceil(frames / FRAMES_PER_TOKEN);
}

/**
 * Converts active logits into a distribution and decodes the requested answer.
 * @param type Question type determining how probabilities are interpreted.
 * @param logits Raw output for all marker slots, including padding.
 * @param prompt Option order, active count and calibration for this question.
 * @returns The winning label, boolean decision or expected score.
 */
function decode(
  type: DecisionInput['type'],
  logits: Float32Array,
  prompt: ReturnType<typeof prepareDecision>
): DecisionResult {
  'worklet';

  const { count, temperature, labels } = prompt;

  // Normalize only real choices. Padded slots have no corresponding label.
  let best = 0;

  for (let i = 0; i < count; i++) {
    if (!Number.isFinite(logits[i])) {
      throw RnExecuTorchError('EXECUTION_FAILED', 'decide: Non-finite choice logit.');
    }
    if (logits[i]! > logits[best]!) {
      best = i;
    }
  }

  const peak = logits[best]!;
  const weights = Array.from(logits.subarray(0, count), (logit) =>
    Math.exp((logit - peak) / temperature)
  );

  const sum = weights.reduce((a, b) => a + b, 0);
  const probabilities = weights.map((weight) => weight / sum);

  switch (type) {
    case 'boolean':
      return {
        type,
        value: best === 1,
        probability: probabilities[1]!,
      };
    case 'score':
      return {
        type,
        score: probabilities.reduce((total, p, i) => total + i * p, 0),
        probabilities,
      };
    case 'choice':
      return {
        type,
        label: labels[best]!,
        confidence: probabilities[best]!,
        probabilities: Object.fromEntries(labels.map((label, i) => [label, probabilities[i]!])),
      };
  }
}

/**
 * Creates a decision maker for Liquid AI D1 Omni 600M.
 *
 * Loads the model and tokenizer, validates the vision, audio and decision
 * methods, and allocates reusable tensors for inference.
 * @category NLP / Tasks
 * @param config The local model and tokenizer sources. See {@link D1DecisionModel}.
 * @param runtime Optional worklet runtime for loading and asynchronous inference.
 * @returns A promise resolving to a {@link DecisionMaker}. Call `dispose`
 * when the runner is no longer needed.
 * @throws {RnExecuTorchError} With code `LOAD_FAILED` if the model or tokenizer
 * fails to load, `SCHEMA_MISMATCH` if the program lacks the required method
 * signatures, or `EXECUTION_FAILED` if a required token cannot be resolved.
 */
export async function createD1DecisionMaker(
  config: D1DecisionModel,
  runtime?: WorkletRuntime
): Promise<DecisionMaker> {
  const scope = createResourceScope();
  const dispose = scope.dispose;

  try {
    const { modelPath, tokenizerPath } = config;
    const model = scope.track(await wrapAsync(loadModel, runtime)(modelPath));

    const { dims } = validateSpec(model.schema, { fused: D1_DECISION_SPEC });

    const [capacity] = dims.constant('K');
    const [range] = dims.range('S');
    const maxLength = range.max - ((range.max - range.min) % range.step);

    const tokenizer = scope.track(await wrapAsync(loadTokenizer, runtime)(tokenizerPath));
    const tokens = d1Tokens(tokenizer);

    const preprocessor = scope.track(createImagePreprocessor(IMAGE_OPTIONS, IMAGE_SHAPE));

    const tensors = [
      // Audio sample count, shared media embeddings and prefix length
      tensor('int64', [1]),
      tensor('float32', [1, MEDIA_SLOTS, HIDDEN_SIZE]),
      tensor('int64', [1]),

      // Option positions, active mask, question type and output logits
      tensor('int64', [1, capacity]),
      tensor('uint8', [1, capacity]),
      tensor('int64', [1]),
      tensor('float32', [1, capacity]),
    ] as const;

    tensors.forEach(scope.track);

    const [tSampleCount, tMedia, tPrefix, tPositions, tActive, tType, tLogits] = tensors;

    tMedia.setData(new Float32Array(tMedia.numel));

    const decideWorklet = <T extends DecisionInput>(input: T): ResultFor<T> => {
      'worklet';

      if (input.image && input.audio) {
        throw RnExecuTorchError(
          'INVALID_ARGUMENT',
          'decide: Supply an image or audio, never both.'
        );
      }

      let prefix = 0;

      if (input.image) {
        prefix = IMAGE_TOKENS;
      } else if (input.audio) {
        prefix = audioTokenCount(input.audio.length);
      }

      const prompt = prepareDecision(input, tokenizer, tokens, maxLength, capacity, prefix);
      const { ids, positions, questionType, count } = prompt;

      if (input.image) {
        const { width, height } = input.image;

        if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
          throw RnExecuTorchError('INVALID_ARGUMENT', 'decide: Invalid image dimensions.');
        }

        const tPixels = preprocessor.process(input.image);
        model.execute('encode_vision', [tPixels], [tMedia]);
      } else if (input.audio) {
        const length = Math.max(input.audio.length, MIN_AUDIO_SAMPLES);
        const blocks = Math.ceil(length / SAMPLES_PER_TOKEN);

        const samples = new Float32Array(blocks * SAMPLES_PER_TOKEN);
        samples.set(input.audio);

        const tAudio = tensor('float32', [1, blocks, SAMPLES_PER_TOKEN], samples);

        try {
          tSampleCount.setData(BigInt64Array.of(BigInt(length)));
          model.execute('encode_audio', [tAudio, tSampleCount], [tMedia]);
        } finally {
          tAudio.dispose();
        }
      }

      const used = prefix + ids.length;
      const steps = Math.ceil((used - range.min) / range.step);
      const length = range.min + Math.max(0, steps) * range.step;

      const tokenIds = new BigInt64Array(length);
      const attentionMask = new Uint8Array(length).fill(1, 0, used);

      for (let i = 0; i < ids.length; i++) {
        tokenIds[prefix + i] = BigInt(ids[i]!);
      }

      const inputs = createResourceScope();
      try {
        const tIds = inputs.track(tensor('int64', [1, length], tokenIds));
        const tValid = inputs.track(tensor('uint8', [1, length], attentionMask));

        tPrefix.setData(BigInt64Array.of(BigInt(prefix)));
        tPositions.setData(positions);
        tActive.setData(new Uint8Array(capacity).fill(1, 0, count));
        tType.setData(new BigInt64Array([BigInt(questionType)]));

        model.execute(
          'forward',
          [tIds, tValid, tPositions, tActive, tType, tMedia, tPrefix],
          [tLogits]
        );

        const logits = tLogits.getData(new Float32Array(capacity));

        return decode(input.type, logits, prompt) as ResultFor<T>;
      } finally {
        inputs.dispose();
      }
    };

    const decide = wrapAsync(decideWorklet, runtime);

    return {
      decide,
      decideWorklet,
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
