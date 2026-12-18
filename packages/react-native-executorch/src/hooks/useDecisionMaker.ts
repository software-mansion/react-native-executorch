import { useModel } from './useModel';
import { useResourceDownload, type ResourceOptions } from './useResourceDownload';
import {
  createD1DecisionMaker,
  type D1DecisionModel,
} from '../extensions/nlp/tasks/d1DecisionMaking';

/**
 * Configuration accepted by the decision-making hook.
 * @category NLP / Types
 */
export type DecisionModel = D1DecisionModel;

/**
 * React hook to load and run a decision model over text, images or audio.
 *
 * This hook downloads the model and tokenizer when given remote URLs, loads
 * both assets, tracks download progress and load errors, and releases native
 * memory when the component unmounts or the configuration changes.
 *
 * For imperative usage, see {@link createD1DecisionMaker}.
 * @category Hooks
 * @param config The decision model configuration. See {@link DecisionModel}.
 * @param options Load and caching options. See {@link ResourceOptions}.
 * @returns Loading state, download progress, resolved resources and the
 * inference methods of {@link DecisionMaker}. Both methods are `undefined`
 * until the model is ready.
 * @see {@link DecisionMaker}
 */
export function useDecisionMaker(config: DecisionModel, options?: ResourceOptions) {
  const { resource, downloadProgress, downloadError } = useResourceDownload(config, options);
  const { model, error } = useModel(createD1DecisionMaker, resource);

  return {
    isReady: !!model,
    error: downloadError || error,
    downloadProgress,
    resource,
    decide: model?.decide,
    decideWorklet: model?.decideWorklet,
  };
}
