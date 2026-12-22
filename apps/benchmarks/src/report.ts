/**
 * Result shapes and the two channels results leave the device by.
 *
 * Getting numbers off a phone is the awkward part of on-device benchmarking:
 * `adb logcat` works for Android, `xcrun simctl` only for the iOS Simulator, and
 * a physical iPhone has no equivalent that does not involve Console.app. So the
 * harness writes to both channels — a line-prefixed console log a human can read
 * straight from Metro, and an HTTP POST to the collector in
 * `scripts/run-benchmarks.mjs`, which works identically on a simulator, an
 * emulator and real hardware over `adb reverse` or the LAN.
 *
 * One measurement is one POST. A whole-estate run takes many hours, and a
 * report assembled only at the end would lose all of it to a crash on the last
 * case; the collector appends each measurement to a JSONL file as it lands, and
 * a resumed run skips what that file already holds.
 */

import type { BenchDeviceInfo, BenchThermalState } from '../modules/bench-probe';
import type { GateResult } from './gate';
import type { ThermalPeak } from './thermalWatch';
import type { Stats } from './stats';
import { config } from './config';
import { INPUT_SPEC_VERSION } from './inputs';
import { QUALITY_SPEC_VERSION } from './quality';

/** Prefix that makes result lines greppable in a log stream. */
export const LOG_PREFIX = 'RNE_BENCH';

const SINK_ATTEMPTS = 3;
const SINK_RETRY_DELAY_MS = 500;

/** How far through the suite a measurement was taken. */
export interface Progress {
  /** 1-based index of this case among the cases that will run. */
  readonly caseIndex: number;
  /** How many cases will run. */
  readonly caseCount: number;
  /** 1-based repeat of this case. */
  readonly repeat: number;
  /** How many repeats each case gets. */
  readonly repeats: number;
}

/** One measurement: one case, one repeat. */
export interface CaseResult {
  readonly id: string;
  readonly task: string;
  /** Full dotted registry path, e.g. `objectDetection.RFDETR_NANO.XNNPACK_FP32`. */
  readonly model: string;
  readonly backend: string;
  readonly precision: string;
  /** Total download size of this variant in bytes. */
  readonly bytes: number;
  readonly status: 'ok' | 'error' | 'skipped';
  /** Failure or skip detail. Present when `status` is not `ok`. */
  readonly error?: string;
  readonly note?: string;
  /** Whether timings came from the worklet runtime or the RN thread. */
  readonly mode: 'worklet' | 'async';
  readonly progress: Progress;
  /** Milliseconds spent resolving remote model files. 0 when fully cached. */
  readonly downloadMs: number;
  /** Median of {@link CaseResult.taskLoad}, kept for readability of the report. */
  readonly taskLoadMs: number;
  /** The task pipeline's `create` timings across repeated load/dispose cycles. */
  readonly taskLoad?: Stats;
  /** End-to-end pipeline timings: preprocessing, execute, and post-processing. */
  readonly pipeline?: Stats;
  /** Workload size the pipeline reported. See `TimedRun.units`. */
  /**
   * ExecuTorch time measured inside the pipeline pass, per iteration.
   *
   * Covers the same work the pipeline row does: the shapes the pipeline fed
   * and the number of calls it made. That is what makes an execute share
   * meaningful for a model with a dynamic dimension.
   */
  readonly execution?: {
    readonly perIteration: Readonly<
      Record<string, { readonly count: number; readonly ms: number }>
    >;
    readonly totalMs: number;
  };
  readonly units?: number;
  /** Per-task extras, e.g. an LLM's time to first token. */
  readonly detail?: Record<string, number>;
  /** Prefill at fixed prompt lengths, for drivers that sweep it (LLMs). */
  readonly prefill?: Record<string, { readonly tokens: number; readonly ms: Stats }>;
  /**
   * The output on real inputs, first repeat only. `kind` says how
   * `scripts/compare-quality.mjs` scores it; see `src/quality.ts`.
   */
  readonly quality?: { readonly v: number; readonly kind: string } & Record<string, unknown>;
  /** What the thermal gate did before this measurement. */
  readonly gate?: GateResult;
  /**
   * Thermal state when this measurement's timings were taken. A case measured
   * while the device was throttling is not comparable with one measured cool.
   */
  readonly thermal?: BenchThermalState;
  /**
   * The worst thermal state seen while this measurement ran, rather than the
   * one left at the end.
   *
   * The end-of-case reading recovers: `smollm2-1.7b` entered its window at
   * 36.6 C, reached `severe` at 41.5 C partway through, and finished looking
   * unremarkable while its iterations ranged from 2.6 s to 7.3 s.
   */
  readonly thermalPeak?: ThermalPeak;
  /**
   * Whether every iteration of this measurement began at or below the run's
   * ceiling.
   *
   * The ceiling governs where an iteration starts. Where it ends is not in the
   * harness's gift: a second of all-core decode heats the phone several
   * degrees, so an LLM iteration crosses the ceiling while it runs however cold
   * it began. False therefore means a hold gave up and a measurement started
   * hot, which does invalidate it. See {@link thermalPeak} for how hot the pass
   * actually got.
   */
  readonly thermalValid?: boolean;
  /** How many holds gave up on the ceiling rather than reaching it. */
  readonly holdsTimedOut?: number;
  /** Milliseconds spent held between iterations waiting for the device to cool. */
  readonly coolingMs?: number;
  readonly memory?: {
    /** Footprint before the model was loaded, in MB. */
    readonly baselineMb: number;
    /** Footprint once the pipeline was ready, in MB. */
    readonly loadedMb: number;
    /** Peak footprint observed during the sampled inference pass, in MB. */
    readonly peakMb: number;
    /** Footprint after `dispose`, in MB. Should return near the baseline. */
    readonly disposedMb: number;
  };
}

/** The settings a run was taken under. Two runs are compared against these. */
export interface RunSettings {
  readonly suite: string;
  readonly workload?: 'llm-rewind' | 'quality-only';
  readonly iterations: number;
  readonly warmup: number;
  readonly memoryIterations: number;
  readonly loadIterations: number;
  readonly repeats: number;
  readonly maxTempC: number;
  readonly maxBytes: number;
  /** Published URLs swapped for local builds. Empty for a registry run. */
  readonly urlMap: Readonly<Record<string, string>>;
  /** `QUALITY_SPEC_VERSION` when quality is checked, absent with `--no-quality`. */
  readonly quality?: number;
}

/**
 * The settings of this run, as configured.
 * @returns The settings recorded with the plan and with the final report.
 */
export function runSettings(): RunSettings {
  return {
    suite: config.only.length > 0 ? config.only.join(',') : config.suite,
    ...(config.suite === 'llm-rewind' ? { workload: 'llm-rewind' } : {}),
    ...(config.qualityOnly ? { workload: 'quality-only' as const } : {}),
    iterations: config.iterations,
    warmup: config.warmup,
    memoryIterations: config.memoryIterations,
    loadIterations: config.loadIterations,
    repeats: config.repeats,
    maxTempC: config.maxTempC,
    maxBytes: config.maxBytes,
    urlMap: config.urlMap,
    ...(config.measureQuality ? { quality: QUALITY_SPEC_VERSION } : {}),
  };
}

export interface RunReport {
  /**
   * Report schema version. Bumped when a field's meaning changes.
   *
   * 2 added `taskLoad`: version 1 timed each load exactly
   * once, and a single sample of a load is not stable enough to compare.
   * 3 made a result one measurement rather than one case, adding `progress`,
   * `gate` and `inputSpecVersion`, and moved case selection onto the generated
   * registry variant list.
   */
  readonly schemaVersion: 3;
  /** Label identifying the build under test, e.g. `et-1.4.1`. */
  readonly label: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly platform: string;
  readonly device: BenchDeviceInfo;
  /**
   * Version of `src/inputs.ts`. Two devices are comparable only if they fed the
   * models the same bytes; the comparator refuses to diff across a change here.
   */
  readonly inputSpecVersion: number;
  /** Thermal state at the start and end of the whole run. */
  readonly thermal?: { readonly start: BenchThermalState; readonly end: BenchThermalState };
  /**
   * Whether the driver pinned the CPU to a fixed clock for this run (Android
   * fixed-performance mode). A pinned run and an unpinned one execute at
   * different frequencies, so their timings are not comparable.
   */
  readonly clocksPinned?: boolean;
  readonly settings: RunSettings;
  /** Variants deliberately not run, with the reason. */
  readonly skipped: readonly { readonly id: string; readonly reason: string }[];
  readonly cases: readonly CaseResult[];
}

/**
 * Whether the sink has ever accepted a POST in this run.
 *
 * Distinguishes "no collector, results shown on screen only" from "collector
 * configured but unreachable", which silently discards the whole run.
 */
let sinkEverSucceeded = false;

const post = async (path: string, body: unknown): Promise<void> => {
  if (!config.sink) return;

  // Retried because the channel is genuinely flaky: on Android the collector is
  // reached through an `adb reverse` tunnel, and that tunnel has been seen to
  // drop partway through a long suite. A single attempt turns a few seconds of
  // lost connectivity into a permanently missing measurement.
  for (let attempt = 0; attempt < SINK_ATTEMPTS; attempt++) {
    try {
      await fetch(`${config.sink}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      sinkEverSucceeded = true;
      return;
    } catch (error) {
      if (attempt === SINK_ATTEMPTS - 1) {
        // A configured sink that has NEVER accepted a POST is a broken run, not
        // a flaky one: every measurement is being computed and thrown away,
        // and the only place they exist is this screen. Fail loudly instead.
        //
        // A sink that worked and then dropped is the flaky case the retry above
        // is for; that one still degrades to a warning, because the final
        // report re-sends every measurement.
        console.warn(`${LOG_PREFIX}_SINK_ERROR ${String(error)}`);
        if (!sinkEverSucceeded) {
          throw new Error(
            `sink ${config.sink} has not accepted a single result (${String(error)}). ` +
              'Every measurement so far has been discarded. Start the collector and rerun.'
          );
        }
        return;
      }
      await new Promise((settle) => setTimeout(settle, SINK_RETRY_DELAY_MS * (attempt + 1)));
    }
  }
};

/**
 * Announces the plan before any work starts.
 * @param plan The cases about to run, the repeats each gets, the variants
 * skipped, and the device, so the collector can name its output file before the
 * first measurement rather than after the last.
 */
export async function reportStart(plan: {
  readonly cases: readonly string[];
  readonly repeats: number;
  readonly skipped: readonly { readonly id: string; readonly reason: string }[];
  /** Cases whose driver writes a quality summary, so a resume can backfill them. */
  readonly qualityCases: readonly string[];
  readonly device: BenchDeviceInfo;
  readonly platform: string;
}): Promise<void> {
  const body = {
    label: config.label,
    inputSpecVersion: INPUT_SPEC_VERSION,
    settings: runSettings(),
    ...plan,
  };
  console.log(`${LOG_PREFIX}_BEGIN ${JSON.stringify(body)}`);
  await post('/begin', body);
}

/**
 * Tells the collector what is running, so it can attribute a crash to the
 * case that caused it. Best effort: a lost phase costs only that attribution.
 * @param caseId The case being worked on.
 * @param phase What it is doing, e.g. `download` or `inference`.
 * @param progress Where the case sits in the run.
 */
export function reportPhase(caseId: string, phase: string, progress: Progress): void {
  if (!config.sink) return;
  fetch(`${config.sink}/phase`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caseId, phase, repeat: progress.repeat }),
  }).catch(() => {});
}

/**
 * Emits one measurement as soon as it is available.
 * @param result The finished measurement.
 */
export async function reportCase(result: CaseResult): Promise<void> {
  console.log(`${LOG_PREFIX}_CASE ${JSON.stringify(result)}`);
  await post('/case', result);
}

/**
 * Emits the complete report.
 * @param report The finished run.
 */
export async function reportEnd(report: RunReport): Promise<void> {
  console.log(`${LOG_PREFIX}_END ${JSON.stringify(report)}`);
  await post('/end', report);
}

/**
 * Asks the collector which measurements it already holds, so a resumed run
 * does not repeat them.
 * @returns Keys of the form `<caseId>#<repeat>`, or an empty set when there is
 * no collector or it cannot answer.
 */
export async function fetchCompleted(): Promise<Set<string>> {
  if (!config.sink) return new Set();
  try {
    const response = await fetch(`${config.sink}/completed`);
    const body = (await response.json()) as { readonly done?: readonly string[] };
    return new Set(body.done ?? []);
  } catch {
    return new Set();
  }
}
