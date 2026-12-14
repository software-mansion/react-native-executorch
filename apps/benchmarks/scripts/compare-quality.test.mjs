import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  chrf,
  compareRuns,
  corpusWer,
  crossBackend,
  matchDetections,
  repetition,
  score,
  segmentIou,
  wer,
} from './compare-quality.mjs';
import { decodeWav, squareResize } from './quality-inputs.mjs';

const JFK =
  'And so my fellow Americans, ask not what your country can do for you, ask what you can do for your country.';

test('wer ignores case and punctuation', () => {
  assert.equal(wer(JFK, JFK.toUpperCase().replace(/,/g, '')), 0);
  assert.equal(wer('a b c d', 'a x c'), 0.5);
});

test('chrf is 100 for identical text and low for unrelated text', () => {
  assert.equal(Math.round(chrf('No user data leaves.', 'No user data leaves.')), 100);
  assert.ok(chrf('The weather is nice.', 'No user data leaves the device.') < 35);
});

test('repetition separates a coherent answer from a loop', () => {
  const coherent =
    '1. Holding papers together: A paperclip can be used to hold together loose papers, such as ' +
    'newspaper clippings, documents, or notes. It can be placed between the pages of a book or ' +
    'between two sheets of paper to keep them together.\n\n2. Closing packages: A paperclip can be';
  // Phi-4 mini MLX int4, 64 greedy tokens: a known-broken export.
  const loop =
    '1. Fastening a tie or a bow tie.\n2. Tying a spare tire to a car.\n3. Tying a spare tire to a car. ' +
    '\n4. Tying a spare tire to a car. \n5. Tying a spare tire to a car. \n6. Tying a spare';
  assert.ok(repetition(coherent) < 0.1);
  assert.ok(repetition(loop) > 0.3);
});

test('detections match by label and IoU', () => {
  const person = { label: 'person', confidence: 0.9, box: [10, 10, 110, 210] };
  const shifted = { ...person, box: [14, 12, 112, 214] };
  assert.equal(matchDetections([person], [shifted]).f1, 1);
  assert.equal(matchDetections([person], [{ ...shifted, label: 'tie' }]).f1, 0);
});

test('segment IoU on a 10 ms grid', () => {
  assert.equal(segmentIou([[0, 1]], [[0, 1]]), 1);
  assert.equal(segmentIou([[0, 1]], [[0.5, 1.5]]), 1 / 3);
});

test('score fails a bad transcript and passes a good one', () => {
  const good = score({ v: 1, kind: 'transcript', text: JFK, reference: JFK });
  const bad = score({ v: 1, kind: 'transcript', text: 'thank you', reference: JFK });
  assert.ok(good.every((f) => f.level === 'ok'));
  assert.ok(bad.some((f) => f.level === 'fail'));
});

test('score flags a drifted embedding and an inverted ranking', () => {
  const base = { v: 1, kind: 'embedding', vector: [1, 0, 0], paraphrase: 0.8, unrelated: 0.1 };
  const drifted = { ...base, vector: [0, 1, 0], paraphrase: 0.1, unrelated: 0.8 };
  const levels = score(drifted, base).map((f) => f.level);
  assert.deepEqual(levels, ['fail', 'fail']);
  assert.ok(score(base, base).every((f) => f.level === 'ok'));
});

test('score fails a collapsed instance mask under an unchanged box', () => {
  const det = { label: 'person', confidence: 0.9, box: [10, 10, 110, 110], maskArea: 10000 };
  const base = { v: 1, kind: 'detections', detections: [det] };
  const collapsed = { ...base, detections: [{ ...det, maskArea: 0 }] };
  assert.ok(score(base, base).every((f) => f.level === 'ok'));
  assert.ok(score(collapsed, base).some((f) => f.level === 'fail'));
});

test('score fails OCR that misses the name tag, not drift between two empty runs', () => {
  const empty = { v: 1, kind: 'texts', texts: [] };
  assert.deepEqual(
    score(empty, empty).map((f) => f.level),
    ['fail', 'ok']
  );
  const read = { v: 1, kind: 'texts', texts: ['***', 'COMO HOPPER'] };
  assert.ok(score(read, read).every((f) => f.level === 'ok'));
});

test('compareRuns fails a baseline case the candidate did not score', () => {
  const quality = { v: 1, kind: 'labels', top: [{ label: 'cat' }] };
  const baseline = { cases: [{ id: 'a', status: 'ok', quality }] };
  const failed = { cases: [{ id: 'a', status: 'error', error: 'load failed' }] };
  const { rows, counts } = compareRuns(failed, baseline);
  assert.equal(counts.fail, 1);
  assert.match(rows[0].text, /load failed/);
});

test('compareRuns leaves a drift-only kind not scored without a baseline', () => {
  const run = { cases: [{ id: 'a', status: 'ok', quality: { v: 1, kind: 'labels', top: [] } }] };
  assert.deepEqual(compareRuns(run).counts, { ok: 0, warn: 0, fail: 0, none: 1 });
});

test('corpus WER weighs utterances by length, and the quiet clip is scored too', () => {
  const corpus = [
    { reference: 'a b c d e f g h', text: 'a b c d e f g h' },
    { reference: 'i j', text: 'i x' },
  ];
  assert.equal(corpusWer(corpus).rate, 0.1);
  const q = { v: 2, kind: 'transcript', text: JFK, reference: JFK, quietText: '[static]', corpus };
  const failed = score(q)
    .filter((f) => f.level === 'fail')
    .map((f) => f.text);
  assert.deepEqual(failed, ['quiet WER 1.00']);
  const drifted = { ...q, quietText: JFK, corpus: [corpus[0], { ...corpus[1], text: 'x x' }] };
  assert.ok(score(drifted, { ...q, quietText: JFK }).some((f) => f.drift && f.level === 'fail'));
});

test('score compares the image and audio embeddings of a multimodal embedder', () => {
  const base = { v: 2, kind: 'embedding', vector: [1, 0], image: [1, 0], audio: [0, 1] };
  assert.ok(score(base, base).every((f) => f.level === 'ok'));
  const findings = score({ ...base, image: [0, 1] }, base);
  assert.deepEqual(
    findings.filter((f) => f.level === 'fail').map((f) => f.text),
    ['image cosine vs baseline 0.0000']
  );
});

test('score bounds the foreground share of a segmentation', () => {
  const seg = (fg) => ({
    v: 2,
    kind: 'segmentation',
    labels: ['background', 'person'],
    map: Array.from({ length: 100 }, (_, i) => (i < fg ? 1 : 0)),
  });
  assert.ok(score(seg(60)).every((f) => f.level === 'ok'));
  assert.equal(score(seg(100))[0].level, 'fail');
});

test('crossBackend compares each backend with the model XNNPACK variant', () => {
  const entry = (backend, text) => ({
    id: `speech-to-text/whisper-tiny-${backend}`,
    model: `speechToText.WHISPER_TINY.${backend.toUpperCase()}`,
    backend,
    status: 'ok',
    quality: { v: 2, kind: 'transcript', text, reference: JFK },
  });
  const rows = crossBackend({
    cases: [entry('xnnpack', JFK), entry('vulkan', JFK), entry('mlx', 'and go my fellow')],
  });
  assert.deepEqual(
    rows.map((row) => [row.id.split('-').pop(), row.level]),
    [
      ['vulkan', 'ok'],
      ['mlx', 'fail'],
    ]
  );
});

test('quality inputs: square resize and WAV decode', () => {
  const src = { width: 4, height: 2, data: new Uint8Array(4 * 2 * 4).fill(200) };
  const out = squareResize(src, 3);
  assert.equal(out.length, 3 * 3 * 4);
  assert.ok(out.every((value) => value === 200));

  const pcm = Buffer.alloc(4);
  pcm.writeInt16LE(16384, 0);
  pcm.writeInt16LE(-32768, 2);
  const header = Buffer.alloc(36);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length - 8, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  const chunk = Buffer.alloc(8);
  chunk.write('data', 0);
  chunk.writeUInt32LE(pcm.length, 4);
  const { sampleRate, samples } = decodeWav(Buffer.concat([header, chunk, pcm]));
  assert.equal(sampleRate, 16000);
  assert.deepEqual([...samples], [0.5, -1]);
});
