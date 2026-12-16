import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { compareCase, foldRepeats } from './compare.mjs';

const entry = (overrides) => ({
  status: 'ok',
  units: 64,
  pipeline: { median: 100, iqr: 1 },
  memory: { baselineMb: 150, loadedMb: 1100, peakMb: 1200, disposedMb: 170 },
  ...overrides,
});
const verdicts = (rows) => Object.fromEntries(rows.map((row) => [row.metric, row.verdict]));

test('compare fails a slower prefill at the same token count', () => {
  const prefill = (ms, tokens = 1000) => ({ long: { tokens, ms: { median: ms, iqr: 5 } } });
  const before = entry({ prefill: prefill(400) });
  assert.equal(
    verdicts(compareCase(before, entry({ prefill: prefill(410) })))['prefill.long'],
    'same'
  );
  assert.equal(
    verdicts(compareCase(before, entry({ prefill: prefill(1000) })))['prefill.long'],
    'REGRESSED'
  );
  assert.equal(
    verdicts(compareCase(before, entry({ prefill: prefill(400, 990) })))['prefill.long'],
    'INCOMPARABLE'
  );
});

test('compare fails memory that does not come back after dispose', () => {
  const kept = (disposedMb) => entry({ memory: { ...entry().memory, disposedMb } });
  assert.equal(verdicts(compareCase(entry(), kept(200)))['memory.retained'], 'same');
  assert.equal(verdicts(compareCase(entry(), kept(1600)))['memory.retained'], 'REGRESSED');
});

test('foldRepeats takes retained memory per repeat, not from two medians', () => {
  const repeat = (baselineMb, disposedMb) =>
    entry({ id: 'llm', memory: { ...entry().memory, baselineMb, disposedMb } });
  const { cases } = foldRepeats({
    schemaVersion: 3,
    cases: [repeat(100, 500), repeat(300, 300), repeat(500, 500)],
  });
  assert.equal(cases[0].memory.retainedMb, 0);
  const zero = entry({ memory: { ...entry().memory, disposedMb: 150 } });
  assert.equal(verdicts(compareCase(zero, cases[0]))['memory.retained'], 'same');
});

test('the CLI runs from a path containing a space', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bench compare '));
  try {
    for (const file of ['compare.mjs', 'results.mjs']) {
      copyFileSync(fileURLToPath(new URL(file, import.meta.url)), join(dir, file));
    }
    const result = spawnSync(process.execPath, [join(dir, 'compare.mjs'), 'a.json', 'b.json']);
    assert.equal(result.status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
