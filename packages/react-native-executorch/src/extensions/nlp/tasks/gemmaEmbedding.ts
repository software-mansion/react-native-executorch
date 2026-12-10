import type { WorkletRuntime } from 'react-native-worklets';

import { RnExecuTorchError } from '../../../core/error';
import { createResourceScope } from '../../../core/lifetime';
import { loadModel, type ModelSource } from '../../../core/model';
import { wrapAsync } from '../../../core/runtime';
import { constraint, f32, i32, i64, method, RangeDim, validateSpec } from '../../../core/schema';
import { tensor, type Tensor } from '../../../core/tensor';
import type { ImageBuffer } from '../../cv/image';
import { loadTokenizer, type Tokenizer } from '../tokenizer';
import { GEMMA_RGB_ELEMENTS, resizeGemmaImage } from '../utils/gemmaEmbeddingImage';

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
  ...method('preprocess_vision', [f32(1, GEMMA_RGB_ELEMENTS), i32(2)], visionInput),
  ...method('preprocess_audio', [f32(1, maxSamples), i32(1)], audioInput),
  ...method('encode_vision', visionInput, [f32(1, 70, hiddenSize), i32(1, 70)]),
  ...method('encode_audio', audioInput, [f32(1, 280, hiddenSize), i32(1, 280)]),
};

/**
 * A part of an EmbeddingGemma prompt, in the order it appears in the prompt.
 * Audio samples are mono 16 kHz PCM in the range [-1, 1].
 * @category NLP / Types
 */
export type GemmaEmbeddingPart =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'image'; readonly image: ImageBuffer }
  | { readonly kind: 'video'; readonly frames: readonly ImageBuffer[] }
  | { readonly kind: 'audio'; readonly samples: Float32Array };

/**
 * A fused EmbeddingGemma 2 program and its Hugging Face tokenizer.
 * @category NLP / Types
 */
export type GemmaEmbedderModel = {
  readonly modelPath: ModelSource;
  readonly tokenizerPath: string;
  /** Initialize all methods when loading the model. Defaults to true. */
  readonly eagerLoadMethods?: boolean;
};

/**
 * A task that produces one 768-dimensional embedding for a whole prompt.
 * @category NLP / Types
 */
export type GemmaEmbedder = {
  readonly dispose: () => void;
  readonly embed: (input: string | readonly GemmaEmbeddingPart[]) => Promise<Float32Array>;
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
    if (token !== imageToken && token !== audioToken && token !== videoToken) continue;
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

function copyAudioInput(samples: Float32Array, tPcm: Tensor, tSampleCount: Tensor): void {
  'worklet';
  if (samples.length < minSamples || samples.length > maxSamples) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      `Gemma audio requires ${minSamples} to ${maxSamples} samples of mono 16 kHz PCM.`
    );
  }
  const tSamples = tensor('float32', [samples.length], samples);
  try {
    tSamples.copyTo(tPcm);
    tSampleCount.setData(Int32Array.of(samples.length));
  } finally {
    tSamples.dispose();
  }
}

/**
 * Creates an EmbeddingGemma 2 runner for text, images, sampled video frames, audio, and mixed prompts.
 * Pass a string for text, or pass ordered prompt parts. Text parts are inserted
 * verbatim, including spaces, so callers can supply a retrieval prompt prefix.
 * @param config The fused program and tokenizer paths.
 * @param runtime Optional worklet runtime for the asynchronous embed method.
 * @returns A task that returns one normalized embedding per prompt.
 * @category NLP / Tasks
 */
export async function createGemmaEmbedder(
  config: GemmaEmbedderModel,
  runtime?: WorkletRuntime
): Promise<GemmaEmbedder> {
  const scope = createResourceScope();
  const dispose = scope.dispose;
  try {
    const model = scope.track(
      await wrapAsync(loadModel, runtime)(config.modelPath, {
        eagerLoadMethods: config.eagerLoadMethods ?? true,
      })
    );
    validateSpec(model.schema, { fused: gemmaEmbeddingSpec });
    const tokenizer = scope.track(await wrapAsync(loadTokenizer, runtime)(config.tokenizerPath));
    const bos = BigInt(tokenizer.tokenToId('<bos>'));
    const eos = BigInt(tokenizer.tokenToId('<eos>'));

    const tensors = [
      scope.track(tensor('float32', [1, GEMMA_RGB_ELEMENTS])),
      scope.track(tensor('int32', [2])),
      scope.track(tensor('float32', [1, 630, 768])),
      scope.track(tensor('int64', [1, 630, 2])),
      scope.track(tensor('float32', [1, 70, hiddenSize])),
      scope.track(tensor('int32', [1, 70])),
      scope.track(tensor('float32', [1, maxSamples])),
      scope.track(tensor('int32', [1])),
      scope.track(tensor('float32', [1, 1120, 128])),
      scope.track(tensor('int32', [1, 1120])),
      scope.track(tensor('float32', [1, 280, hiddenSize])),
      scope.track(tensor('int32', [1, 280])),
      scope.track(tensor('float32', [1, embeddingSize])),
    ] as const;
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
          case 'image':
          case 'video': {
            const frames = part.kind === 'image' ? [part.image] : part.frames;
            const token = part.kind === 'image' ? imageToken : videoToken;
            const marker = part.kind === 'image' ? '<|image|>' : '<|video|>';
            for (const frame of frames) {
              resizeGemmaImage(frame, tPixels, tImageSize);
              model.execute('preprocess_vision', [tPixels, tImageSize], [tPatches, tPositions]);
              model.execute(
                'encode_vision',
                [tPatches, tPositions],
                [tVisionFeatures, tVisionMask]
              );
              const encoded = readMediaFeatures(token, tVisionFeatures, tVisionMask);
              media.push(encoded);
              text += '<|image>' + marker.repeat(encoded.rows.length / hiddenSize) + '<image|>';
            }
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
        }
      }

      const { ids, attention, aligned } = prepareBackboneInputs(tokenizer, text, media, bos, eos);
      const length = ids.length;

      const inputs = createResourceScope();
      try {
        const dynamicTensors = [
          inputs.track(tensor('int64', [1, length], ids)),
          inputs.track(tensor('int32', [1, length], attention)),
          inputs.track(tensor('float32', [1, length, hiddenSize], aligned)),
        ] as const;
        const [tIds, tAttention, tAligned] = dynamicTensors;
        model.execute('forward', [tIds, tAttention, tAligned], [tEmbedding]);
        return tEmbedding.getData(new Float32Array(embeddingSize));
      } finally {
        inputs.dispose();
      }
    };

    return { embed: wrapAsync(embedWorklet, runtime), embedWorklet, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
