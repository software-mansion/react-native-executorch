import { RnExecuTorchError } from '../../../core/error';
import type { LLMGenerationConfig } from '../llmRunner';
import type { SamplingConstraintsCallback } from '../sampler';

// Allocate schema state once per generation, before the first model call.
export function generationConstraints(
  config: LLMGenerationConfig | undefined,
  eosIds: readonly number[]
): SamplingConstraintsCallback | undefined {
  'worklet';
  const constraints = config?.constraints;

  if (!constraints || typeof constraints === 'function') return constraints;
  if (config?.ignoreEos) {
    throw RnExecuTorchError('INVALID_ARGUMENT', 'Structured generation requires EOS handling.');
  }

  return constraints.createCallback(eosIds);
}
