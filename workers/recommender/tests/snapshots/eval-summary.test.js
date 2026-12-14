/**
 * Unit tests for the eval run summary speed + token metrics.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSummaryFromD1 } from '../../src/evaluations/runner.js';

const models = [{ provider: 'cerebras', model: 'm', label: 'M' }];
const experiments = [{ id: 'e1' }, { id: 'e2' }, { id: 'e3' }];
const variant = (experimentId, extra) => ({
  experiment_id: experimentId,
  provider: 'cerebras',
  model: 'm',
  status: 'complete',
  max_tokens: 5120,
  evaluator_notes: null,
  evaluator_score: null,
  ...extra,
});

test('summary reports tokens/s, per-page tokens, page-time percentiles', () => {
  const { perModel, totalInputTokens, totalOutputTokens } = buildSummaryFromD1(models, experiments, [
    variant('e1', {
      duration_ms: 1000, time_to_first_token_ms: 500, input_tokens: 10000, output_tokens: 2000,
    }),
    variant('e2', {
      duration_ms: 2000, time_to_first_token_ms: 700, input_tokens: 12000, output_tokens: 3000,
    }),
    // Failed page that ran into the output cap: counts toward totals and limit hits only.
    variant('e3', {
      status: 'error', duration_ms: 4000, input_tokens: 14000, output_tokens: 5120,
    }),
  ]);
  const m = perModel[0];
  assert.equal(m.avgTokensPerSec, 1750); // mean of 2000/s and 1500/s
  assert.equal(m.avgInputTokens, 11000);
  assert.equal(m.avgOutputTokens, 2500);
  assert.equal(m.medianDurationMs, 1000);
  assert.equal(m.p95DurationMs, 2000);
  assert.equal(m.avgDurationMs, 1500);
  assert.equal(m.tokenLimitHits, 1);
  assert.equal(m.errors, 1);
  assert.equal(m.inputTokens, 36000);
  assert.equal(m.outputTokens, 10120);
  assert.equal(totalInputTokens, 36000);
  assert.equal(totalOutputTokens, 10120);
});

test('summary speed metrics are null when nothing completed', () => {
  const { perModel } = buildSummaryFromD1(models, experiments, []);
  const m = perModel[0];
  assert.equal(m.avgTokensPerSec, null);
  assert.equal(m.p95DurationMs, null);
  assert.equal(m.avgOutputTokens, null);
  assert.equal(m.tokenLimitHits, 0);
});
