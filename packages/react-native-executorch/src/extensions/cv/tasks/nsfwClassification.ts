/**
 * NSFW image classification task pipeline.
 *
 * A fine-tuned NSFW checkpoint is an ordinary image classifier — image in,
 * logits for a handful of content classes out — so this pipeline composes
 * {@link createClassifier} rather than re-deriving its preprocessing, schema
 * validation and softmax. What it adds is the step a moderation caller
 * actually needs: the per-class probabilities are folded into one NSFW
 * probability (the mass on the sexual classes) and compared against a
 * threshold, instead of reporting whichever single class won a plurality.
 *
 * The general-purpose registry model cannot do this job: EfficientNetV2-S is
 * trained on ImageNet-1k, whose vocabulary has no NSFW classes, so its most
 * confident answer on an explicit image is still a dog breed or a garment.
 * NSFW accuracy comes from the checkpoint, not the pipeline — pass a `.pte`
 * exported from a model fine-tuned for content moderation, with `modelOpts`
 * matching that export's preprocessing and label order.
 */

import type { WorkletRuntime } from 'react-native-worklets';

import { RnExecuTorchError } from '../../../core/error';
import { wrapAsync } from '../../../core/runtime';
import type { NsfwLabel } from '../../../constants';
import type { ImageBuffer } from '../image';
import { createClassifier, type Classification, type ClassifierModel } from './classification';

/**
 * Label names that count as NSFW content, across the vocabularies the common
 * open checkpoints use: the canonical five-class taxonomy
 * (`drawings`/`hentai`/`neutral`/`porn`/`sexy`, see {@link NSFW_LABELS}) and
 * the binary heads (`normal`/`nsfw`) that collapse it.
 * @category CV / Constants
 */
const NSFW_CLASS_LABELS: ReadonlySet<string> = new Set(['hentai', 'porn', 'sexy', 'nsfw']);

/** Label names that count as safe-for-work content. See {@link NSFW_CLASS_LABELS}. */
const SAFE_CLASS_LABELS: ReadonlySet<string> = new Set([
  'drawings',
  'drawing',
  'neutral',
  'normal',
  'safe',
]);

/**
 * Every label an NSFW export may carry: the canonical {@link NSFW_LABELS}
 * plus the singular/binary spellings other checkpoints use (`drawing`,
 * `normal`, `safe`, `nsfw`).
 * @category CV / Types
 */
export type NsfwModelLabel = NsfwLabel | 'drawing' | 'normal' | 'safe' | 'nsfw';

/**
 * Model configuration required to instantiate an NSFW classifier. Same shape
 * as {@link ClassifierModel}; `labels` must be the exporting checkpoint's own
 * output order, drawn from {@link NsfwModelLabel}.
 * @category CV / Types
 */
export type NsfwClassifierModel = ClassifierModel<NsfwModelLabel>;

/**
 * Options for one NSFW classification call.
 * @category CV / Types
 */
export type ClassifyNsfwOptions = {
  /**
   * Minimum aggregated NSFW probability (0.0–1.0) for `isNsfw` to be true.
   * Defaults to 0.5. Lower it to flag borderline content more aggressively,
   * raise it to only flag images the model is confident about.
   */
  readonly threshold?: number;
};

/** Default {@link ClassifyNsfwOptions.threshold}. */
const DEFAULT_THRESHOLD = 0.5;

/**
 * Result of classifying one image for NSFW content.
 * @category CV / Types
 */
export type NsfwClassification = {
  /** Top-scoring class label, from the export's own vocabulary. */
  readonly label: NsfwModelLabel;
  /** Confidence of the top-scoring class (between 0.0 and 1.0). */
  readonly confidence: number;
  /**
   * Aggregated probability that the image is NSFW: the softmax mass on the
   * `hentai`, `porn`, `sexy` (and binary `nsfw`) classes.
   */
  readonly nsfwConfidence: number;
  /** Whether `nsfwConfidence` reached the call's threshold. */
  readonly isNsfw: boolean;
  /** Every class, sorted by descending confidence. */
  readonly classifications: Classification<NsfwModelLabel>[];
};

/**
 * NSFW image classification task runner.
 * @category CV / Types
 */
export type NsfwClassifier = {
  /**
   * Releases all allocated native resources.
   */
  readonly dispose: () => void;

  /**
   * Performs asynchronous NSFW classification on the given input image.
   * @param input The input image buffer.
   * @param options Configuration options for classification.
   * See {@link ClassifyNsfwOptions}.
   * @returns A promise resolving to the aggregated {@link NsfwClassification}.
   * @throws {RnExecuTorchError} With code `INVALID_ARGUMENT` if `threshold`
   * is outside 0.0–1.0, `RESOURCE_BUSY` if the model is in use, or
   * `RESOURCE_DISPOSED` if disposed.
   */
  readonly classifyNsfw: (
    input: ImageBuffer,
    options?: ClassifyNsfwOptions
  ) => Promise<NsfwClassification>;

  /**
   * Synchronous version of {@link classifyNsfw} to be executed directly on the
   * caller or worklet thread.
   */
  readonly classifyNsfwWorklet: (
    input: ImageBuffer,
    options?: ClassifyNsfwOptions
  ) => NsfwClassification;
};

/**
 * Rejects a label vocabulary the NSFW aggregation cannot interpret. Runs
 * before the model loads, so a general-purpose ImageNet checkpoint pointed
 * here fails on its labels rather than silently producing meaningless
 * `nsfwConfidence` values.
 * @param labels The exporting checkpoint's label order.
 * @throws {RnExecuTorchError} With code `INVALID_ARGUMENT` if a label appears
 * twice, is not a recognized NSFW/safe class name, or the vocabulary has no
 * NSFW class or no safe class.
 */
function validateNsfwLabels(labels: readonly NsfwModelLabel[]): void {
  const seen = new Set<string>();
  let hasNsfw = false;
  let hasSafe = false;
  for (const label of labels) {
    if (seen.has(label)) {
      throw RnExecuTorchError(
        'INVALID_ARGUMENT',
        `NSFW classifier labels contain a duplicate: '${label}'.`
      );
    }
    seen.add(label);
    if (NSFW_CLASS_LABELS.has(label)) hasNsfw = true;
    else if (SAFE_CLASS_LABELS.has(label)) hasSafe = true;
    else {
      throw RnExecuTorchError(
        'INVALID_ARGUMENT',
        `NSFW classifier label '${label}' is not a recognized NSFW or safe class. ` +
          `Expected a vocabulary such as ${JSON.stringify(['drawings', 'hentai', 'neutral', 'porn', 'sexy'])} ` +
          `(NSFW_LABELS) or ['normal', 'nsfw'], in the exporting model's output order.`
      );
    }
  }
  if (!hasNsfw || !hasSafe) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      `NSFW classifier labels (${JSON.stringify(labels)}) must contain at least one NSFW class ` +
        `(${[...NSFW_CLASS_LABELS].join(', ')}) and one safe class (${[...SAFE_CLASS_LABELS].join(', ')}).`
    );
  }
}

/**
 * Whether a class label counts toward the aggregated NSFW probability.
 * @param label The class label to test.
 * @returns True for the sexual classes of every supported vocabulary.
 */
function isNsfwLabel(label: NsfwModelLabel): boolean {
  'worklet';
  return label === 'hentai' || label === 'porn' || label === 'sexy' || label === 'nsfw';
}

/**
 * Folds per-class probabilities into one {@link NsfwClassification}.
 * @param classifications Every class, sorted by descending confidence.
 * @param threshold The resolved NSFW threshold for this call.
 * @returns The aggregated classification.
 */
function toNsfwClassification(
  classifications: Classification<NsfwModelLabel>[],
  threshold: number
): NsfwClassification {
  'worklet';
  let nsfwConfidence = 0;
  for (const { label, confidence } of classifications) {
    if (isNsfwLabel(label)) nsfwConfidence += confidence;
  }
  const top = classifications[0]!;
  return {
    label: top.label,
    confidence: top.confidence,
    nsfwConfidence,
    isNsfw: nsfwConfidence >= threshold,
    classifications,
  };
}

/**
 * Creates an NSFW classifier runner for a `.pte` exported from a checkpoint
 * fine-tuned for content moderation.
 *
 * The model's output dimension must match `modelOpts.labels` (enforced by
 * {@link createClassifier}), and every label must be a recognized NSFW or
 * safe class name — see {@link NsfwModelLabel} — so an ImageNet classifier
 * cannot be passed by mistake.
 * @category CV / Tasks
 * @param config Classifier task configuration containing path and options.
 * See {@link NsfwClassifierModel}.
 * @param runtime Optional worklet runtime thread on which to run the model
 * execution.
 * @returns A promise resolving to the instantiated {@link NsfwClassifier}
 * runner.
 * @throws {RnExecuTorchError} With code `LOAD_FAILED` if model fails to load,
 * `SCHEMA_MISMATCH` if model schema does not match classification spec,
 * `INVALID_ARGUMENT` if the labels are not an NSFW vocabulary or their
 * length does not match the model output classes.
 */
export async function createNsfwClassifier(
  config: NsfwClassifierModel,
  runtime?: WorkletRuntime
): Promise<NsfwClassifier> {
  validateNsfwLabels(config.modelOpts.labels);
  const classifier = await createClassifier(config, runtime);
  const { classifyWorklet, dispose } = classifier;

  const classifyNsfwWorklet = (
    input: ImageBuffer,
    options?: ClassifyNsfwOptions
  ): NsfwClassification => {
    'worklet';
    const threshold = options?.threshold ?? DEFAULT_THRESHOLD;
    if (threshold < 0 || threshold > 1) {
      throw RnExecuTorchError(
        'INVALID_ARGUMENT',
        `NSFW classifier threshold option must be between 0 and 1, got ${threshold}`
      );
    }
    return toNsfwClassification(classifyWorklet(input), threshold);
  };

  const classifyNsfw = wrapAsync(classifyNsfwWorklet, runtime);

  return { classifyNsfw, classifyNsfwWorklet, dispose };
}
