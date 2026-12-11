import {
  createGemmaEmbedder,
  type GemmaEmbedderModel,
} from '../extensions/nlp/tasks/gemmaEmbedding';

import { useModel } from './useModel';
import { useResourceDownload, type ResourceOptions } from './useResourceDownload';

/**
 * Loads a fused EmbeddingGemma 2 model for text, image, audio, or mixed prompts.
 * @category Hooks
 * @param config The fused model and tokenizer sources.
 * @param options Resource download and caching options.
 * @returns Model readiness, download status, and embedding functions.
 */
export function useGemmaEmbedder(config: GemmaEmbedderModel, options?: ResourceOptions) {
  const { resource, downloadProgress, downloadError } = useResourceDownload(config, options);
  const { model, error } = useModel(createGemmaEmbedder, resource);

  return {
    isReady: !!model,
    error: downloadError || error,
    downloadProgress,
    resource,
    embed: model?.embed,
    embedWorklet: model?.embedWorklet,
  };
}
