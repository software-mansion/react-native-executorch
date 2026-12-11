import { useModel } from './useModel';
import { useResourceDownload, type ResourceOptions } from './useResourceDownload';
import {
  createNsfwClassifier,
  type NsfwClassifierModel,
} from '../extensions/cv/tasks/nsfwClassification';

/**
 * React hook to load and run an NSFW image classification model.
 *
 * This hook manages downloading (if remote URLs are provided) and loading the
 * model assets, compiling them, tracking download progress and load errors, and
 * releasing native memory when the component unmounts or the configuration
 * changes. The model must be a checkpoint fine-tuned for content moderation,
 * exported to `.pte` with its own preprocessing and label order in
 * `modelOpts` — the general-purpose ImageNet registry model has no NSFW
 * classes to aggregate.
 *
 * For imperative usage, see {@link createNsfwClassifier}.
 * @category Hooks
 * @param config The NSFW classification model configuration.
 * See {@link NsfwClassifierModel}.
 * @param options Load and caching options. See {@link ResourceOptions}.
 * @returns The same object as {@link NsfwClassifier} (without `dispose`),
 * combined with loading state, download progress, and labels.
 * @see {@link NsfwClassifier}
 */
export function useNsfwClassifier(config: NsfwClassifierModel, options?: ResourceOptions) {
  const { resource, downloadProgress, downloadError } = useResourceDownload(config, options);
  const { model, error } = useModel(createNsfwClassifier, resource);

  return {
    isReady: !!model,
    error: downloadError || error,
    downloadProgress,
    resource,
    labels: config.modelOpts.labels,
    classifyNsfw: model?.classifyNsfw,
    classifyNsfwWorklet: model?.classifyNsfwWorklet,
  };
}
