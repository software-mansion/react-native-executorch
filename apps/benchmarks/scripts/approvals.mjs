/** Review or explicitly approve a complete selection of device outputs. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import jpeg from 'jpeg-js';
import { LIMITS, psnr, score } from './compare-quality.mjs';
import { loadRun } from './results.mjs';

const EDGE = 128;

function encode(rgb) {
  if (
    rgb?.length !== EDGE * EDGE * 3 ||
    !rgb.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)
  ) {
    throw new Error('Invalid image preview. Collect with --quality-only');
  }
  const data = Buffer.alloc(EDGE * EDGE * 4, 255);
  for (let i = 0; i < rgb.length; i++) data[i + Math.floor(i / 3)] = rgb[i];
  return jpeg.encode({ data, width: EDGE, height: EDGE }, 95).data;
}

function decode(bytes) {
  const { data, width, height } = jpeg.decode(bytes, { formatAsRGBA: false });
  if (width !== EDGE || height !== EDGE) throw new Error('Incompatible preview size');
  return data;
}

function write(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

// Compare the same representation on both sides. Encoding the candidate too
// keeps a repeat of the approved image at zero error despite JPEG compression.
function compareImages(received, approved, output) {
  const now = decode(received);
  const was = decode(approved);
  const value = psnr(now, was);
  write(output + '.approved.jpg', approved);
  write(output + '.diff.jpg', encode(now.map((v, i) => Math.abs(v - was[i]))));
  return {
    level: value >= LIMITS.psnr ? 'ok' : 'fail',
    text: 'preview PSNR ' + value.toFixed(1) + ' dB',
  };
}

export function review(run, { approve, root, output }) {
  const { platform, plannedCases, settings, inputSpecVersion } = run;
  if (
    !['android', 'ios'].includes(platform) ||
    !Number.isInteger(inputSpecVersion) ||
    !Number.isInteger(settings?.quality) ||
    !Array.isArray(plannedCases) ||
    !plannedCases.length
  ) {
    throw new Error('Expected a non-empty run with a recorded plan and quality enabled');
  }
  const cases = new Map(
    run.cases
      .filter((c) => (c.progress?.repeat ?? 1) === 1 && c.status !== 'skipped')
      .map((c) => [c.id, c])
  );
  const plan = new Set(plannedCases);
  const pending = new Map();
  const results = [];
  for (const id of new Set([...plannedCases, ...cases.keys()])) {
    try {
      if (typeof id !== 'string' || !/^[a-z0-9-]+\/[a-z0-9-]+$/.test(id))
        throw new Error('Invalid case id');
      if (!plan.has(id)) throw new Error('Unexpected case outside the recorded plan');
      const entry = cases.get(id);
      if (!entry || entry.status !== 'ok') throw new Error(entry?.error ?? 'Missing result');
      const q = entry.quality;
      if (!q || q.kind === 'error' || q.v !== settings.quality)
        throw new Error(q?.error ?? 'Missing or incompatible quality summary');
      if (q.kind === 'labels' && !q.top?.[0]?.label) throw new Error('Missing top label');
      if (q.kind === 'image' && q.thumbnail?.length !== 16 * 16 * 3)
        throw new Error('Invalid thumbnail');
      const path = join(root, platform, id);
      const artifact = join(output, platform, id);
      const { preview, ...quality } = q;
      const snapshot = { inputSpecVersion, quality };
      const data = JSON.stringify(snapshot, null, 2) + '\n';
      const image = q.kind === 'image' ? encode(preview) : null;
      if (!approve) {
        write(artifact + '.received.json', data);
        if (image) write(artifact + '.received.jpg', image);
        if (!existsSync(path + '.json')) throw new Error('Missing approval');
      }
      // Self-comparison checks absolute limits and rejects unsupported kinds
      // before any approved file is replaced.
      const base = approve ? snapshot : JSON.parse(readFileSync(path + '.json', 'utf8'));
      if (
        base.inputSpecVersion !== inputSpecVersion ||
        base.quality.v !== q.v ||
        base.quality.kind !== q.kind
      ) {
        throw new Error('Incompatible input version, quality version or output kind');
      }
      const findings = score(quality, base.quality);
      if (!findings.some((f) => f.drift)) throw new Error('No comparison for ' + q.kind);
      if (image && !approve)
        findings.push(compareImages(image, readFileSync(path + '.jpg'), artifact));
      const ok = findings.every((f) => f.level === 'ok');
      results.push({ id, ok, text: findings.map((f) => f.text).join(', ') });
      if (approve) {
        // Preserve the repo formatter's compact arrays on a repeat approval.
        const file = path + '.json';
        const previous = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
        if (JSON.stringify(previous) !== JSON.stringify(snapshot)) pending.set(file, data);
        if (image) pending.set(path + '.jpg', image);
      }
    } catch (error) {
      results.push({ id, ok: false, text: error.message });
    }
  }
  if (results.every((r) => r.ok)) {
    for (const [path, data] of pending) {
      write(path, data);
    }
  }
  return results;
}

if (import.meta.main) {
  const [command, path, extra] = process.argv.slice(2);
  if (!['verify', 'approve'].includes(command) || !path || extra) {
    console.error('usage: yarn bench:verify|bench:approve <run.jsonl>');
    process.exit(2);
  }
  const approve = command === 'approve';
  const output = path + '.review';
  const results = review(loadRun(path), {
    approve,
    root: join(import.meta.dirname, '../approved'),
    output,
  });
  for (const { id, ok, text } of results) console.log(ok ? 'PASS' : 'FAIL', id, text);
  if (!approve) console.log('Review artifacts:', output);
  if (results.some((r) => !r.ok)) {
    if (approve) console.error('No approvals written');
    process.exitCode = 1;
  } else if (approve) console.log('Approved', results.length, 'outputs');
}
