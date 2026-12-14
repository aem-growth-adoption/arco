/**
 * Unit tests for the eval judge prompt. The judge must see the same catalog
 * facts the generator sees, or correct claims get scored as hallucinations.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildJudgePrompt, DIMENSION_KEYS } from '../../src/evaluations/judge.js';

const basePrompt = (rag = {}) => buildJudgePrompt({
  query: 'compact espresso machine',
  rag,
  blocks: [{ blockType: 'hero', html: '<h1>Hi</h1>' }],
});

test('judge prompt includes the full catalog with specs the generator sees', () => {
  const prompt = basePrompt();
  // Nano is never retrieved here, but it is in the generator's system prompt.
  assert.match(prompt, /nano · Nano · \$649/);
  assert.match(prompt, /heatUpTime=3 minutes/);
  assert.match(prompt, /groupHead=42mm proprietary/);
  assert.match(prompt, /colors: Matte Black, Pearl White, Sage Green/);
  assert.match(prompt, /filtro · Filtro · \$349/);
  assert.match(prompt, /tamper-set · Tamper Set · \$89/);
});

test('judge prompt lists story tokens from rag.guides', () => {
  const prompt = basePrompt({
    guides: [{ slug: 'how-to-dial-in-espresso', title: 'Dial in espresso' }],
    reviews: [{ id: 'r-42', content: 'Great machine' }],
  });
  assert.match(prompt, /\{\{story:how-to-dial-in-espresso\}\} "Dial in espresso"/);
  assert.match(prompt, /\{\{review:r-42\}\}/);
});

test('judge rubric and schema cover all dimensions', () => {
  assert.ok(DIMENSION_KEYS.includes('informationFit'));
  assert.ok(DIMENSION_KEYS.includes('customerAppeal'));
  const prompt = basePrompt();
  assert.match(prompt, new RegExp(`on ${DIMENSION_KEYS.length} dimensions`));
  DIMENSION_KEYS.forEach((k) => {
    assert.ok(prompt.includes(`"${k}":{"score":N`), `schema has ${k}`);
    assert.match(prompt, new RegExp(`\\d\\. ${k}:`), `rubric has ${k}`);
  });
});
