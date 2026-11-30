/**
 * Low-level ExecuTorch LLM runner types and factory.
 *
 * The runner drives a compiled `.pte` model through its prefill and decode loop
 * in TypeScript, on top of `loadModel`, `loadTokenizer` and the native `sample`
 * kernel.
 */

import { type WorkletRuntime } from 'react-native-worklets';

import type { Tensor } from '../../core/tensor';
import { wrapAsync } from '../../core/runtime';
import { loadModel, type ModelSource } from '../../core/model';
import { RnExecuTorchError } from '../../core/error';
import { createResourceScope } from '../../core/lifetime';
import { validateSpec } from '../../core/schema';

import { loadTokenizer } from '../nlp';

import type { SamplingConfig, SamplingConstraintsCallback } from './sampler';
import type { JsonSchemaConstraints } from './utils/jsonSchemaConstraints';
import { createLLMTextRunner, LLM_TEXT_SPEC } from './runners/llmTextRunner';
import {
  createLLMMultimodalRunner,
  LLM_AUDIO_SPEC,
  LLM_VISION_SPEC,
} from './runners/llmMultimodalRunner';
import { createLLMGemmaRunner, LLM_GEMMA_SPEC } from './runners/llmGemmaRunner';

/**
 * Configuration options for LLM text generation.
 * @category LLM / Types
 */
export type LLMGenerationConfig = Omit<SamplingConfig, 'constraints'> & {
  /** Per-token callback or prepared JSON Schema constraints for this generation. */
  readonly constraints?: SamplingConstraintsCallback | JsonSchemaConstraints;
  /** Sets `enable_thinking` in supported chat templates; ignored by raw runners. */
  readonly enableThinking?: boolean;
  /** Whether to ignore EOS tokens during generation. */
  readonly ignoreEos?: boolean;
  /** Maximum number of new tokens to generate. */
  readonly maxNewTokens?: number;
  /** Maximum tokens per decoder prefill call. Defaults to the model's maximum sequence length. */
  readonly prefillLen?: number;
};

/**
 * Execution and performance statistics for a prefill phase.
 * @category LLM / Types
 */
export type LLMPrefillStats = {
  /** Number of tokens processed during prefill. */
  readonly numTokens: number;
  /** Duration in milliseconds spent in prefill. */
  readonly durationMs: number;
  /** Prefill throughput in tokens per second. */
  readonly tokensPerSecond: number;
};

/**
 * Execution and performance statistics for a generation call.
 * @category LLM / Types
 */
export type LLMGenerationStats = {
  /** Number of newly generated tokens. */
  readonly numTokens: number;
  /** Duration in milliseconds spent in decode generation. */
  readonly durationMs: number;
  /** Generation throughput in tokens per second. */
  readonly tokensPerSecond: number;
  /** Performance statistics of the prefill phase. */
  readonly prefill: LLMPrefillStats;
};

/**
 * Low-level non-text media input tensor payloads.
 * @category LLM / Types
 */
export type MediaInput =
  | { readonly kind: 'image'; readonly image: Tensor }
  | { readonly kind: 'audio'; readonly audio: Tensor };

/**
 * Supported non-text input modality keys (e.g. `'image'`, `'audio'`).
 * @category LLM / Types
 */
export type Modality = MediaInput['kind'];

/**
 * Text or interleaved multimodal prompt input for a low-level LLM runner.
 * @category LLM / Types
 */
export type Prompt = string | readonly (string | MediaInput)[];

/**
 * Current KV cache state and capacity metrics for an LLM runner.
 * @category LLM / Types
 */
export type LLMKVCacheState = {
  /** Current token position index / number of occupied tokens in the KV cache. */
  readonly pos: number;
  /** Maximum token capacity (context window) supported by the model. */
  readonly maxContextLen: number;
  /** Remaining token capacity before the context window is full. */
  readonly remainingTokens: number;
  /** Fraction of the context window currently occupied (0.0 to 1.0). */
  readonly usageRatio: number;
};

/**
 * Handle to an ExecuTorch LLM runner.
 *
 * A runner owns a loaded model and its tokenizer, and tracks the KV cache
 * position across calls, so successive `prefill` and `generate` calls continue
 * the same sequence until it is `reset`. Obtain one via {@link createLLMRunner}.
 * @category LLM / Types
 */
export type LLMRunner = {
  /** Path to the local model file. Undefined for callback sources. */
  readonly modelPath?: string;
  /** Path to the local tokenizer configuration file. */
  readonly tokenizerPath: string;
  /** List of supported non-text input modalities for this runner (e.g. `['image']`). */
  readonly modalities: readonly Modality[];

  /**
   * Releases all allocated native resources.
   */
  dispose(): void;

  /**
   * Interrupts and stops any active generation call on this runner.
   */
  stop(): void;

  /**
   * Resets the runner KV cache. If `targetPos` is provided, sets the KV cache
   * start position to `targetPos`. Otherwise resets to 0.
   * @param targetPos Optional token position index to reset to.
   */
  reset(targetPos?: number): void;

  /**
   * Returns current KV cache occupancy and total context capacity metrics.
   */
  getKVCacheState(): LLMKVCacheState;

  /**
   * Prefills the runner with a prompt to build up the KV cache.
   * @param prompt The prefill text or multimodal prompt.
   * @param options Optional prefill chunk size.
   * @returns Prefill performance statistics.
   */
  prefill(prompt: Prompt, options?: Pick<LLMGenerationConfig, 'prefillLen'>): LLMPrefillStats;

  /**
   * Generates text continuation from a prompt.
   * @param prompt The text or multimodal prompt to generate continuation for.
   * @param config Generation configuration options.
   * @param onToken Callback function triggered whenever a new token is generated.
   * @returns Generation performance statistics.
   */
  generate(
    prompt: Prompt,
    config?: LLMGenerationConfig,
    onToken?: (token: string) => void
  ): LLMGenerationStats;
};

/**
 * Creates an ExecuTorch LLM runner instance.
 *
 * Loads the model and its tokenizer, validates the model's exported methods
 * against the supported runner specs, and returns the matching runner.
 * @category LLM / Functions
 * @param modelPath Local program path, program with external data paths, or
 * initialization-only callback readers. See {@link ModelSource}.
 * @param tokenizerPath Path to the local tokenizer file (e.g. `tokenizer.json`).
 * @param modalities List of supported input non-text modalities (e.g.
 * `['image']`). When omitted, defaults to text-only.
 * @param runtime Optional worklet runtime thread on which to load the model and
 * tokenizer.
 * @returns A promise resolving to the {@link LLMRunner} instance.
 */
export async function createLLMRunner(
  modelPath: ModelSource,
  tokenizerPath: string,
  modalities?: readonly Modality[],
  runtime?: WorkletRuntime
): Promise<LLMRunner> {
  const scope = createResourceScope();
  try {
    const model = scope.track(await wrapAsync(loadModel, runtime)(modelPath));
    const tokenizer = scope.track(await wrapAsync(loadTokenizer, runtime)(tokenizerPath));

    const { variant } = validateSpec(model.schema, {
      text: LLM_TEXT_SPEC,
      vision: LLM_VISION_SPEC,
      audio: LLM_AUDIO_SPEC,
      gemma: LLM_GEMMA_SPEC,
    });

    switch (variant) {
      case 'text':
        return createLLMTextRunner(model, tokenizer, modalities);
      case 'vision':
      case 'audio':
        return createLLMMultimodalRunner(model, tokenizer, modalities);
      case 'gemma':
        return createLLMGemmaRunner(model, tokenizer, modalities);
      default:
        throw RnExecuTorchError('LOAD_FAILED', `llmRunner: unrecognized variant ${variant}`);
    }
  } catch (e) {
    scope.dispose();
    throw e;
  }
}
