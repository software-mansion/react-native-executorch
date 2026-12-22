/**
 * The benchmark engine.
 *
 * The run is a loop over cases, and each case is a loop over repeats. A repeat
 * is a complete measurement from a cold pipeline, taken after the device has
 * been cooled back to the gate temperature — which is why repeats are the outer
 * unit of noise here and `iterations` the inner one. Downloads happen once per
 * case and the files are released after its last repeat, so peak disk is one
 * model rather than the whole estate.
 *
 * Within one repeat the passes run in this order, for these reasons:
 *
 * 1. **Task load.** Times the pipeline's `create` call — model load, schema
 *    validation and tensor pre-allocation, the thing a user waits through.
 * 2. **Pipeline timing.** Warmup, then timed iterations, with the memory sampler
 *    off so the sampler's cost stays out of the numbers. ExecuTorch's share is
 *    tallied in-band over the same iterations (`profiler`).
 * 3. **Memory.** A few more iterations with the sampler on, for the peak. Split
 *    from pass 2 because reading total PSS on Android is milliseconds of work.
 *    LLMs first time prefill at fixed prompt lengths, and vary the prompt
 *    length across these iterations (`prefillSweep`, `memoryRunAsync`).
 * 4. **Quality.** On the first repeat only, one untimed call on real inputs
 *    describes the output (`src/quality.ts`). After the memory pass, so its
 *    allocations stay out of the peak. Its inputs are fetched once before the
 *    first case, so they sit inside every baseline footprint.
 * 5. **Dispose.** Footprint is read once more, so a leak shows up as a case that
 *    never returns to its baseline.
 */

import { download, defaultWorkletRuntime, models, profiler } from 'react-native-executorch';
import { Platform } from 'react-native';

import BenchProbe from '../modules/bench-probe';
import { config } from './config';
import { waitUntilCool, type GateResult } from './gate';
import { watchThermal } from './thermalWatch';
import { INPUT_SPEC_VERSION } from './inputs';
import { footprintMb, sampleDuring } from './memory';
import { QUALITY_SPEC_VERSION, qualityInputs, type QualitySummary } from './quality';
import {
  fetchCompleted,
  reportCase,
  reportEnd,
  reportPhase,
  reportStart,
  runSettings,
  type CaseResult,
  type Progress,
  type RunReport,
} from './report';
import { releaseModelFiles } from './storage';
import { summarize } from './stats';
import { timeAsync, timeInWorklet } from './time';
import { resolveConfig, selectCases, type BenchCase } from './suite';

/** Progress callbacks so the on-device UI can show what is happening. */
export interface RunnerEvents {
  onPhase?: (caseId: string, phase: string, progress: Progress) => void;
  onCase?: (result: CaseResult) => void;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * Gives the allocator and the OS a moment to settle before a footprint reading.
 *
 * Freed native memory is not returned to the kernel synchronously, so reading
 * the footprint the instant after `dispose` mostly measures how far behind the
 * allocator is rather than whether anything leaked.
 * @returns A promise resolving once the pause has elapsed.
 */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 250));

/**
 * Describes a case's output on real inputs, if its driver can.
 * @param benchCase The case being measured.
 * @param instance Its loaded pipeline.
 * @param progress Where the measurement sits in the run. Only repeat 1 checks.
 * @returns The summary, an error marker, or undefined when not checked.
 */
async function checkQuality(
  benchCase: BenchCase,
  instance: any,
  progress: Progress
): Promise<CaseResult['quality']> {
  const { quality } = benchCase.driver;
  if (!quality || !config.measureQuality || progress.repeat !== 1) return undefined;
  try {
    const summary: QualitySummary = await quality(instance, await qualityInputs());
    return { v: QUALITY_SPEC_VERSION, ...summary };
  } catch (error) {
    return { v: QUALITY_SPEC_VERSION, kind: 'error', error: String(error) };
  }
}

/**
 * The identity fields every result for a case carries, whatever its outcome.
 * @param benchCase The case being measured.
 * @param progress Where the measurement sits in the run.
 * @returns The fields shared by an ok, an error and a skipped result.
 */
function describe(benchCase: BenchCase, progress: Progress) {
  return {
    id: benchCase.id,
    task: benchCase.variant.task,
    model: benchCase.variant.registryPath,
    backend: benchCase.variant.backend,
    precision: benchCase.variant.precision,
    bytes: benchCase.variant.bytes,
    note: benchCase.driver.note,
    mode: benchCase.driver.mode ?? ('worklet' as const),
    progress,
  };
}

/**
 * Rewrites remote URLs in a resolved registry config.
 *
 * Only for measuring a locally built `.pte` on the same code path a published
 * one takes: the substitution happens before `download`, so the file is fetched,
 * cached and loaded exactly as a registry file would be.
 * @param node The config node to rewrite.
 * @param map Substring to replacement-URL pairs.
 * @returns The node with every matching URL replaced.
 */
function substituteUrls(node: any, map: Record<string, string>): any {
  if (Object.keys(map).length === 0) return node;
  if (typeof node === 'string') {
    for (const [needle, replacement] of Object.entries(map)) {
      if (node.includes(needle)) return replacement;
    }
    return node;
  }
  if (Array.isArray(node)) return node.map((item) => substituteUrls(item, map));
  if (node && typeof node === 'object') {
    return Object.fromEntries(
      Object.entries(node).map(([key, value]) => [key, substituteUrls(value, map)])
    );
  }
  return node;
}

/**
 * Takes one measurement of one case.
 * @param benchCase The case to measure.
 * @param resolved Its config, with every URL already a local path.
 * @param downloadMs How long the download took. Charged to the first repeat.
 * @param gate What the thermal gate did before this measurement.
 * @param progress Where this measurement sits in the run.
 * @param events Progress callbacks.
 * @returns The measurement.
 */
async function measureOnce(
  benchCase: BenchCase,
  resolved: any,
  downloadMs: number,
  gate: GateResult | undefined,
  progress: Progress,
  events: RunnerEvents
): Promise<CaseResult> {
  const base = describe(benchCase, progress);
  const { driver } = benchCase;

  if (config.qualityOnly) {
    if (!driver.quality) throw new Error('No quality check for this driver');
    events.onPhase?.(benchCase.id, 'load', progress);
    const started = performance.now();
    const model = await driver.create(resolved);
    try {
      const taskLoadMs = performance.now() - started;
      events.onPhase?.(benchCase.id, 'quality', progress);
      const quality = await checkQuality(benchCase, model, progress);
      if (!quality || quality.kind === 'error') {
        throw new Error(String(quality?.error ?? 'Missing quality output'));
      }
      return { ...base, status: 'ok', quality, downloadMs, taskLoadMs };
    } finally {
      model.dispose();
    }
  }

  const baselineMb = footprintMb();

  events.onPhase?.(benchCase.id, 'load', progress);
  // Repeated because one sample of a load is not a measurement: a single cold
  // load swung 45% between two runs of identical code. Each cycle disposes the previous instance first, so the
  // last one survives the loop and is what the inference passes run against.
  const loadSamples: number[] = [];
  let instance: any = null;
  for (let cycle = 0; cycle < Math.max(1, config.loadIterations); cycle++) {
    instance?.dispose();
    const loadStarted = performance.now();
    instance = await driver.create(resolved);
    loadSamples.push(performance.now() - loadStarted);
  }

  const taskLoad = summarize(loadSamples);
  const loadedMb = footprintMb();
  const loaded = instance!;

  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    loaded.dispose();
  };

  const thermalWatch = watchThermal(config.sampleIntervalMs);
  // An iteration that takes seconds heats the phone while it runs, so a gate at
  // the start of the case only describes the first one. Holding before each
  // iteration keeps every measurement inside the same thermal envelope instead
  // of letting the later ones drift into throttling.
  let coolingMs = 0;
  let holdsTimedOut = 0;
  const holdUntilCool = async (): Promise<void> => {
    const started = performance.now();
    const held = await waitUntilCool(benchCase.id, progress.repeat, progress.repeats);
    if (held.timedOut) holdsTimedOut++;
    coolingMs += performance.now() - started;
  };
  try {
    events.onPhase?.(benchCase.id, 'inference', progress);
    // Zeroed after the warmups, not before them, so the tally covers exactly the
    // iterations the durations cover. Counting the warmups and dividing by all
    // passes looks equivalent and is not: a warmup pays one-off costs the timed
    // median never sees (Vulkan shader compilation above all), so the resulting
    // mean exceeded the pipeline median on 23 of 52 variants, by up to 1.47x.
    const startTimedWindow = () => {
      'worklet';
      profiler.reset();
    };
    const timed =
      driver.mode === 'async'
        ? await timeAsync(
            driver.runAsync!(loaded),
            config.iterations,
            config.warmup,
            startTimedWindow,
            holdUntilCool
          )
        : await timeInWorklet(
            defaultWorkletRuntime,
            driver.run!(loaded),
            config.iterations,
            config.warmup,
            startTimedWindow
          );

    // Closed here rather than at the end of the case: the memory pass that
    // follows is not held between iterations, and its heat would be charged to
    // timings it never touched.
    const thermalPeak = thermalWatch.stop();

    // What ExecuTorch actually spent during those iterations, at the shapes and
    // call counts the pipeline used. The tally starts after the warmups, so it
    // covers the timed iterations only and is a per-iteration mean directly
    // comparable to `pipeline.mean`.
    const passes = config.iterations;
    // Summed across the case's models: the report keys by method name only.
    const profile: Record<string, { count: number; totalMs: number }> = {};
    for (const modelProfile of Object.values(profiler.get())) {
      for (const [method, entry] of Object.entries(modelProfile)) {
        const sum = (profile[method] ??= { count: 0, totalMs: 0 });
        sum.count += entry.count;
        sum.totalMs += entry.totalMs;
      }
    }
    const execution = {
      perIteration: Object.fromEntries(
        Object.entries(profile).map(([method, entry]) => [
          method,
          { count: entry.count / passes, ms: entry.totalMs / passes },
        ])
      ),
      totalMs: Object.values(profile).reduce((sum, entry) => sum + entry.totalMs, 0) / passes,
    };

    // Read before dispose: an LLM's stats live on the session.
    const detail = driver.detail?.(loaded);

    let prefill: CaseResult['prefill'];
    if (driver.prefillSweep) {
      events.onPhase?.(benchCase.id, 'prefill', progress);
      await holdUntilCool();
      const sweep = await driver.prefillSweep(loaded);
      prefill = Object.fromEntries(
        Object.entries(sweep).map(([name, { tokens, samplesMs }]) => [
          name,
          { tokens, ms: summarize(samplesMs) },
        ])
      );
    }

    let quality: CaseResult['quality'];
    let memory: CaseResult['memory'];
    if (config.measureMemory) {
      events.onPhase?.(benchCase.id, 'memory', progress);
      const sampled = await sampleDuring(async () => {
        if (driver.mode === 'async') {
          const run = (driver.memoryRunAsync ?? driver.runAsync)!(loaded);
          return timeAsync(run, config.memoryIterations, 0);
        }
        return timeInWorklet(
          defaultWorkletRuntime,
          driver.run!(loaded),
          config.memoryIterations,
          0
        );
      });

      quality = await checkQuality(benchCase, loaded, progress);
      dispose();
      await settle();
      memory = {
        baselineMb,
        loadedMb,
        peakMb: sampled.memory.peakMb,
        disposedMb: footprintMb(),
      };
    } else {
      quality = await checkQuality(benchCase, loaded, progress);
      dispose();
    }

    return {
      ...base,
      status: 'ok',
      downloadMs,
      taskLoadMs: taskLoad.median,
      taskLoad,
      pipeline: summarize(timed.durations),
      execution,
      units: timed.units,
      detail,
      prefill,
      quality,
      gate,
      thermal: BenchProbe.thermalState(),
      thermalPeak,
      // What the ceiling governs is where an iteration starts, not where it
      // ends. A second of all-core decode heats this phone several degrees, so
      // an LLM iteration crosses the ceiling while it runs however cold it
      // began, and calling that invalid would condemn every row in the tier.
      // The measurement is sound as long as each iteration began cool, which is
      // exactly what a hold that did not time out means.
      thermalValid: holdsTimedOut === 0,
      holdsTimedOut,
      coolingMs: Math.round(coolingMs),
      memory,
    };
  } catch (error) {
    thermalWatch.stop();
    dispose();
    return {
      ...base,
      status: 'error',
      error: String(error),
      downloadMs,
      taskLoadMs: taskLoad.median,
      taskLoad,
      gate,
    };
  }
}

/**
 * Runs the configured suite and emits a report.
 * @param callbacks Progress callbacks for the on-device UI.
 * @returns The completed report, also sent to the console and the collector.
 */
export async function runSuite(callbacks: RunnerEvents = {}): Promise<RunReport> {
  const events: RunnerEvents = {
    ...callbacks,
    onPhase: (caseId, phase, progress) => {
      reportPhase(caseId, phase, progress);
      callbacks.onPhase?.(caseId, phase, progress);
    },
  };
  const { cases, skipped } = selectCases({
    suite: config.suite,
    only: config.only,
    maxBytes: config.maxBytes,
    tasks: config.tasks,
    backends: config.backends,
    order: config.order,
  });

  const startedAt = new Date().toISOString();
  const thermalStart = BenchProbe.thermalState();
  const device = BenchProbe.deviceInfo();
  const platform = Platform.OS;
  const repeats = config.repeats;

  await reportStart({
    cases: cases.map((benchCase) => benchCase.id),
    repeats,
    skipped: skipped.map((entry) => ({ id: entry.id, reason: entry.reason })),
    qualityCases: cases.filter((benchCase) => benchCase.driver.quality).map(({ id }) => id),
    device,
    platform,
  });

  // A resumed run must not redo what the collector already has: an estate-wide
  // suite takes many hours, and a phone that reboots on case 90 should carry on
  // from 90 rather than from 1.
  const completed = await fetchCompleted();

  // Fetched before the first case samples its baseline footprint, so the
  // decoded inputs (about 3 MiB, kept for the run) are not charged to that case
  // as memory it failed to release. A failure here is retried and recorded by
  // the case's own check.
  if (config.measureQuality && cases.some((benchCase) => benchCase.driver.quality)) {
    await qualityInputs().catch(() => undefined);
  }

  const results: CaseResult[] = [];
  const emit = async (result: CaseResult) => {
    results.push(result);
    events.onCase?.(result);
    await reportCase(result);
  };

  for (const [index, benchCase] of cases.entries()) {
    const caseIndex = index + 1;
    const pending = [];
    for (let repeat = 1; repeat <= repeats; repeat++) {
      if (!completed.has(`${benchCase.id}#${repeat}`)) pending.push(repeat);
    }
    if (pending.length === 0) continue;

    const progressFor = (repeat: number): Progress => ({
      caseIndex,
      caseCount: cases.length,
      repeat,
      repeats,
    });

    // Downloaded once and reused by every repeat: the transfer measures the
    // network, and repeating it would add an hour per case for nothing.
    let resolved: any;
    let downloadMs = 0;
    try {
      events.onPhase?.(benchCase.id, 'download', progressFor(pending[0]!));
      const registryConfig = resolveConfig(models, benchCase.variant.registryPath);
      if (registryConfig === undefined) {
        throw new Error(`registry path ${benchCase.variant.registryPath} no longer exists`);
      }
      const downloadStarted = performance.now();
      resolved = await download(substituteUrls(registryConfig, config.urlMap));
      downloadMs = round(performance.now() - downloadStarted);
    } catch (error) {
      // Every repeat of this case fails identically, and saying so once per
      // repeat keeps the result count equal to the plan.
      for (const repeat of pending) {
        await emit({
          ...describe(benchCase, progressFor(repeat)),
          status: 'error',
          error: `download failed: ${String(error)}`,
          downloadMs: 0,
          taskLoadMs: 0,
        });
      }
      continue;
    }

    for (const repeat of pending) {
      const progress = progressFor(repeat);
      let gate: GateResult | undefined;
      if (!config.qualityOnly) {
        events.onPhase?.(benchCase.id, 'cooling', progress);
        gate = await waitUntilCool(benchCase.id, repeat, repeats);
      }

      let result: CaseResult;
      try {
        result = await measureOnce(
          benchCase,
          resolved,
          repeat === 1 ? downloadMs : 0,
          gate,
          progress,
          events
        );
      } catch (error) {
        // A case that fails outright — a backend the device does not have, an
        // allocation the phone cannot serve — must not strand the rest.
        result = {
          ...describe(benchCase, progress),
          status: 'error',
          error: String(error),
          downloadMs: repeat === 1 ? downloadMs : 0,
          taskLoadMs: 0,
          gate,
        };
      }
      await emit(result);
    }

    if (!config.keepModels) {
      events.onPhase?.(benchCase.id, 'releasing files', progressFor(repeats));
      await releaseModelFiles(resolved);
    }
  }

  // Recorded so a report shows the whole plan, including what never ran.
  for (const entry of skipped) {
    results.push({
      id: entry.id,
      task: entry.variant.task,
      model: entry.variant.registryPath,
      backend: entry.variant.backend,
      precision: entry.variant.precision,
      bytes: entry.variant.bytes,
      status: 'skipped',
      error: entry.reason,
      mode: 'worklet',
      progress: { caseIndex: 0, caseCount: cases.length, repeat: 0, repeats },
      downloadMs: 0,
      taskLoadMs: 0,
    });
  }

  const report: RunReport = {
    schemaVersion: 3,
    label: config.label,
    startedAt,
    finishedAt: new Date().toISOString(),
    platform,
    device,
    inputSpecVersion: INPUT_SPEC_VERSION,
    thermal: { start: thermalStart, end: BenchProbe.thermalState() },
    settings: runSettings(),
    skipped: skipped.map((entry) => ({ id: entry.id, reason: entry.reason })),
    cases: results,
  };

  await reportEnd(report);
  return report;
}
