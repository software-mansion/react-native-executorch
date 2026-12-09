import type { WorkletRuntime } from 'react-native-worklets';

import { RnExecuTorchError } from '../../../core/error';
import { createResourceScope } from '../../../core/lifetime';
import { loadModel, type ModelSource } from '../../../core/model';
import { wrapAsync } from '../../../core/runtime';
import { tensor } from '../../../core/tensor';
import type { ImageBuffer } from '../../cv/image';
import { loadTokenizer } from '../tokenizer';
import {
  createGemmaAudioPreprocessor,
  GEMMA_AUDIO_FRAMES,
  GEMMA_MEL_BINS,
} from '../utils/gemmaEmbeddingAudio';
import { GEMMA_PATCH_WIDTH, prepareGemmaImage } from '../utils/gemmaEmbeddingImage';
import { constraint, f32, i32, i64, method, RangeDim, validateSpec } from '../../../core/schema';

const sequence = RangeDim(2, 1024);

export const gemmaEmbeddingSpec = {
  ...method(
    'forward',
    [i64(1, sequence), i32(1, sequence), f32(1, sequence, 512)],
    [f32(1, 768)],
    [
      constraint.equality(
        { paramSide: 'input', tensorIdx: 0, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 1, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 2, dimIdx: 1 }
      ),
    ]
  ),
  ...method('encode_vision', [f32(1, 630, 768), i64(1, 630, 2)], [f32(1, 70, 512), i32(1, 70)]),
  ...method('encode_audio', [f32(1, 1120, 128), i32(1, 1120)], [f32(1, 280, 512), i32(1, 280)]),
};

const hiddenSize = 512;
const embeddingSize = 768;
const imageToken = 258880;
const audioToken = 258881;
const videoToken = 258884;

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

function validRows(token: number, features: Float32Array, mask: Int32Array): MediaFeatures {
  'worklet';
  const rows = new Float32Array(features.length);
  let length = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) {
      const start = i * hiddenSize;
      rows.set(features.subarray(start, start + hiddenSize), length);
      length += hiddenSize;
    }
  }
  if (length === 0) {
    throw RnExecuTorchError('EXECUTION_FAILED', 'Gemma media encoder returned no valid features.');
  }
  return { token, rows: rows.subarray(0, length) };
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
      scope.track(tensor('float32', [1, 630, GEMMA_PATCH_WIDTH])),
      scope.track(tensor('int64', [1, 630, 2])),
      scope.track(tensor('float32', [1, 70, hiddenSize])),
      scope.track(tensor('int32', [1, 70])),
      scope.track(tensor('float32', [1, GEMMA_AUDIO_FRAMES, GEMMA_MEL_BINS])),
      scope.track(tensor('int32', [1, GEMMA_AUDIO_FRAMES])),
      scope.track(tensor('float32', [1, 280, hiddenSize])),
      scope.track(tensor('int32', [1, 280])),
      scope.track(tensor('float32', [1, embeddingSize])),
    ] as const;
    const [
      tPatches,
      tPositions,
      tVisionFeatures,
      tVisionMask,
      tMel,
      tAudioInputMask,
      tAudioFeatures,
      tAudioMask,
      tEmbedding,
    ] = tensors;
    const prepareAudio = createGemmaAudioPreprocessor();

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
              const { patches, positions } = prepareGemmaImage(frame);
              tPatches.setData(patches);
              tPositions.setData(positions);
              model.execute(
                'encode_vision',
                [tPatches, tPositions],
                [tVisionFeatures, tVisionMask]
              );
              const encoded = validRows(
                token,
                tVisionFeatures.getData(new Float32Array(tVisionFeatures.numel)),
                tVisionMask.getData(new Int32Array(tVisionMask.numel))
              );
              media.push(encoded);
              text += '<|image>' + marker.repeat(encoded.rows.length / hiddenSize) + '<image|>';
            }
            break;
          }
          case 'audio': {
            const { features, mask } = prepareAudio(part.samples);
            tMel.setData(features);
            tAudioInputMask.setData(mask);
            model.execute('encode_audio', [tMel, tAudioInputMask], [tAudioFeatures, tAudioMask]);
            const encoded = validRows(
              audioToken,
              tAudioFeatures.getData(new Float32Array(tAudioFeatures.numel)),
              tAudioMask.getData(new Int32Array(tAudioMask.numel))
            );
            media.push(encoded);
            text += '<|audio>' + '<|audio|>'.repeat(encoded.rows.length / hiddenSize) + '<audio|>';
            break;
          }
        }
      }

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
          throw RnExecuTorchError(
            'INVALID_ARGUMENT',
            'Gemma media token has no matching prompt part.'
          );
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
