/**
 * Cerebras provider — wraps @cerebras/cerebras_cloud_sdk with the normalized
 * async-iterable stream contract.
 */

// eslint-disable-next-line import/no-unresolved
import Cerebras from '@cerebras/cerebras_cloud_sdk';

/**
 * Models that accept reasoning_effort "none". gpt-oss-120b always reasons
 * (lowest level is "low"); other models keep their default when thinking is
 * null. An explicit effort (low/medium/high) is sent to models that take one.
 */
const EFFORT_NONE_MODELS = new Set(['inkling-2-small', 'qwen-3.8-27b', 'gemma-4-31b']);
const EFFORT_LEVEL_MODELS = new Set(['inkling-2-small', 'qwen-3.8-27b', 'gemma-4-31b', 'gpt-oss-120b']);

export function reasoningOpts(model, thinking, effort) {
  if (thinking === false) {
    if (EFFORT_NONE_MODELS.has(model)) return { reasoning_effort: 'none' };
    if (model === 'gpt-oss-120b') return { reasoning_effort: 'low' };
    return {};
  }
  if (effort && EFFORT_LEVEL_MODELS.has(model)) return { reasoning_effort: effort };
  return {};
}

async function* stream({
  env, model, messages, temperature, maxTokens, thinking, reasoningEffort, signal,
}) {
  if (!env.CEREBRAS_API_KEY) {
    const err = new Error('Cerebras API key is not configured.');
    err.status = 401;
    throw err;
  }
  const client = new Cerebras({ apiKey: env.CEREBRAS_API_KEY });

  const completion = await client.chat.completions.create({
    model,
    messages,
    max_tokens: maxTokens,
    temperature,
    ...reasoningOpts(model, thinking, reasoningEffort),
    stream: true,
    stream_options: { include_usage: true },
  }, { signal });

  let usage = null;
  // eslint-disable-next-line no-restricted-syntax
  for await (const chunk of completion) {
    const text = chunk.choices?.[0]?.delta?.content;
    if (text) yield { type: 'delta', text };
    if (chunk.usage) usage = chunk.usage;
    if (chunk.x_cerebras?.usage) usage = chunk.x_cerebras.usage;
  }
  if (usage) {
    const cached = usage.prompt_tokens_details?.cached_tokens || 0;
    yield {
      type: 'usage',
      usage: {
        ...usage,
        cache_read_tokens: cached,
        cache_write_tokens: 0,
      },
    };
  }
}

export default { id: 'cerebras', stream };
