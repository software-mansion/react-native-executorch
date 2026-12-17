import { useModel } from './useModel';
import { useResourceDownload, type ResourceOptions } from './useResourceDownload';
import { createDecisionTask, type DecisionModel } from '../extensions/nlp/tasks/decision';

export function useDecisionTask(config: DecisionModel, options?: ResourceOptions) {
  const { resource, downloadProgress, downloadError } = useResourceDownload(config, options);
  const { model, error } = useModel(createDecisionTask, resource);

  return {
    isReady: !!model,
    error: downloadError || error,
    downloadProgress,
    resource,
    decide: model?.decide,
    decideWorklet: model?.decideWorklet,
  };
}
