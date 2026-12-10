import type { WorkletRuntime } from 'react-native-worklets';

import { RnExecuTorchError } from '../../../core/error';
import { createResourceScope } from '../../../core/lifetime';
import { loadModel, type ModelSource } from '../../../core/model';
import { wrapAsync } from '../../../core/runtime';
import { constraint, f32, i32, i64, method, RangeDim, validateSpec } from '../../../core/schema';
import { tensor, type Tensor } from '../../../core/tensor';

import type { ImageBuffer } from '../../cv/image';
import {
  createImagePreprocessor,
  type ImagePreprocessorOptions,
} from '../../cv/utils/imagePreprocessor';
import { loadTokenizer, type Tokenizer } from '../tokenizer';

const PATCH_SIZE = 16;
const SIDE_MULTIPLE = 3 * PATCH_SIZE; // Vision pools each 3×3 group of patches.
const PIXEL_BUDGET = 630 * PATCH_SIZE ** 2; // The export has 630 patch slots.
const RGB_ELEMENTS = PIXEL_BUDGET * 3;
const IMAGE_OPTIONS: ImagePreprocessorOptions = {
  resizeMode: 'stretch',
  interpolation: 'cubic',
  normalizeOpts: { alpha: 1 / 255, beta: 0 },
};

const MAX_SEQUENCE_LENGTH = 1024;
const L = RangeDim(2, MAX_SEQUENCE_LENGTH);
const HIDDEN_SIZE = 512;
const EMBEDDING_SIZE = 768;

const MAX_SAMPLES = 179360; // The audio frontend holds 1,120 mel frames.
const MIN_SAMPLES = 161; // Shortest PCM input that produces one valid frame.

const IMAGE_TOKEN_ID = 258880;
const AUDIO_TOKEN_ID = 258881;
const VIDEO_TOKEN_ID = 258884; // Reserved by the tokenizer and rejected by this task.

const VISION_INPUT = [f32(1, 630, 768), i64(1, 630, 2)];
const AUDIO_INPUT = [f32(1, 1120, 128), i32(1, 1120)];

export const GEMMA_EMBEDDING_SPEC = {
  ...method(
    'forward',
    [i64(1, L), i32(1, L), f32(1, L, HIDDEN_SIZE)],
    [f32(1, EMBEDDING_SIZE)],
    [
      constraint.equality(
        { paramSide: 'input', tensorIdx: 0, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 1, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 2, dimIdx: 1 }
      ),
    ]
  ),
  ...method('preprocess_vision', [f32(1, RGB_ELEMENTS), i32(2)], VISION_INPUT),
  ...method('preprocess_audio', [f32(1, MAX_SAMPLES), i32(1)], AUDIO_INPUT),
  ...method('encode_vision', VISION_INPUT, [f32(1, 70, HIDDEN_SIZE), i32(1, 70)]),
  ...method('encode_audio', AUDIO_INPUT, [f32(1, 280, HIDDEN_SIZE), i32(1, 280)]),
};

/**
 * One part of an EmbeddingGemma prompt. Parts are embedded in the order supplied.
 * Audio uses decoded mono 16 kHz PCM in the range [-1, 1], up to 179,360 samples.
 * @category NLP / Types
 */
export type GemmaEmbeddingPart =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'image'; readonly image: ImageBuffer }
  | { readonly kind: 'audio'; readonly samples: Float32Array };

/**
 * Model configuration required to instantiate an EmbeddingGemma task runner.
 * @category NLP / Types
 */
export type GemmaEmbedderModel = {
  /** Fused program source with vision and audio preprocessing methods. */
  readonly modelPath: ModelSource;

  /** Local path or remote URL of the matching Hugging Face tokenizer JSON. */
  readonly tokenizerPath: string;
};

/**
 * EmbeddingGemma task runner for text, images, audio, and mixed prompts.
 * @category NLP / Types
 */
export type GemmaEmbedder = {
  /** Releases all allocated native resources. */
  readonly dispose: () => void;

  /**
   * Asynchronously embeds a whole prompt.
   * @param input Text or an ordered list of prompt parts.
   * @returns A promise resolving to one normalized 768-dimensional embedding.
   * @throws {RnExecuTorchError} With code `INVALID_ARGUMENT` if an input is
   * invalid or the expanded prompt exceeds 1,024 tokens, `RESOURCE_BUSY` if
   * the model is in use, or `RESOURCE_DISPOSED` if disposed.
   */
  readonly embed: (input: string | readonly GemmaEmbeddingPart[]) => Promise<Float32Array>;

  /**
   * Synchronous version of {@link GemmaEmbedder.embed} to run on the caller or worklet thread.
   * @param input Text or an ordered list of prompt parts.
   * @returns One normalized 768-dimensional embedding.
   */
  readonly embedWorklet: (input: string | readonly GemmaEmbeddingPart[]) => Float32Array;
};

type MediaFeatures = {
  readonly token: number;
  readonly rows: Float32Array;
};

// Use the encoder mask to keep only valid feature rows.
function readMediaFeatures(token: number, tFeatures: Tensor, tMask: Tensor): MediaFeatures {
  'worklet';

  const features = tFeatures.getData(new Float32Array(tFeatures.numel));
  const mask = tMask.getData(new Int32Array(tMask.numel));
  let length = 0;

  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) {
      const start = i * HIDDEN_SIZE;
      features.copyWithin(length, start, start + HIDDEN_SIZE);
      length += HIDDEN_SIZE;
    }
  }

  if (length === 0) {
    throw RnExecuTorchError('EXECUTION_FAILED', 'Gemma media encoder returned no valid features.');
  }

  return { token, rows: features.subarray(0, length) };
}

// Tokenize the prompt and align media features with their placeholder tokens.
function prepareBackboneInputs(
  tokenizer: Tokenizer,
  text: string,
  media: readonly MediaFeatures[],
  bos: bigint,
  eos: bigint
) {
  'worklet';

  const tokens = tokenizer.encode(text);
  const length = tokens.length + 2;

  if (length > MAX_SEQUENCE_LENGTH) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      'Gemma prompt exceeds 1024 tokens after media expansion.'
    );
  }

  const ids = new BigInt64Array(length);
  ids[0] = bos;
  ids[length - 1] = eos;
  const attention = new Int32Array(length).fill(1);
  const aligned = new Float32Array(length * HIDDEN_SIZE);

  let mediaIndex = 0;
  let row = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    ids[i + 1] = BigInt(token);
    if (token === VIDEO_TOKEN_ID) {
      throw RnExecuTorchError('INVALID_ARGUMENT', 'Gemma prompts do not support video.');
    }
    if (token !== IMAGE_TOKEN_ID && token !== AUDIO_TOKEN_ID) continue;

    const item = media[mediaIndex];
    if (!item || item.token !== token) {
      throw RnExecuTorchError('INVALID_ARGUMENT', 'Gemma media token has no matching prompt part.');
    }
    aligned.set(item.rows.subarray(row, row + HIDDEN_SIZE), (i + 1) * HIDDEN_SIZE);
    row += HIDDEN_SIZE;
    if (row === item.rows.length) {
      row = 0;
      mediaIndex++;
    }
  }

  if (mediaIndex !== media.length) {
    throw RnExecuTorchError('INVALID_ARGUMENT', 'Gemma prompt has missing media tokens.');
  }

  return { ids, attention, aligned };
}

// Fit the image to the patch budget and align its sides for vision pooling.
function getImageSize(width: number, height: number) {
  'worklet';

  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw RnExecuTorchError('INVALID_ARGUMENT', 'Gemma image has invalid dimensions.');
  }
  const scale = Math.sqrt(PIXEL_BUDGET / (width * height));
  let targetWidth = Math.floor((scale * width) / SIDE_MULTIPLE) * SIDE_MULTIPLE;
  let targetHeight = Math.floor((scale * height) / SIDE_MULTIPLE) * SIDE_MULTIPLE;
  const maxSide = PIXEL_BUDGET / SIDE_MULTIPLE;
  if (targetWidth === 0) {
    targetWidth = SIDE_MULTIPLE;
    targetHeight = Math.min(Math.floor(height / width) * SIDE_MULTIPLE, maxSide);
  } else if (targetHeight === 0) {
    targetWidth = Math.min(Math.floor(width / height) * SIDE_MULTIPLE, maxSide);
    targetHeight = SIDE_MULTIPLE;
  }

  return { targetHeight, targetWidth };
}

// Zero-pad PCM to the input tensor size and store the original sample count.
function copyAudioInput(samples: Float32Array, tPcm: Tensor, tSampleCount: Tensor): void {
  'worklet';

  if (samples.length < MIN_SAMPLES || samples.length > MAX_SAMPLES) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      `Gemma audio requires ${MIN_SAMPLES} to ${MAX_SAMPLES} samples of mono 16 kHz PCM.`
    );
  }

  const pcm = new Float32Array(tPcm.numel);
  pcm.set(samples);
  tPcm.setData(pcm);
  tSampleCount.setData(Int32Array.of(samples.length));
}

/**
 * Creates an EmbeddingGemma 2 runner for text, images, audio, and mixed prompts.
 *
 * Pass a string for text, or pass ordered prompt parts. Text parts are inserted
 * verbatim, including spaces, so callers can supply a retrieval prompt prefix.
 * @param config The fused program and tokenizer paths.
 * @param runtime Optional worklet runtime for the asynchronous embed method.
 * @returns A task that returns one normalized embedding per prompt.
 * @throws {RnExecuTorchError} With code `LOAD_FAILED` if a resource fails to
 * load, or `SCHEMA_MISMATCH` if the program lacks the required method signatures.
 * @category NLP / Tasks
 */
export async function createGemmaEmbedder(
  config: GemmaEmbedderModel,
  runtime?: WorkletRuntime
): Promise<GemmaEmbedder> {
  const scope = createResourceScope();
  const dispose = scope.dispose;

  try {
    const { modelPath, tokenizerPath } = config;
    const model = scope.track(await wrapAsync(loadModel, runtime)(modelPath));

    validateSpec(model.schema, { fused: GEMMA_EMBEDDING_SPEC });
    const tokenizer = scope.track(await wrapAsync(loadTokenizer, runtime)(tokenizerPath));
    const bos = BigInt(tokenizer.tokenToId('<bos>'));
    const eos = BigInt(tokenizer.tokenToId('<eos>'));

    const tensors = [
      // Vision: pack RGB pixels into patches and encode them.
      tensor('float32', [1, RGB_ELEMENTS]), // tPixels
      tensor('float32', [1, 630, 768]), // tPatches
      tensor('float32', [1, 70, HIDDEN_SIZE]), // tVisionFeatures
      tensor('int32', [2]), // tImageSize
      tensor('int32', [1, 70]), // tVisionMask
      tensor('int64', [1, 630, 2]), // tPositions

      // Audio: convert PCM to log-mel features and encode them.
      tensor('float32', [1, MAX_SAMPLES]), // tPcm
      tensor('float32', [1, 1120, 128]), // tMel
      tensor('float32', [1, 280, HIDDEN_SIZE]), // tAudioFeatures
      tensor('int32', [1]), // tSampleCount
      tensor('int32', [1, 1120]), // tAudioInputMask
      tensor('int32', [1, 280]), // tAudioMask

      // Backbone output: reuse the buffer for the final embedding.
      tensor('float32', [1, EMBEDDING_SIZE]), // tEmbedding
    ] as const;

    tensors.forEach(scope.track);

    const [
      tPixels,
      tPatches,
      tVisionFeatures,
      tImageSize,
      tVisionMask,
      tPositions,
      tPcm,
      tMel,
      tAudioFeatures,
      tSampleCount,
      tAudioInputMask,
      tAudioMask,
      tEmbedding,
    ] = tensors;

    const embedWorklet = (input: string | readonly GemmaEmbeddingPart[]): Float32Array => {
      'worklet';

      let text = '';
      const media: MediaFeatures[] = [];
      const parts: readonly GemmaEmbeddingPart[] =
        typeof input === 'string' ? [{ kind: 'text', text: input }] : input;

      for (const part of parts) {
        switch (part.kind) {
          case 'text':
            text += part.text;
            break;
          case 'image': {
            const { targetHeight, targetWidth } = getImageSize(part.image.width, part.image.height);
            const preprocessor = createImagePreprocessor(IMAGE_OPTIONS, [
              3,
              targetHeight,
              targetWidth,
            ]);

            try {
              const tImage = preprocessor.process(part.image);
              const pixels = new Float32Array(tPixels.numel);
              tImage.getData(pixels.subarray(0, tImage.numel));
              tPixels.setData(pixels);
              tImageSize.setData(Int32Array.of(targetHeight, targetWidth));
            } finally {
              preprocessor.dispose();
            }
            model.execute('preprocess_vision', [tPixels, tImageSize], [tPatches, tPositions]);
            model.execute('encode_vision', [tPatches, tPositions], [tVisionFeatures, tVisionMask]);

            const encoded = readMediaFeatures(IMAGE_TOKEN_ID, tVisionFeatures, tVisionMask);
            media.push(encoded);
            text += '<|image>' + '<|image|>'.repeat(encoded.rows.length / HIDDEN_SIZE) + '<image|>';
            break;
          }
          case 'audio': {
            copyAudioInput(part.samples, tPcm, tSampleCount);
            model.execute('preprocess_audio', [tPcm, tSampleCount], [tMel, tAudioInputMask]);
            model.execute('encode_audio', [tMel, tAudioInputMask], [tAudioFeatures, tAudioMask]);

            const encoded = readMediaFeatures(AUDIO_TOKEN_ID, tAudioFeatures, tAudioMask);
            media.push(encoded);
            text += '<|audio>' + '<|audio|>'.repeat(encoded.rows.length / HIDDEN_SIZE) + '<audio|>';
            break;
          }
          default:
            throw RnExecuTorchError('INVALID_ARGUMENT', 'Unsupported Gemma prompt part.');
        }
      }

      const { ids, attention, aligned } = prepareBackboneInputs(tokenizer, text, media, bos, eos);
      const length = ids.length;

      const inputScope = createResourceScope();

      try {
        const inputTensors = [
          // Backbone inputs: size the tensors to the expanded prompt.
          tensor('int64', [1, length]), // tIds
          tensor('int32', [1, length]), // tAttention
          tensor('float32', [1, length, HIDDEN_SIZE]), // tAligned
        ] as const;

        inputTensors.forEach(inputScope.track);

        const [tIds, tAttention, tAligned] = inputTensors;
        tIds.setData(ids);
        tAttention.setData(attention);
        tAligned.setData(aligned);

        model.execute('forward', [tIds, tAttention, tAligned], [tEmbedding]);

        return tEmbedding.getData(new Float32Array(EMBEDDING_SIZE));
      } finally {
        inputScope.dispose();
      }
    };

    const embed = wrapAsync(embedWorklet, runtime);

    return { embed, embedWorklet, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
