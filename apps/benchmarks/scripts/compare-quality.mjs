#!/usr/bin/env node
/**
 * Scores the `quality` summaries of a run, alone or against a baseline run.
 *
 * Usage:
 *   yarn bench:quality results/after.jsonl                      # absolute checks only
 *   yarn bench:quality results/after.jsonl results/before.jsonl # plus drift per variant
 *
 * Absolute checks need no baseline: a transcript is scored against what the
 * clip says, a translation against the reference text, an embedder must rank a
 * paraphrase above an unrelated sentence, synthesized audio must be audible.
 * Drift checks compare the same variant across two runs, which is what catches
 * a runtime or export change that breaks a model without crashing it.
 * Cross-backend checks compare each backend of a model with its XNNPACK
 * variant in the same run, which catches a file broken since its first export.
 *
 * Exits 1 when any check fails, when a case scored in the baseline has no
 * summary in the candidate (it failed, or quality was off), or when nothing at
 * all was scored. A kind with only drift checks (labels, boxes, maps...) is
 * reported as not scored without a baseline or another backend. LLM checks only warn: greedy
 * decoding with EOS ignored legitimately repeats itself once the answer is done.
 */

import { loadRun } from './results.mjs';

/** Thresholds, picked loose enough that two runs of one build pass. */
export const LIMITS = {
  /** Highest word error rate against the clip's transcript. */
  wer: 0.25,
  /** Largest WER increase over the baseline. */
  werDrift: 0.05,
  /**
   * Highest WER over the whole LibriSpeech set. A sanity bound only: Whisper
   * tiny scores 13-15 % on it, base.en 7 %, so finer breakage is left to the
   * drift and cross-backend checks.
   */
  corpusWer: 0.2,
  /** Largest LibriSpeech WER increase over the baseline: about 3 of its 492 words. */
  corpusWerDrift: 0.006,
  /** Lowest chrF against the reference translation. */
  chrf: 35,
  /** Largest chrF drop against the baseline. */
  chrfDrift: 5,
  /** Highest repetition score (see `repetition`) before an LLM output warns. */
  repetition: 0.3,
  /** Lowest chrF between an LLM output and its baseline before it warns. */
  generationDrift: 50,
  /** Top-5 labels that must survive. */
  topOverlap: 3,
  /** Lowest box-match F1 at IoU 0.5, over detections at or above `minConfidence`. */
  boxF1: 0.8,
  minConfidence: 0.3,
  /** Largest mean landmark shift, as a share of the box diagonal. */
  landmarkShift: 0.05,
  /** Largest relative change in a matched instance's mask area. */
  maskAreaDrift: 0.2,
  /** Lowest share of agreeing cells in a 32x32 label map. */
  labelAgreement: 0.9,
  /** Range of the photo a segmentation may label as anything but background. */
  foreground: [0.3, 0.9],
  /** Lowest chrF between OCR text and its baseline. */
  ocrDrift: 80,
  /** A word OCR must read in the photo: the name tag on her uniform. */
  ocrWord: 'hopper',
  /** Lowest PSNR of a 16x16 thumbnail against the baseline, in dB. */
  psnr: 25,
  /** Lowest Pearson correlation of a pooled depth map. */
  correlation: 0.98,
  /** How far a paraphrase must out-score an unrelated sentence (cosine). */
  embeddingMargin: 0.1,
  /** Lowest cosine between an embedding and its baseline. */
  cosine: 0.98,
  /** Largest ColBERT score change. */
  scoreDrift: 0.05,
  /** Lowest PII span F1. */
  spanF1: 0.8,
  /** Lowest speech-time IoU of VAD segments. */
  segmentIou: 0.9,
  /** Quietest RMS that still counts as speech. */
  minRms: 0.01,
  /** Largest relative change in synthesized duration and RMS. */
  durationDrift: 0.15,
  rmsDrift: 0.3,
};

const words = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

/**
 * Word error rate.
 * @param reference What was said.
 * @param hypothesis What was transcribed.
 * @returns Word edits over reference length.
 */
export function wer(reference, hypothesis) {
  const ref = words(reference);
  const hyp = words(hypothesis);
  let previous = Array.from({ length: hyp.length + 1 }, (_, j) => j);
  for (let i = 1; i <= ref.length; i++) {
    const row = [i];
    for (let j = 1; j <= hyp.length; j++) {
      row[j] = Math.min(
        previous[j] + 1,
        row[j - 1] + 1,
        previous[j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1)
      );
    }
    previous = row;
  }
  return ref.length ? previous[hyp.length] / ref.length : hyp.length ? 1 : 0;
}

/**
 * WER over a set of utterances: all word edits over all reference words, so
 * long utterances weigh more than short ones.
 * @param items `{ reference, text }` pairs.
 * @returns The rate and the reference word count.
 */
export function corpusWer(items) {
  let edits = 0;
  let total = 0;
  for (const { reference, text } of items) {
    const count = words(reference).length;
    edits += wer(reference, text) * count;
    total += count;
  }
  return { rate: total ? edits / total : 0, words: total };
}

/**
 * chrF (character 1-6-grams, beta 2), as sacrebleu computes it.
 * @param hypothesis Candidate text.
 * @param reference Reference text.
 * @returns The score in `[0, 100]`.
 */
export function chrf(hypothesis, reference) {
  const grams = (text, n) => {
    const chars = [...String(text).replace(/\s+/g, '')];
    const counts = new Map();
    for (let i = 0; i + n <= chars.length; i++) {
      const gram = chars.slice(i, i + n).join('');
      counts.set(gram, (counts.get(gram) ?? 0) + 1);
    }
    return counts;
  };
  let precision = 0;
  let recall = 0;
  let orders = 0;
  for (let n = 1; n <= 6; n++) {
    const hyp = grams(hypothesis, n);
    const ref = grams(reference, n);
    const hypTotal = [...hyp.values()].reduce((a, b) => a + b, 0);
    const refTotal = [...ref.values()].reduce((a, b) => a + b, 0);
    if (hypTotal === 0 || refTotal === 0) continue;
    let common = 0;
    for (const [gram, count] of hyp) common += Math.min(count, ref.get(gram) ?? 0);
    precision += common / hypTotal;
    recall += common / refTotal;
    orders++;
  }
  if (orders === 0) return 0;
  precision /= orders;
  recall /= orders;
  if (precision + recall === 0) return 0;
  return (100 * 5 * precision * recall) / (4 * precision + recall);
}

/**
 * How much of a generation repeats itself: the larger of the share of word
 * 4-grams seen before and the share of lines (list numbers ignored) seen before.
 * Lines matter because 64 tokens leave room for only a few repeats of a looping
 * list item, which barely moves the 4-gram share.
 * @param text Generated text.
 * @returns 0 for no repetition, approaching 1 for a loop.
 */
export function repetition(text) {
  const tokens = words(text);
  if (tokens.length < 8) return 0;
  const seen = new Set();
  let repeats = 0;
  for (let i = 0; i + 4 <= tokens.length; i++) {
    const gram = tokens.slice(i, i + 4).join(' ');
    if (seen.has(gram)) repeats++;
    seen.add(gram);
  }
  const lines = String(text)
    .split('\n')
    .map((line) => words(line.replace(/^\s*\d+[.)]\s*/, '')).join(' '))
    .filter((line) => line.split(' ').length >= 3);
  const lineRepeats = lines.length - new Set(lines).size;
  return Math.max(repeats / (tokens.length - 3), lines.length ? lineRepeats / lines.length : 0);
}

export function iou(a, b) {
  const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - w * h;
  return union > 0 ? (w * h) / union : 0;
}

/**
 * Matches detections greedily by label and IoU.
 * @param a Detections of one run.
 * @param b Detections of the other.
 * @returns F1 of the match and the matched pairs.
 */
export function matchDetections(a, b, minIou = 0.5) {
  const pairs = [];
  const used = new Set();
  for (const left of a) {
    let best = -1;
    let bestIou = minIou;
    b.forEach((right, index) => {
      if (used.has(index) || right.label !== left.label) return;
      const overlap = iou(left.box, right.box);
      if (overlap >= bestIou) {
        best = index;
        bestIou = overlap;
      }
    });
    if (best >= 0) {
      used.add(best);
      pairs.push([left, b[best]]);
    }
  }
  const total = a.length + b.length;
  return { f1: total ? (2 * pairs.length) / total : 1, pairs };
}

export function psnr(a, b) {
  let squares = 0;
  for (let i = 0; i < a.length; i++) squares += (a[i] - b[i]) ** 2;
  const mse = squares / a.length;
  return mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
}

export function pearson(a, b) {
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = mean(a);
  const mb = mean(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : da === db ? 1 : 0;
}

export function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / Math.sqrt(na * nb);
}

const spanF1 = (a, b) => {
  const key = (span) => `${span.label}\u0000${span.text}`;
  const right = b.map(key);
  let hits = 0;
  for (const span of a) {
    const index = right.indexOf(key(span));
    if (index >= 0) {
      hits++;
      right.splice(index, 1);
    }
  }
  return a.length + b.length ? (2 * hits) / (a.length + b.length) : 1;
};

/**
 * Speech-time IoU of two VAD segmentations, on a 10 ms grid.
 * @param a Segments as `[start, end]` seconds.
 * @param b The other segmentation.
 * @returns Intersection over union of the voiced time.
 */
export function segmentIou(a, b) {
  const grid = (segments) => {
    const cells = new Set();
    for (const [start, end] of segments) {
      for (let t = Math.round(start * 100); t < Math.round(end * 100); t++) cells.add(t);
    }
    return cells;
  };
  const ga = grid(a);
  const gb = grid(b);
  let both = 0;
  for (const cell of ga) if (gb.has(cell)) both++;
  const union = ga.size + gb.size - both;
  return union ? both / union : 1;
}

const fixed = (value, digits = 2) =>
  Number.isFinite(value) ? value.toFixed(digits) : String(value);
const percent = (value) => `${fixed(100 * value, 1)}%`;

/**
 * Scores one summary.
 * @param q The candidate's quality summary.
 * @param base The baseline's summary for the same variant, or undefined.
 * @param L The limits to apply. Cross-backend checks pass looser ones.
 * @returns Findings: `{ level: 'ok' | 'warn' | 'fail', text, drift? }`, where
 * `drift` marks a comparison with `base` rather than an absolute check.
 */
export function score(q, base, L = LIMITS) {
  const out = [];
  const check = (passed, text, level = 'fail') => out.push({ level: passed ? 'ok' : level, text });
  const compare = (passed, text, level = 'fail') =>
    out.push({ level: passed ? 'ok' : level, text, drift: true });
  if (q.kind === 'error') {
    check(false, `check threw: ${q.error}`);
    return out;
  }
  const drift = base && base.kind === q.kind && base.v === q.v;

  switch (q.kind) {
    case 'transcript': {
      const value = wer(q.reference, q.text);
      check(value <= L.wer, `WER ${fixed(value)}`);
      const quiet = q.quietText === undefined ? undefined : wer(q.reference, q.quietText);
      if (quiet !== undefined) check(quiet <= L.wer, `quiet WER ${fixed(quiet)}`);
      const corpus = q.corpus ? corpusWer(q.corpus) : undefined;
      if (corpus) check(corpus.rate <= L.corpusWer, `LibriSpeech WER ${percent(corpus.rate)}`);
      if (drift) {
        const was = wer(base.reference, base.text);
        compare(value - was <= L.werDrift, `WER ${fixed(value)}, was ${fixed(was)}`);
        if (quiet !== undefined && base.quietText !== undefined) {
          const wasQuiet = wer(base.reference, base.quietText);
          compare(
            quiet - wasQuiet <= L.werDrift,
            `quiet WER ${fixed(quiet)}, was ${fixed(wasQuiet)}`
          );
        }
        if (corpus && base.corpus) {
          const wasCorpus = corpusWer(base.corpus).rate;
          compare(
            corpus.rate - wasCorpus <= L.corpusWerDrift,
            `LibriSpeech WER ${percent(corpus.rate)}, was ${percent(wasCorpus)}`
          );
        }
      }
      break;
    }
    case 'translation': {
      const value = chrf(q.text, q.reference);
      check(value >= L.chrf, `chrF ${fixed(value, 1)}`);
      if (drift) {
        const was = chrf(base.text, base.reference);
        compare(was - value <= L.chrfDrift, `chrF was ${fixed(was, 1)}`);
      }
      break;
    }
    case 'generation': {
      const value = repetition(q.text);
      check(value <= L.repetition, `repetition ${fixed(value)}`, 'warn');
      if (drift) {
        const similarity = chrf(q.text, base.text);
        compare(
          similarity >= L.generationDrift,
          `chrF vs baseline ${fixed(similarity, 1)}`,
          'warn'
        );
      }
      break;
    }
    case 'labels': {
      if (!drift) break;
      const was = base.top.map((entry) => entry.label);
      const now = q.top.map((entry) => entry.label);
      compare(now[0] === was[0], `top-1 ${now[0]}${now[0] === was[0] ? '' : ` (was ${was[0]})`}`);
      const kept = now.filter((label) => was.includes(label)).length;
      compare(kept >= Math.min(L.topOverlap, was.length), `top-5 overlap ${kept}`);
      break;
    }
    case 'detections': {
      if (!drift) break;
      const keep = (list) => list.filter((entry) => entry.confidence >= L.minConfidence);
      const { f1, pairs } = matchDetections(keep(q.detections), keep(base.detections));
      compare(f1 >= L.boxF1, `box F1 ${fixed(f1)}`);
      // A box can survive while its mask collapses, so instance masks are
      // compared by area too.
      const areaShifts = pairs
        .filter(([now, was]) => now.maskArea !== undefined && was.maskArea !== undefined)
        .map(([now, was]) =>
          was.maskArea ? Math.abs(now.maskArea / was.maskArea - 1) : now.maskArea ? Infinity : 0
        );
      if (areaShifts.length) {
        const worst = Math.max(...areaShifts);
        compare(worst <= L.maskAreaDrift, `mask area ${fixed(100 * worst, 0)}% off`);
      }
      const shifts = [];
      for (const [now, was] of pairs) {
        if (!now.landmarks) continue;
        const diagonal = Math.hypot(was.box[2] - was.box[0], was.box[3] - was.box[1]) || 1;
        for (const [name, [x, y]] of Object.entries(now.landmarks)) {
          const old = was.landmarks?.[name];
          if (old) shifts.push(Math.hypot(x - old[0], y - old[1]) / diagonal);
        }
      }
      if (shifts.length) {
        const mean = shifts.reduce((a, b) => a + b, 0) / shifts.length;
        compare(mean <= L.landmarkShift, `landmark shift ${fixed(mean, 3)}`);
      }
      break;
    }
    case 'segmentation': {
      // Every model here labels a person in front of a backdrop, so a mask
      // that covers nearly all or none of the photo is broken without a
      // baseline to say so.
      const background = q.labels.indexOf('background');
      if (background >= 0) {
        const share = q.map.filter((i) => i >= 0 && i !== background).length / q.map.length;
        check(share >= L.foreground[0] && share <= L.foreground[1], `foreground ${fixed(share)}`);
      }
      if (!drift) break;
      let same = 0;
      for (let i = 0; i < q.map.length; i++) {
        if (q.labels[q.map[i]] === base.labels[base.map[i]]) same++;
      }
      compare(
        same / q.map.length >= L.labelAgreement,
        `label agreement ${fixed(same / q.map.length)}`
      );
      break;
    }
    case 'texts': {
      const now = q.texts.join(' ').trim();
      check(now.toLowerCase().includes(L.ocrWord), `reads "${now}"`);
      if (!drift) break;
      const was = base.texts.join(' ').trim();
      // chrF of two empty strings is 0, but no text twice is no change.
      if (!now && !was) {
        compare(true, 'no text in either run');
        break;
      }
      const value = chrf(now, was);
      compare(value >= L.ocrDrift, `chrF vs baseline ${fixed(value, 1)}`);
      break;
    }
    case 'image': {
      if (!drift) break;
      const value = psnr(q.thumbnail, base.thumbnail);
      compare(value >= L.psnr, `PSNR ${fixed(value, 1)} dB`);
      break;
    }
    case 'map': {
      if (!drift) break;
      const value = pearson(q.map, base.map);
      compare(value >= L.correlation, `correlation ${fixed(value, 3)}`);
      break;
    }
    case 'embedding': {
      if (q.paraphrase !== undefined) {
        check(
          q.paraphrase - q.unrelated >= L.embeddingMargin,
          `paraphrase ${fixed(q.paraphrase)} vs unrelated ${fixed(q.unrelated)}`
        );
      }
      if (drift) {
        const value = cosine(q.vector, base.vector);
        compare(value >= L.cosine, `cosine vs baseline ${fixed(value, 4)}`);
        // EmbeddingGemma also embeds the photo and the speech clip.
        for (const media of ['image', 'audio']) {
          if (!q[media] || !base[media]) continue;
          const similarity = cosine(q[media], base[media]);
          compare(similarity >= L.cosine, `${media} cosine vs baseline ${fixed(similarity, 4)}`);
        }
      }
      break;
    }
    case 'scores': {
      check(
        q.relevant > q.unrelated,
        `relevant ${fixed(q.relevant)} vs unrelated ${fixed(q.unrelated)}`
      );
      if (drift) {
        const moved = Math.max(
          Math.abs(q.relevant - base.relevant),
          Math.abs(q.unrelated - base.unrelated)
        );
        compare(moved <= L.scoreDrift, `score drift ${fixed(moved, 3)}`);
      }
      break;
    }
    case 'spans': {
      check(q.spans.length > 0, `${q.spans.length} spans`);
      if (drift) {
        const value = spanF1(q.spans, base.spans);
        compare(value >= L.spanF1, `span F1 ${fixed(value)}`);
      }
      break;
    }
    case 'segments': {
      const voiced = q.segments.reduce((sum, [start, end]) => sum + end - start, 0);
      check(voiced > 0, `${fixed(voiced, 1)} s voiced of ${fixed(q.durationS, 1)} s`);
      if (drift) {
        const value = segmentIou(q.segments, base.segments);
        compare(value >= L.segmentIou, `speech IoU ${fixed(value)}`);
      }
      break;
    }
    case 'audio': {
      check(
        q.finite && q.durationS > 0 && q.rms >= L.minRms,
        `${fixed(q.durationS)} s, RMS ${fixed(q.rms, 3)}`
      );
      if (drift) {
        const length = Math.abs(q.durationS / base.durationS - 1);
        const loudness = Math.abs(q.rms / base.rms - 1);
        compare(length <= L.durationDrift, `duration ${fixed(100 * length, 0)}% off`);
        compare(loudness <= L.rmsDrift, `RMS ${fixed(100 * loudness, 0)}% off`);
      }
      break;
    }
    default:
      check(false, `unknown kind ${q.kind}`, 'warn');
  }
  if (base && !drift)
    out.push({ level: 'warn', text: 'baseline not comparable (kind or version)' });
  return out;
}

/**
 * Limits for comparing two backends of one model in the same run. Looser than
 * run-to-run drift, since backends legitimately differ in precision.
 */
export const CROSS_LIMITS = {
  ...LIMITS,
  werDrift: 0.05,
  corpusWerDrift: 0.02,
  boxF1: 0.6,
  // Low-confidence detections (a tie at 0.3-0.4) come and go between
  // precisions; only confident ones are expected on every backend.
  minConfidence: 0.5,
  maskAreaDrift: 0.3,
  landmarkShift: 0.08,
  labelAgreement: 0.85,
  psnr: 20,
  correlation: 0.95,
  cosine: 0.95,
  scoreDrift: 0.1,
  spanF1: 0.6,
  segmentIou: 0.8,
  durationDrift: 0.25,
  rmsDrift: 0.5,
};

/** Kinds whose outputs may differ across backends without being wrong. */
const NOT_CROSS_COMPARED = new Set(['generation', 'texts', 'translation']);

/**
 * Compares each backend of a model with its XNNPACK variant in the same run.
 * A file broken from its first export passes run-to-run drift, because the
 * baseline is broken too, but it still disagrees with the other backends.
 * @param run A run, as `loadRun` returns it.
 * @returns One row per compared variant.
 */
export function crossBackend(run) {
  const groups = new Map();
  for (const entry of run.cases) {
    if (!entry.quality || entry.quality.kind === 'error' || !entry.model) continue;
    if ((entry.progress?.repeat ?? 1) !== 1) continue;
    const model = entry.model.split('.').slice(0, -1).join('.');
    if (!groups.has(model)) groups.set(model, []);
    groups.get(model).push(entry);
  }
  const rows = [];
  for (const entries of groups.values()) {
    const cpu = entries.filter((entry) => entry.backend === 'xnnpack');
    const reference = cpu.find((entry) => /fp32/i.test(entry.precision ?? '')) ?? cpu[0];
    if (!reference || NOT_CROSS_COMPARED.has(reference.quality.kind)) continue;
    for (const entry of entries) {
      if (entry === reference) continue;
      const findings = score(entry.quality, reference.quality, CROSS_LIMITS).filter((f) => f.drift);
      if (!findings.length) continue;
      const level = findings.some((f) => f.level === 'fail') ? 'fail' : 'ok';
      const text = findings.map((f) => (f.level === 'ok' ? f.text : `${f.text} [${f.level}]`));
      rows.push({
        level,
        id: entry.id,
        kind: entry.quality.kind,
        text: `vs ${reference.id.split('/').pop()}: ${text.join('; ')}`,
      });
    }
  }
  return rows;
}

const firstRepeat = (run) =>
  new Map(run.cases.filter((entry) => entry.quality).map((entry) => [entry.id, entry.quality]));

/**
 * Scores a candidate run against an optional baseline.
 * @param candidateRun The run being checked, as `loadRun` returns it.
 * @param baselineRun The run it is compared with, or undefined.
 * @returns One `{ level, id, kind, text }` row per case, and the counts per
 * level. `none` means the case had nothing it could be scored on.
 */
export function compareRuns(candidateRun, baselineRun) {
  const candidate = firstRepeat(candidateRun);
  const baseline = baselineRun ? firstRepeat(baselineRun) : new Map();
  const rows = [];
  for (const [id, q] of candidate) {
    const findings = score(q, baseline.get(id));
    const level = findings.some((f) => f.level === 'fail')
      ? 'fail'
      : findings.some((f) => f.level === 'warn')
        ? 'warn'
        : findings.length
          ? 'ok'
          : 'none';
    const text = findings.map((f) => (f.level === 'ok' ? f.text : `${f.text} [${f.level}]`));
    rows.push({ level, id, kind: q.kind, text: text.join('; ') || 'needs a baseline' });
  }
  // A case the baseline scored and the candidate did not is a regression,
  // whether the candidate failed to load it or ran it without the check.
  for (const [id, was] of baseline) {
    if (candidate.has(id)) continue;
    const entry = candidateRun.cases.find((c) => c.id === id && (c.progress?.repeat ?? 1) === 1);
    const text = !entry
      ? 'not in the candidate run'
      : entry.status !== 'ok'
        ? `${entry.status}: ${entry.error ?? 'no detail'}`
        : 'ran without a quality summary';
    rows.push({ level: 'fail', id, kind: was.kind, text });
  }
  rows.push(...crossBackend(candidateRun));
  const counts = { ok: 0, warn: 0, fail: 0, none: 0 };
  for (const row of rows) counts[row.level]++;
  return { rows, counts };
}

function main(argv) {
  const [candidatePath, baselinePath] = argv;
  if (!candidatePath) {
    console.error('usage: compare-quality.mjs <run.jsonl> [baseline.jsonl]');
    process.exit(2);
  }
  const { rows, counts } = compareRuns(
    loadRun(candidatePath),
    baselinePath ? loadRun(baselinePath) : undefined
  );
  for (const row of rows) {
    console.log(`${row.level.toUpperCase().padEnd(4)} ${row.id}  ${row.kind}  ${row.text}`);
  }
  console.log(
    `\n${counts.ok} ok, ${counts.warn} warn, ${counts.fail} fail, ${counts.none} not scored`
  );
  const scored = counts.ok + counts.warn + counts.fail;
  if (scored === 0) {
    console.error(
      'nothing was scored: no quality summaries' +
        (counts.none ? ' with a check that runs alone' : '')
    );
    process.exit(1);
  }
  process.exit(counts.fail ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
