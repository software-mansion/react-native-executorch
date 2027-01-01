import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { review } from './approvals.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'bench-approval-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, 'approved');
  const output = join(dir, 'review');
  const id = 'classification/example-xnnpack';
  const quality = { kind: 'labels', v: 2, top: [{ label: 'cat', confidence: 0.9 }] };
  const entry = { id, status: 'ok', quality };
  const run = {
    platform: 'android',
    settings: { quality: 2 },
    inputSpecVersion: 1,
    plannedCases: [id],
    cases: [entry],
  };
  const check = (approve = false) => review(run, { approve, root, output });
  return {
    run,
    entry,
    check,
    path: join(root, 'android', id),
    artifact: join(output, 'android', id),
  };
}

test('verification writes received outputs and never changes the reviewed reference', (t) => {
  const { check, entry, path, artifact, run } = fixture(t);
  assert.match(check()[0].text, /Missing approval/);
  assert.ok(existsSync(artifact + '.received.json'));
  assert.ok(!existsSync(path + '.json'));
  assert.ok(check(true)[0].ok);
  const old = readFileSync(path + '.json', 'utf8');
  assert.ok(check()[0].ok);
  entry.quality.top[0].label = 'dog';
  assert.equal(check()[0].ok, false);
  assert.equal(readFileSync(path + '.json', 'utf8'), old);
  assert.ok(check(true)[0].ok);
  assert.ok(check()[0].ok);
  run.platform = 'ios';
  assert.match(check()[0].text, /Missing approval/);
});

test('missing, failed and unsupported cases block the entire approval', (t) => {
  const { check, run, path } = fixture(t);
  const id = 'task/other';
  run.plannedCases.push(id);
  assert.equal(check(true)[1].ok, false);
  for (const entry of [
    { status: 'error' },
    { status: 'skipped' },
    { status: 'ok' },
    { status: 'ok', quality: { kind: 'error', v: 2 } },
    { status: 'ok', quality: { kind: 'unknown', v: 2 } },
  ]) {
    run.cases[1] = { id, ...entry };
    assert.equal(check(true)[1].ok, false);
    assert.ok(!existsSync(path + '.json'));
  }
  run.plannedCases = [];
  assert.throws(() => check(true), /non-empty/);
});

test('input, quality and kind mismatches fail even when ordinary scoring would warn', (t) => {
  const { check, entry, run } = fixture(t);
  check(true);
  run.inputSpecVersion++;
  assert.equal(check()[0].ok, false);
  run.inputSpecVersion--;
  run.settings.quality = entry.quality.v = 3;
  assert.equal(check()[0].ok, false);
  run.settings.quality = entry.quality.v = 2;
  entry.quality.kind = 'map';
  assert.equal(check()[0].ok, false);
});

test('higher-resolution PSNR catches changes with identical pooled thumbnails', (t) => {
  const { check, entry, artifact } = fixture(t);
  const preview = Array.from({ length: 128 * 128 * 3 }, (_, i) =>
    Math.floor(i / 3) % 2 ? 255 : 0
  );
  entry.quality = { kind: 'image', v: 2, thumbnail: Array(768).fill(128), preview };
  assert.ok(check(true)[0].ok);
  assert.ok(check()[0].ok);
  preview.fill(128);
  const [result] = check();
  assert.equal(result.ok, false);
  assert.match(result.text, /preview PSNR/);
  for (const name of ['received', 'approved', 'diff'])
    assert.ok(existsSync(artifact + '.' + name + '.jpg'));
  preview.pop();
  assert.equal(check(true)[0].ok, false);
});

test('approving the same output preserves existing JSON formatting', (t) => {
  const { check, path } = fixture(t);
  check(true);
  const file = path + '.json';
  const compact = JSON.stringify(JSON.parse(readFileSync(file, 'utf8')));
  writeFileSync(file, compact);
  assert.ok(check(true)[0].ok);
  assert.equal(readFileSync(file, 'utf8'), compact);
});
