import { useModel } from './useModel';
import { useResourceDownload, type ResourceOptions } from './useResourceDownload';
import { createDecisionMaker, type DecisionModel } from '../extensions/nlp/tasks/decisionMaking';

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
