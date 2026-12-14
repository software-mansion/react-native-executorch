import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compareCase } from './compare.mjs';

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
