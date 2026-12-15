/**
 * Per-model reasoning setting (Off / Model default / Low / Medium / High) for
 * evaluation runs, and how it maps onto Cerebras reasoning_effort.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reasoningToSettings } from '../../src/llm-config.js';
import { reasoningOpts } from '../../src/providers/cerebras.js';

test('reasoningToSettings maps UI levels to provider options', () => {
  assert.deepEqual(reasoningToSettings('off'), { thinking: false, reasoningEffort: null });
  assert.deepEqual(reasoningToSettings('default'), { thinking: null, reasoningEffort: null });
  assert.deepEqual(reasoningToSettings(null), { thinking: null, reasoningEffort: null });
  assert.deepEqual(reasoningToSettings('medium'), { thinking: true, reasoningEffort: 'medium' });
});

test('Cerebras: off uses none where supported, low for gpt-oss-120b', () => {
  assert.deepEqual(reasoningOpts('inkling-2-small', false, null), { reasoning_effort: 'none' });
  assert.deepEqual(reasoningOpts('qwen-3.8-27b', false, null), { reasoning_effort: 'none' });
  assert.deepEqual(reasoningOpts('gpt-oss-120b', false, null), { reasoning_effort: 'low' });
  assert.deepEqual(reasoningOpts('zai-glm-5.3-flash', false, null), { reasoning_effort: 'low' });
  assert.deepEqual(reasoningOpts('kimi-k2.7-code', false, null), {});
});

test('Cerebras: explicit effort is sent, default sends nothing', () => {
  assert.deepEqual(reasoningOpts('gpt-oss-120b', true, 'high'), { reasoning_effort: 'high' });
  assert.deepEqual(reasoningOpts('gpt-oss-120b', null, null), {});
  assert.deepEqual(reasoningOpts('unknown-model', true, 'high'), {});
});
