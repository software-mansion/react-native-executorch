import type { WorkletRuntime } from 'react-native-worklets';

import { RnExecuTorchError } from '../../../core/error';
import { createResourceScope } from '../../../core/lifetime';
import { loadModel, type ModelSource } from '../../../core/model';
import { wrapAsync } from '../../../core/runtime';
import { constraint, f32, i32, i64, method, RangeDim, validateSpec } from '../../../core/schema';
import { tensor, type Tensor } from '../../../core/tensor';
import type { ImageBuffer } from '../../cv/image';
import { loadTokenizer, type Tokenizer } from '../tokenizer';
import {
  createImagePreprocessor,
  type ImagePreprocessorOptions,
} from '../../cv/utils/imagePreprocessor';

const patchSize = 16;
const sideMultiple = 3 * patchSize;
const pixelBudget = 630 * patchSize ** 2;
const rgbElements = pixelBudget * 3;
const imageOptions: ImagePreprocessorOptions = {
  resizeMode: 'stretch',
  interpolation: 'cubic',
  normalizeOpts: { alpha: 1 / 255, beta: 0 },
};

const sequence = RangeDim(2, 1024);
const hiddenSize = 512;
const embeddingSize = 768;
const maxSamples = 179360;
const minSamples = 161;
const imageToken = 258880;
const audioToken = 258881;
const videoToken = 258884;

const visionInput = [f32(1, 630, 768), i64(1, 630, 2)];
const audioInput = [f32(1, 1120, 128), i32(1, 1120)];

export const gemmaEmbeddingSpec = {
  ...method(
    'forward',
    [i64(1, sequence), i32(1, sequence), f32(1, sequence, hiddenSize)],
    [f32(1, embeddingSize)],
    [
      constraint.equality(
        { paramSide: 'input', tensorIdx: 0, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 1, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 2, dimIdx: 1 }
      ),
    ]
  ),
  ...method('preprocess_vision', [f32(1, rgbElements), i32(2)], visionInput),
  ...method('preprocess_audio', [f32(1, maxSamples), i32(1)], audioInput),
  ...method('encode_vision', visionInput, [f32(1, 70, hiddenSize), i32(1, 70)]),
  ...method('encode_audio', audioInput, [f32(1, 280, hiddenSize), i32(1, 280)]),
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

  /**
   * Initialize all methods when loading the model. Defaults to true.
   * File-backed models can set this to false to load methods on first use.
   */
  readonly eagerLoadMethods?: boolean;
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

function readMediaFeatures(token: number, tFeatures: Tensor, tMask: Tensor): MediaFeatures {
  'worklet';

  const features = tFeatures.getData(new Float32Array(tFeatures.numel));
  const mask = tMask.getData(new Int32Array(tMask.numel));
  let length = 0;

  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) {
      const start = i * hiddenSize;
      features.copyWithin(length, start, start + hiddenSize);
      length += hiddenSize;
    }
  }

  if (length === 0) {
    throw RnExecuTorchError('EXECUTION_FAILED', 'Gemma media encoder returned no valid features.');
  }

  return { token, rows: features.subarray(0, length) };
}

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

  if (length > 1024) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      'Gemma prompt exceeds 1024 tokens after media expansion.'
    );
  }

  const ids = new BigInt64Array(length);
  ids[0] = bos;
  ids[length - 1] = eos;
  const attention = new Int32Array(length).fill(1);
  const aligned = new Float32Array(length * hiddenSize);

  let mediaIndex = 0;
  let row = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    ids[i + 1] = BigInt(token);
    if (token === videoToken) {
      throw RnExecuTorchError('INVALID_ARGUMENT', 'Gemma prompts do not support video.');
    }
    if (token !== imageToken && token !== audioToken) continue;

    const item = media[mediaIndex];
    if (!item || item.token !== token) {
      throw RnExecuTorchError('INVALID_ARGUMENT', 'Gemma media token has no matching prompt part.');
    }
    aligned.set(item.rows.subarray(row, row + hiddenSize), (i + 1) * hiddenSize);
    row += hiddenSize;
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

function getImageSize(width: number, height: number) {
  'worklet';

  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw RnExecuTorchError('INVALID_ARGUMENT', 'Gemma image has invalid dimensions.');
  }
  const scale = Math.sqrt(pixelBudget / (width * height));
  let targetWidth = Math.floor((scale * width) / sideMultiple) * sideMultiple;
  let targetHeight = Math.floor((scale * height) / sideMultiple) * sideMultiple;
  const maxSide = pixelBudget / sideMultiple;
  if (targetWidth === 0) {
    targetWidth = sideMultiple;
    targetHeight = Math.min(Math.floor(height / width) * sideMultiple, maxSide);
  } else if (targetHeight === 0) {
    targetWidth = Math.min(Math.floor(width / height) * sideMultiple, maxSide);
    targetHeight = sideMultiple;
  }

  return { targetHeight, targetWidth };
}

function copyAudioInput(samples: Float32Array, tPcm: Tensor, tSampleCount: Tensor): void {
  'worklet';

  if (samples.length < minSamples || samples.length > maxSamples) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      `Gemma audio requires ${minSamples} to ${maxSamples} samples of mono 16 kHz PCM.`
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
    const { modelPath, tokenizerPath, eagerLoadMethods = true } = config;
    const model = scope.track(await wrapAsync(loadModel, runtime)(modelPath, { eagerLoadMethods }));

    validateSpec(model.schema, { fused: gemmaEmbeddingSpec });
    const tokenizer = scope.track(await wrapAsync(loadTokenizer, runtime)(tokenizerPath));
    const bos = BigInt(tokenizer.tokenToId('<bos>'));
    const eos = BigInt(tokenizer.tokenToId('<eos>'));

    const tensors = [
      tensor('float32', [1, rgbElements]), // tPixels
      tensor('int32', [2]), // tImageSize
      tensor('float32', [1, 630, 768]), // tPatches
      tensor('int64', [1, 630, 2]), // tPositions
      tensor('float32', [1, 70, hiddenSize]), // tVisionFeatures
      tensor('int32', [1, 70]), // tVisionMask

      tensor('float32', [1, maxSamples]), // tPcm
      tensor('int32', [1]), // tSampleCount
      tensor('float32', [1, 1120, 128]), // tMel
      tensor('int32', [1, 1120]), // tAudioInputMask
      tensor('float32', [1, 280, hiddenSize]), // tAudioFeatures
      tensor('int32', [1, 280]), // tAudioMask

      tensor('float32', [1, embeddingSize]), // tEmbedding
    ] as const;

    tensors.forEach(scope.track);

    const [
      tPixels,
      tImageSize,
      tPatches,
      tPositions,
      tVisionFeatures,
      tVisionMask,
      tPcm,
      tSampleCount,
      tMel,
      tAudioInputMask,
      tAudioFeatures,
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
            const preprocessor = createImagePreprocessor(imageOptions, [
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

            const encoded = readMediaFeatures(imageToken, tVisionFeatures, tVisionMask);
            media.push(encoded);
            text += '<|image>' + '<|image|>'.repeat(encoded.rows.length / hiddenSize) + '<image|>';
            break;
          }
          case 'audio': {
            copyAudioInput(part.samples, tPcm, tSampleCount);
            model.execute('preprocess_audio', [tPcm, tSampleCount], [tMel, tAudioInputMask]);
            model.execute('encode_audio', [tMel, tAudioInputMask], [tAudioFeatures, tAudioMask]);

            const encoded = readMediaFeatures(audioToken, tAudioFeatures, tAudioMask);
            media.push(encoded);
            text += '<|audio>' + '<|audio|>'.repeat(encoded.rows.length / hiddenSize) + '<audio|>';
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
          tensor('int64', [1, length]), // tIds
          tensor('int32', [1, length]), // tAttention
          tensor('float32', [1, length, hiddenSize]), // tAligned
        ] as const;

        inputTensors.forEach(inputScope.track);

        const [tIds, tAttention, tAligned] = inputTensors;
        tIds.setData(ids);
        tAttention.setData(attention);
        tAligned.setData(aligned);

        model.execute('forward', [tIds, tAttention, tAligned], [tEmbedding]);

        return tEmbedding.getData(new Float32Array(embeddingSize));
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
