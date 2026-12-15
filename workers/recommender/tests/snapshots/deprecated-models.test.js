/**
 * Deprecated catalog entries (models a provider no longer serves) and
 * no-access entries (offered, but not enabled for our account) stay in the
 * catalog, but can never be selected or run.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODEL_CATALOG, DEFAULT_CATALOG_ENTRY, findCatalogEntry, catalogAvailability, unavailableReason,
} from '../../src/providers/index.js';
import { getActiveLlmConfig, putActiveLlmConfig } from '../../src/llm-config.js';

const env = { CEREBRAS_API_KEY: 'x' };

function kv(initial) {
  const store = new Map(Object.entries(initial || {}));
  return {
    get: async (k, type) => {
      const v = store.get(k);
      if (v == null) return null;
      return type === 'json' ? JSON.parse(v) : v;
    },
    put: async (k, v) => { store.set(k, v); },
  };
}

test('retired Cerebras models are deprecated; current ones are not', () => {
  ['gemma-4-31b', 'llama3.1-8b', 'qwen-3-235b-a22b-instruct-2507', 'zai-glm-4.7'].forEach((m) => {
    assert.equal(findCatalogEntry('cerebras', m)?.deprecated, true, m);
  });
  ['gpt-oss-120b', 'inkling-2-small'].forEach((m) => {
    const entry = findCatalogEntry('cerebras', m);
    assert.ok(entry, m);
    assert.equal(catalogAvailability(entry, env).available, true, m);
  });
});

test('qwen-3.8-27b is listed but not enabled for our account', () => {
  const entry = findCatalogEntry('cerebras', 'qwen-3.8-27b');
  const res = catalogAvailability(entry, env);
  assert.equal(res.available, false);
  assert.equal(res.noAccess, true);
  assert.equal(res.deprecated, false);
  assert.match(unavailableReason(entry, env), /not enabled for our cerebras account/);
});

test('default catalog entry can run', () => {
  assert.equal(catalogAvailability(DEFAULT_CATALOG_ENTRY, env).available, true);
  assert.ok(MODEL_CATALOG.includes(DEFAULT_CATALOG_ENTRY));
});

test('deprecated entries are unavailable even with credentials', () => {
  const entry = findCatalogEntry('cerebras', 'llama3.1-8b');
  const res = catalogAvailability(entry, env);
  assert.equal(res.available, false);
  assert.equal(res.deprecated, true);
  assert.match(unavailableReason(entry, env), /deprecated/);
  assert.equal(unavailableReason(findCatalogEntry('cerebras', 'gpt-oss-120b'), env), null);
});

test('Model Settings rejects deprecated and no-access models', async () => {
  const dep = await putActiveLlmConfig({ CACHE: kv() }, { provider: 'cerebras', model: 'zai-glm-4.7' });
  assert.match(dep.error, /deprecated/);
  const noAccess = await putActiveLlmConfig({ CACHE: kv() }, { provider: 'cerebras', model: 'qwen-3.8-27b' });
  assert.match(noAccess.error, /not enabled/);
});

test('a stored deprecated model is ignored (falls back to the default)', async () => {
  const CACHE = kv({ 'llm-config:active': JSON.stringify({ provider: 'cerebras', model: 'gemma-4-31b' }) });
  assert.equal(await getActiveLlmConfig({ CACHE }), null);
});
