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
 * Loads a text decision model and releases its resources on unmount or configuration change.
 * For imperative use, see {@link createD1DecisionMaker}.
 * @category Hooks
 * @param config Decision model configuration. See {@link DecisionModel}.
 * @param options Download and caching options.
 * @returns Loading status and the decision methods once the model is ready.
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
