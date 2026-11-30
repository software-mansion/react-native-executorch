/**
 * Semantic segmentation task pipeline with colormap mapping and output mask
 * rendering.
 */

import type { WorkletRuntime } from 'react-native-worklets';

import { tensor } from '../../../core/tensor';
import { loadModel, type ModelSource } from '../../../core/model';
import { validateSpec, method, f32, i32 } from '../../../core/schema';
import { wrapAsync } from '../../../core/runtime';

import type { ImageBuffer } from '../image';
import { createImagePreprocessor, type ImagePreprocessorOptions } from '../utils/imagePreprocessor';
import {
  toChannelsLast,
  normalize,
  resize,
  cvtColor,
  applyColormap,
  type InterpolationMethod,
} from '../ops/image';
import { sigmoid, argmax } from '../../math';
import { RnExecuTorchError } from '../../../core/error';
import { createResourceScope } from '../../../core/lifetime';

/**
 * Options for configuring a semantic segmenter preprocessor and label
 * vocabulary.
 * @category CV / Types
 */
export type SemanticSegmenterOptions<L> = Omit<ImagePreprocessorOptions, 'resizeMode'> & {
  /** Resize mode for input images. Must be `'stretch'`. */
  readonly resizeMode: 'stretch';
  /** Interpolation method used when resizing output masks back to input image dimensions. */
  readonly outInterpolation: InterpolationMethod;
  /** Array of class labels matching the model's output vocabulary. */
  readonly labels: readonly L[];
  /** Values returned by a single-channel model. Probabilities are in [0, 1]. Defaults to `'logits'`. */
  readonly binaryOutput?: 'logits' | 'probabilities';
};

/**
 * Model configuration required to instantiate a segmenter task runner.
 * @category CV / Types
 */
export type SemanticSegmenterModel<L> = {
  /** Model source: a local or remote path, program and data paths, or callback loaders. */
  readonly modelPath: ModelSource;
  /**
   * Image preprocessing, output mask interpolation, and label vocabulary.
   * `resizeMode` is fixed to `'stretch'`.
   * See {@link SemanticSegmenterOptions}.
   */
  readonly modelOpts: SemanticSegmenterOptions<L>;
};

/**
 * Maps each class label to its assigned RGBA color.
 * @category CV / Types
 */
export type ColorMap<L extends PropertyKey> = Record<L, [number, number, number, number]>;

/**
 * Result structure representing the output of a semantic segmentation task.
 * @category CV / Types
 */
export type SemanticSegmentationResult<L extends PropertyKey> = {
  /** Generated output RGBA image buffer containing the colored segmentation mask. */
  readonly buffer: ImageBuffer;
  /** Applied color map mapping each class label to its RGBA tuple. */
  readonly colormap?: ColorMap<L>;
};

/**
 * Semantic segmentation task runner.
 * @category CV / Types
 * @typeParam L The type representing the segmentation labels.
 */
export type SemanticSegmenter<L extends PropertyKey = string> = {
  /**
   * Releases all allocated native resources.
   */
  readonly dispose: () => void;

  /**
   * Runs semantic segmentation asynchronously.
   *
   * For models returning logits for all classes, this performs an argmax over
   * the class dimensions to identify the highest-probability class per pixel,
   * then maps each class index to an RGBA color from the colormap. The final
   * mapped colormap is returned in the result.
   *
   * For single-channel models, this applies sigmoid to logits or uses the
   * model's probabilities directly when `binaryOutput` is `'probabilities'`. It
   * scales the probabilities to grayscale (0-255) and returns an RGBA mask
   * with an undefined colormap.
   * @param input The input image buffer to segment.
   * @param colormap Optional partial color mapping overrides for labels
   * (applicable only for multi-class models). If not provided, a default
   * colormap is automatically generated with distinct, high-contrast colors
   * (with the first label defaulting to transparent). If a partial map is
   * provided, any labels omitted from it will default to being rendered as
   * fully transparent.
   * @returns A promise resolving to the segmentation result.
   * @throws {RnExecuTorchError} With code `RESOURCE_BUSY` if the model is in
   * use, or `RESOURCE_DISPOSED` if disposed.
   */
  readonly segment: (
    input: ImageBuffer,
    colormap?: Partial<ColorMap<L>>
  ) => Promise<SemanticSegmentationResult<L>>;

  /**
   * Synchronous version of {@link segment} to be executed directly on the
   * caller or worklet thread.
   */
  readonly segmentWorklet: (
    input: ImageBuffer,
    colormap?: Partial<ColorMap<L>>
  ) => SemanticSegmentationResult<L>;
};

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(255 * f(0)), Math.round(255 * f(8)), Math.round(255 * f(4))];
}

/**
 * Creates a semantic segmenter runner for executing local Semantic Segmentation
 * models.
 *
 * It validates the model inputs and outputs, asserts that the labels array
 * length matches the model's output vocabulary size, pre-allocates the
 * necessary static execution tensors, sets up an image preprocessor, and
 * registers clean disposal hooks to clear all native memory.
 * @category CV / Tasks
 * @typeParam L The type representing the segmentation labels.
 * @param config Segmenter task configuration containing path and options.
 * See {@link SemanticSegmenterModel}.
 * @param runtime Optional worklet runtime thread environment context.
 * @returns A promise resolving to the instantiated {@link SemanticSegmenter} runner.
 * @throws {RnExecuTorchError} With code `LOAD_FAILED` if model fails to load,
 * `SCHEMA_MISMATCH` if model schema does not match segmentation spec, or
 * `INVALID_ARGUMENT` if labels length does not match model output classes.
 */
export async function createSemanticSegmenter<L extends PropertyKey = string>(
  config: SemanticSegmenterModel<L>,
  runtime?: WorkletRuntime
): Promise<SemanticSegmenter<L>> {
  const scope = createResourceScope();
  const dispose = scope.dispose;

  try {
    const { modelPath, modelOpts } = config;
    const { binaryOutput = 'logits' } = modelOpts;
    const model = scope.track(await wrapAsync(loadModel, runtime)(modelPath));

    const { variant, dim, dims } = validateSpec(model.schema, {
      batched: method(
        'forward', // prettier-ignore
        [f32(1, 3, 'H', 'W')],
        [f32(1, 'K', 'H', 'W')]
      ),
      unbatched: method(
        'forward', // prettier-ignore
        [f32(3, 'H', 'W')],
        [f32('K', 'H', 'W')]
      ),
      // Models that run the argmax inside the graph return the class index per
      // pixel instead of a logit per class: (1,H,W) int32 rather than
      // (1,K,H,W) float32, which is 22.71 MB -> 1.08 MB on the 21-class models.
      // K cannot be read off the shape here, so it comes from the labels.
      batchedIndex: method(
        'forward', // prettier-ignore
        [f32(1, 3, 'H', 'W')],
        [i32(1, 'H', 'W')]
      ),
      unbatchedIndex: method(
        'forward', // prettier-ignore
        [f32(3, 'H', 'W')],
        [i32('H', 'W')]
      ),
    });

    // An index-map model has no K in its output shape, so the class count comes
    // from the labels the caller configured. The logit models keep reading it
    // off the shape, which also keeps the labels/classes guard meaningful.
    const returnsIndex = variant === 'batchedIndex' || variant === 'unbatchedIndex';
    const [H, W] = dims.constant('H', 'W');
    const nClasses = returnsIndex ? modelOpts.labels.length : dim('K', 'constant');
    const inpShape = {
      batched: [1, 3, H, W],
      unbatched: [3, H, W],
      batchedIndex: [1, 3, H, W],
      unbatchedIndex: [3, H, W],
    }[variant];
    const outShape = {
      batched: [1, nClasses, H, W],
      unbatched: [nClasses, H, W],
      batchedIndex: [1, H, W],
      unbatchedIndex: [H, W],
    }[variant];

    // Generate highly distinct, high-contrast colors, see:
    // https://martin.ankerl.com/2009/12/09/how-to-create-random-colors-programmatically/
    const defaultColormap = modelOpts.labels.map((_, i) => {
      if (i === 0) return [0, 0, 0, 0] as const;
      return [...hslToRgb((i * 137.5) % 360, 95, 50), 255] as const;
    });

    if (nClasses > 1 && modelOpts.labels.length !== nClasses) {
      throw RnExecuTorchError(
        'INVALID_ARGUMENT',
        `Model outputs ${nClasses} classes, but ${modelOpts.labels.length} labels were provided in the configuration.`
      );
    }

    const tensors = [
      tensor(returnsIndex ? 'int32' : 'float32', outShape),
      tensor('float32', [nClasses, H, W]),
      tensor('float32', [nClasses, H, W]),
      tensor('float32', [H, W, nClasses]),
      tensor(nClasses > 1 ? 'int32' : 'uint8', [H, W, 1]),
      tensor('uint8', [H, W, 4]),
    ] as const;

    tensors.forEach(scope.track);

    const [tOutput, tReshape, tSigmoid, tChanLast, tMask, tRgba] = tensors;
    const preprocessor = scope.track(createImagePreprocessor(modelOpts, inpShape));

    const segmentWorklet = (
      input: ImageBuffer,
      colormap?: Partial<ColorMap<L>>
    ): SemanticSegmentationResult<L> => {
      'worklet';
      const tInput = preprocessor.process(input);
      model.execute('forward', [tInput], [tOutput]);

      let returnColormap: ColorMap<L> | undefined;
      if (nClasses > 1) {
        if (colormap) {
          returnColormap = Object.fromEntries(
            modelOpts.labels.map((l) => [l, colormap[l] ?? [0, 0, 0, 0]])
          ) as ColorMap<L>;
        } else {
          returnColormap = Object.fromEntries(
            modelOpts.labels.map((l, i) => [l, defaultColormap[i]!])
          ) as ColorMap<L>;
        }

        const colormapData = modelOpts.labels.map((l) => returnColormap![l]);

        // An index-map model already did the argmax in the graph, so both the
        // transpose over H*W*K floats and the reduction are skipped and the
        // (1,H,W) indices go straight into the (H,W,1) the colormap wants.
        tOutput
          .copyTo(returnsIndex ? tMask : tReshape)
          .throughIf(!returnsIndex, toChannelsLast, tChanLast)
          .throughIf(!returnsIndex, argmax, tMask, -1)
          .through(applyColormap, tRgba, colormapData);
      } else {
        tOutput
          .copyTo(tReshape)
          .throughIf(binaryOutput === 'logits', sigmoid, tSigmoid)
          .through(toChannelsLast, tChanLast)
          .through(normalize, tMask, { alpha: 255.0 })
          .through(cvtColor, tRgba, 'GRAY2RGBA');
      }

      const data = new Uint8Array(input.width * input.height * 4);
      const tResize = tensor('uint8', [input.height, input.width, 4]);
      try {
        tRgba
          .through(resize, tResize, { mode: 'stretch', interpolation: modelOpts.outInterpolation })
          .getData(data);
      } finally {
        tResize.dispose();
      }

      return {
        buffer: { data, width: input.width, height: input.height, format: 'rgba', layout: 'hwc' },
        colormap: returnColormap,
      };
    };

    const segment = wrapAsync(segmentWorklet, runtime);

    return { segment, segmentWorklet, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
