# Performance benchmarks

An on-device harness that measures model load time, inference latency and peak
memory for the task pipelines, and a comparator that diffs two runs and fails on
regressions.

It also brackets an ExecuTorch bump: run the suite, bump,
run it again on the same device, and compare.

## Why on-device

The numbers that matter come from the backends an ExecuTorch bump actually
changes — CoreML on the Apple Neural Engine, XNNPACK on an ARM core, Vulkan on
an Android GPU. A host-side benchmark on a CI runner exercises none of them: it
links a separately built desktop ExecuTorch against x86 XNNPACK, on a shared
runner whose noise floor is wider than most regressions. So the harness runs on
a real device and is triggered by hand, rather than running on every pull
request and being ignored.

## Running a suite

```bash
# Everything the platform can run except LLMs, gated at 37C
yarn bench --platform android --suite full --label v0.10.0 --max-temp-c 37

# The small models only, for bisecting
yarn bench --platform android --suite quick --label et-1.4.1
# release by default; --build-type debug is for iterating on the harness, not for numbers

# One task, or one backend, across every model that has it
yarn bench --platform android --tasks objectDetection,instanceSegmentation
yarn bench --platform android --backends vulkan

# A single variant, more iterations
yarn bench --platform android --only classification/efficientnet-v2-s-xnnpack-int8 --iterations 50
```

`yarn bench` starts a collector on port 8099, sets the app's `EXPO_PUBLIC_BENCH_*`
variables, builds and launches the app, and **appends every measurement to
`results/<label>-<platform>-<device>.jsonl` as it lands**. On Android it sets up
`adb reverse` for you; on an iOS device it binds the collector to the host's LAN
address (override with `--host`).

The console prints one line per measurement, carrying its position:

```
[bench] [37/489] ( 13/163 models · run 1/3) object-detection/yolo26-nano-size-384-xnnpack-fp32 - 24.61 ms, peak 412 MB, load 180 ms, 33.4C
```

`--resume` reads the JSONL back and skips every `(variant, repeat)` already
recorded, so an interrupted run continues rather than restarting. Only
successful measurements count as done. Without `--resume` the collector refuses
to write into a file that already holds measurements, and with it, refuses one
recorded under different comparability settings (device, build type, clock
pinning, iterations, input spec, URL map).

On Android the collector also watches the app process. If it dies mid-run (a
native crash, an allocation the phone cannot serve), the case it died on is
recorded as an error and the app is relaunched to carry on from the next one.

To drive the app yourself, pass `--no-launch` and the script prints the
environment to start it with.

Options: `--suite quick|full|everything|llm-rewind`, `--only <ids>`, `--tasks <names>`,
`--backends <tags>`, `--order registry|size`, `--repeats N`, `--max-temp-c C`,
`--gate-timeout-s N`, `--max-bytes N`, `--keep-models`, `--iterations N`,
`--warmup N`, `--load-iterations N`, `--memory-iterations N`, `--no-memory`, `--no-quality`,
`--resume`, `--port N`, `--dev-port N`, `--host <ip>`, `--out <path>`,
`--build-type release|debug`, `--unplug`, `--pin-clocks off|auto|on` (off by
default; see Clocks), `--url-map <json|file>`.

`--url-map` measures a local `.pte` on the published one's code path: a JSON
object of `{"<substring of the published URL>": "<replacement URL>"}`. It is
recorded with the run, so such a run is never mistaken for a registry one.

## LLM rewind checks

```bash
yarn bench --platform android --suite llm-rewind --order size --iterations 1 \
  --warmup 0 --load-iterations 1 --no-memory
```

This suite checks determinism across supported LLM variants. It saves the cache
position after a chat prompt, generates 16 greedy tokens, prefills a different
continuation of up to 1,280 tokens, and rewinds to the saved position. It
compares the decoded pieces from both resets with the original output.
Multimodal variants use synthetic image or audio input. Use `--only`
to rerun individual variants. The suite records the saved position, rewind
distance and cache capacity.

The long continuation deliberately crosses cache windows such as Gemma 4's
512-token sliding window. Older exports can lose the state needed to resume
from the saved position. Use the ExecuTorch 1.6 runtime and `v0.11.1` model assets
from [#1641](https://github.com/software-mansion/react-native-executorch/pull/1641)
to verify the rewind fixes.

## Several devices at once

One run per device, each in its own shell, each with its own two ports. There is
no fan-out mode on purpose: the usual reason to run two devices together is that
they need _different_ case lists, which the existing `--only` / `--tasks` /
`--suite` filters already express per invocation.

```bash
# Android
ANDROID_SERIAL=R5X0... yarn bench --platform android \
  --port 8099 --dev-port 8081 --label v0.11.0 --tasks text-embeddings

# iOS, at the same time, different models
IOS_DEVICE_ID=00008140-... yarn bench --platform ios \
  --port 8100 --dev-port 8082 --label v0.11.0 --tasks object-detection
```

Both ports have to differ between runs. `--port` is the collector; `--dev-port`
is the bundler `expo run:*` starts even for a release build, which used to be a
fixed 8081 and made the second run either attach to the first run's bundler or
kill it outright.

`adb` itself honours `ANDROID_SERIAL`, so the thermal gate, the reverse tunnel
and the battery calls all follow it without extra flags. Expo does not, which is
why the runner translates the serial into the device name Expo expects.

Results are keyed by label, platform and device model, so two devices write to
different files on their own. Two phones of the _same_ model would collide —
give one of them `--out` explicitly.

Keep concurrent runs to release builds. A debug run clears the process-wide Metro
caches on startup, which would pull the ground out from under a run already in
flight.

**`BENCHMARK_SPEC.md` is the protocol** — what is measured, on what inputs, under
what thermal and clock conditions. Read it before comparing two devices, and
point anyone benchmarking on their own hardware at it.

## Summarizing a run

```bash
yarn bench:summary results/v0.10.0-android-SM-S948B.jsonl
yarn bench:summary results/*.jsonl --format csv > benchmarks.csv
```

One row per variant: size, load time, inference time, peak memory, and the
spread between repeats. It reads the in-progress `.jsonl` as happily as the
final `.json`, so a running suite can be summarized without stopping it. A
measurement that started above the thermal ceiling is flagged `warm`.

## Comparing two runs

```bash
yarn bench:compare results/before-ios-iPhone17,1.jsonl results/after-ios-iPhone17,1.jsonl
```

Either format works: the `.jsonl` starts with a run header carrying the device,
build type, clock pinning and settings.

Prints a per-metric table and exits 1 if anything regressed past tolerance
(execute 10%, pipeline 30%, load 35%, memory 10%, and 100 MB more kept after
dispose - override with `--execute N`, `--pipeline N`, `--load N`, `--memory N`,
`--retained N`). LLMs also compare prefill at about 130 and 1,000 prompt tokens.

Repeats are folded before diffing: each metric becomes the median across them,
and its noise floor is widened to cover the run-to-run range as well as the
within-run one. That second term is why repeats are taken at all - the spread
between three cold measurements is routinely larger than the spread between
twenty back-to-back iterations inside one of them.

These guards keep the output honest:

- **Device mismatch is fatal.** Comparing an iPhone run against a Pixel run is
  meaningless; pass `--allow-device-mismatch` if you know what you are doing.
- **An input-spec, build-type or clock-pinning change is fatal.** Those runs
  measured different work, or the same work at a different speed.
- **A case whose workload changed is reported as `INCOMPARABLE`, not as a
  delta.** If a pipeline decoded 14 tokens in one run and 19 in the other, or
  OCR recognized a different number of regions, it did different work, and the
  ratio of the two timings measures nothing.
- **A case that started above the thermal ceiling is reported as `WARM`.** Its
  timings are not compared; its memory still is.
- **A metric whose own spread is wider than the tolerance is reported as
  `NOISY`.** It cannot resolve a regression of the size being asked about, and
  calling it "same" would overstate what the run knows.

A delta inside the run's own interquartile range is reported but not failed -
the two runs cannot distinguish it from scheduling jitter.

`NOISY` is not hypothetical. On a Galaxy S26 Ultra the YOLO26 pipeline metric
has an interquartile range around 38% of its own median, from garbage collection
during post-processing, and it moved 57% between two runs of identical code. Its
`execute.forward` number over the same runs sits inside 1%. When a case comes
back `NOISY`, read its `execute.*` rows: those measure ExecuTorch, which is what
a bump changes, and they are far steadier than any metric with TypeScript
post-processing in it.

`results/` is gitignored; keep a run you care about outside the repo.

## Checking output quality

```bash
yarn bench:quality results/after.jsonl results/before.jsonl
```

Each case's first repeat also runs once, untimed, on a real photo and speech
clips (`quality-inputs/`) and records a small output summary. This scores it
against references (transcript WER on a clip, its quiet copy and 33 LibriSpeech
utterances, translation chrF, embedding ranking, segmentation foreground share,
audible TTS), against the model's XNNPACK variant in the same run, and, given a
baseline, against the same variant's previous output. Exits 1
on any failure, on a baseline case the candidate did not score, or when nothing
was scored; LLM checks only warn. `--no-quality` skips the pass.

## Approving model outputs

Use a fixed list of variants to check an export on a device. From this directory,
with an Android phone connected, run

```bash
yarn bench --platform android --quality-only \
  --only classification/efficientnet-v2-s-xnnpack-int8,style-transfer/candy-xnnpack-int8 \
  --out results/check
yarn bench:verify results/check.jsonl
```

To run all reviewed iOS cases, set `IOS_DEVICE_ID` to the phone's identifier from
Xcode’s Devices and Simulators window. Connect the phone and Mac to the same network
and allow local network access when prompted.

```bash
ids=$(cd approved/ios && printf '%s\n' */*.json | sed 's/\.json$//' | paste -sd, -)
yarn bench --platform ios --quality-only --only "$ids" --out results/ios
yarn bench:verify results/ios.jsonl
```

The speech references include transcripts from the [quality inputs](quality-inputs/README.md),
which lists their sources and licenses.

`--quality-only` loads each model once, runs its quality check and disposes it.
It skips the thermal gate, warmup, timing and memory passes. Use one repeat and
a standard suite. Choose a fresh `--out` for the next run or use `--resume` with
the same selection after an interruption. Use `--url-map` to test a new export
under the same variant id.

Verification checks every id in the recorded plan. With `--only`, this includes
explicitly requested models even if they disappeared or the phone skipped them.
With broader filters the plan covers the runnable models. A missing result or
reference, incompatible input or quality version, changed output kind, failed
check, warning (including LLM drift) or case without a score fails verification.
Other variants outside the plan can have their own runs.

Inspect `results/check.jsonl.review/` before updating references. The received
JSON contains the quality summary. For images, open the received JPEG alongside
the approved JPEG and the absolute pixel difference when a reference exists.
The same 25 dB minimum PSNR applies to the 16×16 RGB thumbnail and the 128×128
JPEG preview. The larger preview is collected only with `--quality-only`.
For SDXS the prompt and seed are fixed in `src/inputs.ts`.

For a new variant, the first verification reports a missing approval and still
writes the received files. Once you have checked **every** output in the run
against a known-good export, explicitly accept the selection and verify again.

```bash
yarn bench:approve results/check.jsonl
yarn bench:verify results/check.jsonl
git status --short approved/
```

Approval replaces the selected references in `approved/<platform>/<task>/`.
It validates the whole selection before writing. Commit only the reviewed JSON
and matching JPEG files. Run the models again to check repeatability. Keep raw
runs and review artifacts under the ignored `results/` directory.

## Publishing to the docs

The docs benchmarks page reads `measured.json`. Its source runs are committed
under `docs/docs/04-benchmarks/runs/`, grouped by device. Add new runs there
and regenerate the published data:

```bash
mkdir -p ../../docs/docs/04-benchmarks/runs/s26ultra
cp results/v0.11.0-android-SM-S948B.jsonl ../../docs/docs/04-benchmarks/runs/s26ultra/
yarn bench:docs   # regenerates docs/docs/04-benchmarks/measured.json
```

The directory name is the device id the docs list it under (`DEVICES` in
`docs/src/data/benchmarks.ts`). Generation replaces `measured.json`, so include
all runs whose measurements it should retain. Commit the raw runs alongside
the generated JSON so others can reproduce it. Measured variants replace matching
rows in `imported.json`, preserving other published results. To check a build
against a release, compare against its archived runs:

```bash
yarn bench:compare ../../docs/docs/04-benchmarks/runs/s26ultra/<run>.jsonl results/<new>.jsonl
```

## What gets measured

Per variant, per repeat:

| Metric             | What it covers                                                                       |
| ------------------ | ------------------------------------------------------------------------------------ |
| `load.task`        | The pipeline's `create` - load, schema validation, tensor pre-allocation             |
| `pipeline.median`  | The task's entry point end to end: preprocessing, execute, post-processing           |
| `execute.<method>` | Time inside `model.execute` during those same iterations, per method, per iteration  |
| `memory.loaded`    | Process footprint once the pipeline is ready                                         |
| `memory.peak`      | Peak footprint during inference                                                      |
| `memory.disposed`  | Footprint after `dispose` - a leak shows up as a case that never returns to baseline |

The execute figure is the one to watch for an ExecuTorch bump. A pipeline
timing folds `model.execute` together with preprocessing and post-processing,
which are TypeScript and did not change; `execute.<method>` is ExecuTorch and
nothing else. It is tallied in-band by the library (`profiler`), so
it covers the shapes and call counts the pipeline actually used, and
`Execute %` in the summary is a true share of the pipeline time.

Memory is sampled in a separate pass from the timings. Reading total PSS on
Android walks `/proc/self/smaps` and costs milliseconds; polling that during a
15 ms inference would land in the numbers.

## Determinism

Every input is synthetic and is a pure function of its parameters, so two runs
feed byte-identical data to the models. That matters because post-processing
cost is input-dependent - an NMS pass over 200 candidate boxes is not the work
of one over 3 - and a harness that picked a photo from the gallery would move
for reasons unrelated to the change under test. See `src/inputs.ts`, and
`INPUT_SPEC_VERSION` within it: it is recorded in every report and the
comparator refuses to diff across a change to it.

The exception is speech-to-text. The synthetic waveform is voice-shaped but is
not speech, so Whisper's decoder emits far fewer tokens than a real clip would
and the pipeline figure is dominated by the encoder. Compare its
`execute.<method>` numbers rather than its pipeline number.

## The thermal gate

Every measurement starts from the same thermal state, because on a phone that is
the largest thing separating two runs of identical code.

Before each repeat the device parks at the gate and the host polls
`dumpsys battery` until the battery is at or below `--max-temp-c` (37C by
default) and the framework reports no throttling. An absolute ceiling is used
rather than a "has it stopped cooling" plateau: a plateau answers the right
question when comparing two runs on one device and the wrong one when comparing
four devices, since a phone settling at 41C and one settling at 30C both pass a
plateau test while measuring quite different things.

The wait lives on the host because Android exposes battery temperature to `adb`
and not to an ordinary app. It is bounded by `--gate-timeout-s` (30 minutes), and
a measurement that starts warm anyway is flagged `gate.timedOut` with the
temperature it actually began at, rather than silently pretending. Charging keeps
a device warm and is called out when detected.

iOS exposes no temperature at all, on the device or over the wire. There the gate
waits for `thermalState` to report `nominal` and records `gate.kind: "device"`,
so no iOS number is read as gated to 37C.

## Clocks

Clocks are left alone by default, because a benchmark should report the
performance the device actually delivers.

`--pin-clocks on` puts Android into `PowerManager`'s fixed-performance mode,
which vendors implement as a hard frequency cap: on a Galaxy S26 Ultra it takes
every cluster from 3.19/3.40 GHz down to about 1.98 GHz. That is worth having
when the question is "did this build regress" - a device boosts early in a run
and sags as it heats, which is how two runs of _identical_ code came out 9% to
51% apart, and the same clock in every run removes that. It is not worth having
when the question is "how fast is this model on this phone", because the answer
then describes a frequency the governor would never pick and understates the
device by the ratio of the two clocks.

So: pinned for an A/B against another build, unpinned for publishing numbers.
`bench:compare` refuses to diff across the two, and the driver reads the
frequency back after enabling rather than trusting the call, because not every
vendor implements the HAL. It restores normal clocks on exit, Ctrl-C and crash
alike. There is no iOS equivalent - nothing in the public API pins or caps the
clock - so iOS runs depend on the thermal gate alone.

## Tiers

| Tier         | Contents                     | Android scale |
| ------------ | ---------------------------- | ------------- |
| `quick`      | Small vision and text models | minutes       |
| `full`       | Everything except LLMs       | ~30 GB        |
| `everything` | Including LLMs               | ~121 GB       |

LLMs are their own tier because they are 39 of the 208 Android variants and
around 91 GB of the 121 GB: a `full` run that pulled them in would be a multi-day
download before a single vision model was measured.

Models are deleted after a variant's last repeat, so peak disk is one model
rather than the whole tier. `--keep-models` turns that off when re-running a
small tier repeatedly, where re-downloading costs more than the disk does.

A variant whose download exceeds `--max-bytes` (6 GB) is recorded as `skipped`
with its size rather than attempted: on an 8 GB phone a 6 GB bf16 LLM is
competing with the whole of RAM, and a run is more useful saying it did not try
than dying halfway through the download.

## Where the case list comes from

There is no hand-written case list. `src/registry.ts` walks the registry at
runtime — it is a plain nested object once imported — and `src/suite.ts` joins
each variant to the driver for its task in `src/drivers.ts`.

That split is what keeps the suite honest at this scale. A variant added to the
registry is benchmarked without touching the harness; a variant removed stops
being benchmarked the same way; and a task added with no driver is reported as
`skipped` with that reason rather than silently disappearing. `yarn test`, which CI runs,
also fails on any published variant with no driver or an unknown backend key. Hand-listing
hundreds of variants would guarantee the list went stale, and a model that is quietly never
measured is the exact failure this harness exists to prevent.

Only the download sizes are cached, since measuring them needs the network:

```bash
yarn bench:sizes    # re-measure download sizes into scripts/variant-sizes.json
```

Adding a **task** means adding a driver: a factory and the call to time. Adding
a **model or variant** means nothing here beyond `yarn bench:sizes`.

## The native probe

`modules/bench-probe` is a local Expo module reading the process footprint:
`task_vm_info.phys_footprint` on iOS (what jetsam measures an app against) and
total PSS on Android. These are process-footprint counters, rather than
native-heap totals. The raw results also record the baseline before loading and
the footprint after disposal.
