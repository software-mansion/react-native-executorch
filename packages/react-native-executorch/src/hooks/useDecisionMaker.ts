import { useModel } from './useModel';
import { useResourceDownload, type ResourceOptions } from './useResourceDownload';
import { createDecisionMaker, type DecisionModel } from '../extensions/nlp/tasks/decisionMaking';

/**
 * Loads a text decision model and releases its resources on unmount or configuration change.
 * For imperative use, see {@link createDecisionMaker}.
 * @category Hooks
 * @param config D1 model and tokenizer sources.
 * @param options Download and caching options.
 * @returns Loading status and the decision methods once the model is ready.
 */
export function useDecisionMaker(config: DecisionModel, options?: ResourceOptions) {
  const { resource, downloadProgress, downloadError } = useResourceDownload(config, options);
  const { model, error } = useModel(createDecisionMaker, resource);

  return {
    isReady: !!model,
    error: downloadError || error,
    downloadProgress,
    resource,
    decide: model?.decide,
    decideWorklet: model?.decideWorklet,
  };
}
