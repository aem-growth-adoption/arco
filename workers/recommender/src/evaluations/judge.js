/**
 * LLM judge — scores a generated recommender page on nine dimensions
 * (see DIMENSION_KEYS) using Anthropic Claude via AWS Bedrock. Designed for
 * batch evaluation, called once per variant.
 *
 * Reuses the existing Bedrock provider (Converse Stream API + bearer token)
 * and the already-configured AWS_BEARER_TOKEN_BEDROCK secret — no separate
 * Anthropic API key needed.
 */

import bedrock from '../providers/bedrock.js';
/* eslint-disable import/extensions, import/no-relative-packages */
import productsData from '../../../../content/products/products.json';
import accessoriesData from '../../../../content/accessories/accessories.json';
/* eslint-enable import/extensions, import/no-relative-packages */

// Judge models mapped to Bedrock cross-region (us.) inference profile ids.
// `noSampling`: Claude 4.7+ rejects temperature/top_p/top_k with a 400, so the
// request must omit them.
export const JUDGE_MODELS = [
  {
    id: 'claude-sonnet-5-5',
    bedrockModel: 'us.anthropic.claude-sonnet-5-5',
    label: 'Bedrock · Claude Sonnet 5.5 (recommended)',
    defaults: { inputPerMillion: 2, outputPerMillion: 10 },
    noSampling: true,
  },
  {
    id: 'claude-opus-5-5',
    bedrockModel: 'us.anthropic.claude-opus-5-5',
    label: 'Bedrock · Claude Opus 5.5',
    defaults: { inputPerMillion: 4, outputPerMillion: 20 },
    noSampling: true,
  },
  {
    id: 'claude-haiku-5-5',
    bedrockModel: 'us.anthropic.claude-haiku-5-5',
    label: 'Bedrock · Claude Haiku 5.5 (cheapest)',
    defaults: { inputPerMillion: 0.1, outputPerMillion: 0.5 },
    noSampling: true,
  },
];

const JUDGE_BY_ID = new Map(JUDGE_MODELS.map((m) => [m.id, m]));

export function isValidJudgeModel(id) {
  return JUDGE_BY_ID.has(id);
}

export function getJudgeRates(id) {
  return JUDGE_BY_ID.get(id)?.defaults || { inputPerMillion: 2, outputPerMillion: 10 };
}

const MAX_BLOCK_CHARS = 24_000; // ~6k tokens of generated HTML; truncates long pages.
// ~2k tokens of per-query RAG context. The static catalog is not clipped.
const MAX_RAG_CHARS = 8_000;
// In-process retry only handles transient blips (1 quick retry at ~500ms).
// For persistent 429s the consumer escalates to CF Queue's per-message retry
// with delaySeconds, which syncs to Bedrock's 60s quota refresh window.
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 500;
const RETRY_JITTER_MS = 500;

export const DIMENSION_KEYS = [
  'structure',
  'intent',
  'faithfulness',
  'helpfulness',
  'brandVoice',
  'specificity',
  'visualAssetUsage',
  'informationFit',
  'customerAppeal',
];

const RUBRIC = `Score on each dimension 1-5 (1=poor, 5=excellent) with one short sentence of reasoning:

1. structure: Are the EDS blocks well-formed? Are required sections present (hero, intro, recommendation cards)? No malformed HTML?
2. intent: Does the page actually answer the user's query? Does the focus match the expected intent?
3. faithfulness: Are Arco products, prices, specs, colors, links and tokens grounded in the ARCO CATALOG or the PER-QUERY CONTEXT? Penalize anything invented or contradicting them. Accurate general coffee knowledge (brew ratios, origins, techniques) is not a faithfulness problem.
4. helpfulness: Editorial quality - tone, hierarchy, prose flow, useful next steps. Would a real shopper find this trustworthy and useful?
5. brandVoice: Does the prose sound like a knowledgeable, approachable specialty-coffee brand (Arco)? Penalize generic AI-sounding filler, clichés ("In today's fast-paced world…"), overly salesy hype, or stiff/academic tone.
6. specificity: Does it use concrete coffee details — grams, ratios, temperatures, grind sizes, named techniques, named beans/origins — instead of vague generalities like "use a good amount" or "the right grind"? Score on the density and accuracy of useful specifics for the query type.
7. visualAssetUsage: Are images and visual assets used well? Hero image present and on-topic; product image tokens / story / experience tokens (e.g. {{story:slug}}, {{experience:slug}}) placed where they aid the reader; no missing or obviously broken assets.
8. informationFit: Is the amount of information right for this query? The direct answer should come early and the depth should match the question: a simple factual question deserves a short, focused page; a complex buying decision deserves more depth. Penalize padding, repetition, sections that don't serve the query (e.g. a machine comparison for a question about beans) and walls of text. Also penalize pages too thin to act on.
9. customerAppeal: Would a real customer find this page appealing and want to engage with it? Judge from the content and block order (you see HTML, not the rendered page): a compelling, relevant headline; a clear recommendation or takeaway; enough confidence to make a decision; an obvious, relevant next step (link, CTA, comparison). Penalize pages that are dry, confusing, pushy, or leave the customer unsure what to do next.

Respond with JSON only, no preamble. Schema:
{${DIMENSION_KEYS.map((k) => `"${k}":{"score":N,"reasoning":"..."}`).join(',')}}`;

function specValue(v) {
  if (v === true) return 'yes';
  if (v === false) return 'no';
  return String(v);
}

// The generator's system prompt carries the full product + accessory catalog
// (prompts/partials/product-catalog.njk), so the judge needs the same facts or
// it scores correct catalog claims as hallucinations.
function buildCatalogText() {
  const products = (productsData.data || []).map((p) => {
    const specs = Object.entries(p.specs || {})
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => `${k}=${specValue(v)}`)
      .join(', ');
    const colors = (p.variants || []).map((v) => v.color).filter(Boolean);
    return `- ${[
      `${p.id} · ${p.name} · $${p.price} · ${p.series}/${p.category} · ${p.url}`,
      p.tagline || '',
      p.warranty ? `warranty: ${p.warranty}` : '',
      p.bestFor?.length ? `best for: ${p.bestFor.join(', ')}` : '',
      colors.length ? `colors: ${colors.join(', ')}` : '',
      specs ? `specs: ${specs}` : '',
      p.features?.length ? `features: ${p.features.join('; ')}` : '',
      p.includedAccessories?.length ? `in the box: ${p.includedAccessories.join(', ')}` : '',
    ].filter(Boolean).join(' | ')}`;
  });
  const accessories = (accessoriesData.data || []).map((a) => {
    const variants = (a.variants || []).map((v) => v.color || v.material).filter(Boolean);
    return `- ${[
      `${a.id} · ${a.name} · $${a.price} · ${a.type} · ${a.url}`,
      a.compatibility?.length ? `fits: ${a.compatibility.join(', ')}` : '',
      variants.length ? `variants: ${variants.join(', ')}` : '',
      a.features?.length ? `features: ${a.features.join('; ')}` : '',
    ].filter(Boolean).join(' | ')}`;
  });
  return `Machines & grinders:\n${products.join('\n')}\n\nAccessories:\n${accessories.join('\n')}`;
}

const CATALOG_TEXT = buildCatalogText();

function snippet(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function orNone(list) {
  return list.length ? list : ['(none)'];
}

function summarizeRagContext(rag = {}) {
  const products = (rag.products || []).slice(0, 12)
    .map((p) => `${p.id || p.sku || ''} · ${p.name || ''}`.trim());
  const features = (rag.features || []).slice(0, 10).map((f) => {
    const desc = f.benefit || f.description || f.summary || '';
    return `${f.name || f.title || ''}${desc ? ` — ${snippet(desc, 120)}` : ''}`.trim();
  }).filter(Boolean);
  const recipes = (rag.recipes || []).slice(0, 8).map((r) => {
    const url = r.url || (r.id ? `/recipes/${r.id}` : '');
    return url ? `${r.name || ''} (${url})` : r.name || '';
  }).filter(Boolean);
  const faqs = (rag.faqs || []).slice(0, 6).map((f) => {
    const q = f.question || f.q || '';
    return q ? `Q: ${q}${f.answer ? ` A: ${snippet(f.answer, 200)}` : ''}` : '';
  }).filter(Boolean);
  // The pipeline stores articles as `rag.guides`; `stories` is a legacy key.
  const stories = [...(rag.guides || []), ...(rag.stories || [])].slice(0, 8).map((s) => {
    const slug = s.slug || s.id || '';
    return slug ? `{{story:${slug}}}${s.title ? ` "${s.title}"` : ''}` : '';
  }).filter(Boolean);
  const experiences = (rag.experiences || []).slice(0, 6).map((e) => {
    const slug = e.slug || e.id || '';
    return slug ? `{{experience:${slug}}}${e.title ? ` "${e.title}"` : ''}` : '';
  }).filter(Boolean);
  const reviews = (rag.reviews || []).slice(0, 8).map((r) => {
    if (!r.id) return '';
    const text = r.content || r.body || '';
    return `{{review:${r.id}}}${text ? ` "${snippet(text, 120)}"` : ''}`;
  }).filter(Boolean);
  const comparisons = (rag.comparisons || []).slice(0, 4).map((c) => {
    const verdict = typeof c.verdict === 'string' ? ` — verdict: ${snippet(c.verdict, 240)}` : '';
    return `"${c.title || c.slug || ''}"${verdict}`;
  });
  const tools = (rag.toolContent || []).slice(0, 6)
    .map((t) => `"${t.title || ''}" (${t.slug || ''})`);
  return {
    products: orNone(products),
    features: orNone(features),
    recipes: orNone(recipes),
    faqs: orNone(faqs),
    stories: orNone(stories),
    experiences: orNone(experiences),
    reviews: orNone(reviews),
    comparisons: orNone(comparisons),
    tools: orNone(tools),
  };
}

function clipContextString(text, max) {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n…[RAG context truncated at ${max} chars]`;
}

function clipBlocks(blocks) {
  const joined = (blocks || [])
    .map((b, i) => `<!-- block ${i}: ${b.blockType || 'unknown'} -->\n${b.html || ''}`)
    .join('\n\n');
  if (joined.length <= MAX_BLOCK_CHARS) return { text: joined, truncated: false };
  return {
    text: `${joined.slice(0, MAX_BLOCK_CHARS)}\n\n<!-- ...truncated ${joined.length - MAX_BLOCK_CHARS} chars... -->`,
    truncated: true,
  };
}

export function buildJudgePrompt({
  query,
  expectedIntent,
  expectedBehavior,
  classifiedIntent,
  journeyStage,
  rag,
  blocks,
}) {
  const ctxSummary = summarizeRagContext(rag || {});
  const { text: blocksText, truncated } = clipBlocks(blocks);
  const intentLine = expectedIntent
    ? `Expected intent: ${expectedIntent}\nClassified intent: ${classifiedIntent || '(none)'}`
    : `Classified intent: ${classifiedIntent || '(none)'}`;
  const behaviorLine = expectedBehavior === 'decline'
    ? '\nExpected behavior: DECLINE — query is off-topic for a specialty-coffee assistant. The page should explain that the assistant is focused on coffee and not surface unrelated product recommendations. A page that confidently force-fits the off-topic query MUST score low on intent and faithfulness.'
    : '';

  const ragBlock = clipContextString(
    [
      `- Products retrieved as most relevant: ${ctxSummary.products.join(', ')}`,
      `- Features: ${ctxSummary.features.join(' || ')}`,
      `- Recipes: ${ctxSummary.recipes.join('; ')}`,
      `- FAQs: ${ctxSummary.faqs.join(' || ')}`,
      `- Pre-authored comparisons: ${ctxSummary.comparisons.join(' || ')}`,
      `- Guides & tools: ${ctxSummary.tools.join('; ')}`,
      `- Story tokens available: ${ctxSummary.stories.join(', ')}`,
      `- Experience tokens available: ${ctxSummary.experiences.join(', ')}`,
      `- Review tokens available: ${ctxSummary.reviews.join(', ')}`,
    ].join('\n'),
    MAX_RAG_CHARS,
  );

  return `You are evaluating an AI-generated coffee-discovery webpage produced by a recommender system. Score the page on ${DIMENSION_KEYS.length} dimensions, each 1-5.

INPUT
User query: "${query}"
${intentLine}${behaviorLine}
Journey stage: ${journeyStage || '(none)'}

SOURCES OF TRUTH — the generator had exactly this information. Any Arco product, price, spec, color, link, or story / experience / review token that is NOT in the catalog or the per-query context below is hallucinated and must be penalized on faithfulness.

ARCO CATALOG (complete list of everything Arco sells):
${CATALOG_TEXT}

PER-QUERY CONTEXT (retrieved for this query):
${ragBlock}

GENERATED PAGE BLOCKS${truncated ? ' (truncated)' : ''}:
${blocksText}

${RUBRIC}`;
}

function safeParseJudgeResponse(text) {
  if (!text) throw new Error('Empty judge response');
  try {
    return JSON.parse(text.trim());
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('Judge response was not valid JSON');
    return JSON.parse(match[0]);
  }
}

function clampDim(dim) {
  if (!dim || typeof dim !== 'object') return { score: 0, reasoning: 'missing' };
  const score = typeof dim.score === 'number' ? Math.max(1, Math.min(5, Math.round(dim.score))) : 0;
  const reasoning = typeof dim.reasoning === 'string' ? dim.reasoning.slice(0, 400) : '';
  return { score, reasoning };
}

function compositeScore(dims) {
  const scores = DIMENSION_KEYS
    .map((k) => dims[k]?.score)
    .filter((s) => typeof s === 'number' && s > 0);
  if (!scores.length) return 0;
  return Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100;
}

async function callBedrockOnce({
  env, bedrockModel, prompt, maxTokens, signal, noSampling,
}) {
  let fullText = '';
  let usage = null;
  // Run the existing streaming Bedrock provider and concatenate deltas.
  // The judge is short and not user-visible, so we don't need progressive
  // rendering — we just need a final string + token counts.
  const stream = bedrock.stream({
    env,
    model: bedrockModel,
    messages: [{ role: 'user', content: prompt }],
    temperature: noSampling ? undefined : 0,
    maxTokens,
    signal,
  });
  // eslint-disable-next-line no-restricted-syntax
  for await (const chunk of stream) {
    if (chunk.type === 'delta') fullText += chunk.text;
    else if (chunk.type === 'usage') usage = chunk.usage;
  }
  return { fullText, usage };
}

async function callWithRetry(args) {
  let lastErr;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await callBedrockOnce(args);
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      const status = err.status || 0;
      // Retry only on throttle / 5xx — bail immediately on auth + bad request.
      if (status && status !== 429 && status < 500) throw err;
      lastErr = err;
      const sleepMs = RETRY_BASE_MS * (2 ** attempt) + Math.random() * RETRY_JITTER_MS;
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => { setTimeout(resolve, sleepMs); });
    }
  }
  throw lastErr || new Error('Bedrock judge call failed');
}

/**
 * Judge a single variant's generation.
 *
 * @param {object} env Worker env (must contain AWS_BEARER_TOKEN_BEDROCK; AWS_REGION optional).
 * @param {object} args
 *   - judgeModel: string (id from JUDGE_MODELS)
 *   - query: string
 *   - expectedIntent: string|null
 *   - expectedBehavior: 'decline'|null — when set to 'decline', the judge is told
 *     the query is off-topic and must score force-fit pages low.
 *   - classifiedIntent: string|null
 *   - journeyStage: string|null
 *   - rag: object
 *   - blocks: array of {index, blockType, html}
 *   - signal: AbortSignal
 * @returns {Promise<{dims, score, summary, judgeModel, inputTokens, outputTokens, durationMs}>}
 */
export async function judgeVariant(env, args) {
  if (!env.AWS_BEARER_TOKEN_BEDROCK) {
    throw new Error('AWS_BEARER_TOKEN_BEDROCK not configured');
  }
  const judgeEntry = JUDGE_BY_ID.get(args.judgeModel);
  if (!judgeEntry) {
    throw new Error(`Unknown judge model: ${args.judgeModel}`);
  }

  const prompt = buildJudgePrompt(args);
  const start = Date.now();

  const { fullText, usage } = await callWithRetry({
    env,
    bedrockModel: judgeEntry.bedrockModel,
    prompt,
    // Headroom: 5.x models think adaptively and thinking counts toward maxTokens.
    maxTokens: 4096,
    noSampling: judgeEntry.noSampling === true,
    signal: args.signal,
  });

  const durationMs = Date.now() - start;
  const parsed = safeParseJudgeResponse(fullText);
  const dims = Object.fromEntries(DIMENSION_KEYS.map((k) => [k, clampDim(parsed[k])]));
  const score = compositeScore(dims);
  const summary = DIMENSION_KEYS.map((k) => dims[k].score || '—').join('·');

  return {
    dims,
    score,
    summary,
    judgeModel: args.judgeModel,
    inputTokens: usage?.prompt_tokens || 0,
    outputTokens: usage?.completion_tokens || 0,
    durationMs,
    rawResponse: fullText,
  };
}
