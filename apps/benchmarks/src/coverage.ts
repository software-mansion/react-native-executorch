import { driverFor } from './drivers';
import { REGISTRY_VARIANTS, UNRECOGNIZED_NODES } from './registry';

/** A published model the suites never run. */
export interface UncoveredModel {
  /** Case id for a variant, dotted registry path otherwise. */
  readonly id: string;
  readonly reason: string;
}

/**
 * Lists every published variant the benchmark suites cannot run: a variant
 * whose task (or model family) has no driver, and model files under a backend
 * key the registry does not recognize. Neither shows up as a failure in a run,
 * so without this check they go untested.
 * @returns The uncovered models, in registry order.
 */
export function uncoveredModels(): UncoveredModel[] {
  return [
    ...REGISTRY_VARIANTS.filter((variant) => !driverFor(variant)).map((variant) => ({
      id: variant.id,
      reason: `no driver for task ${variant.task}`,
    })),
    ...UNRECOGNIZED_NODES.map((node) => ({
      id: node.registryPath,
      reason: 'backend key not recognized',
    })),
  ];
}
