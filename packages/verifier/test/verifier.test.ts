import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadRulepacksFromDir } from '@purescan/core';
import { computeJaccardOverlap, verifyAndEvaluate, type DatabaseCandidate, type LiveLabelEvidence } from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const index = loadRulepacksFromDir(resolve(__dirname, '../../../../data/rulepacks'));

const NOW_SEC = 1798711200; // Dec 31, 2026

function baseDb(overrides: Partial<DatabaseCandidate> = {}): DatabaseCandidate {
  return {
    source: 'open_food_facts_v2',
    barcode: '6281000000099',
    productName: { en: 'Vanilla Wafer', ar: 'ويفر فانيليا' },
    ingredients: ['Wheat Flour', 'Sugar', 'Cocoa Butter', 'Salt'],
    servingSizeG: 30,
    nutritionPer100g: { calories_kcal: 450, protein_g: 6, carbs_g: 65, fat_g: 18, sodium_mg: 120 },
    lastModifiedUnix: NOW_SEC - 30 * 86400, // 30 days ago
    provenance: { source: 'open_food_facts_v2', record_id: '6281000000099', revision: 7, retrieved_at: '2026-12-31T10:00:00Z' },
    ...overrides,
  };
}

test('1. Matching unresolved ingredients confirm the label without high safety confidence', () => {
  const live: LiveLabelEvidence = {
    ingredients: ['Wheat Flour', 'Sugar', 'Cocoa Butter', 'Salt'],
    servingSizeG: 30,
    ocrLegibility: 0.95,
  };
  const res = verifyAndEvaluate(baseDb(), live, {
    scanId: 'v1',
    inputMode: 'barcode',
    category: 'food',
    strictnessTier: 'moderate',
    nowUnixSec: NOW_SEC,
  }, index);

  assert.equal(res.verification.primary_source_of_truth, 'merged_verified');
  assert.equal(res.verification.conflict_detected, false);
  assert.equal(res.verification.confidence_tier, 'medium');
  assert.equal(res.verification.ingredient_overlap_ratio, 1);
});

test('2. Reformulation with newly added E171 triggers REFORMULATION_DETECTED and live label wins', () => {
  const live: LiveLabelEvidence = {
    ingredients: ['Wheat Flour', 'Sugar', 'Cocoa Butter', 'Salt', 'ثاني أكسيد التيتانيوم'],
    servingSizeG: 30,
    ocrLegibility: 0.92,
  };
  const res = verifyAndEvaluate(baseDb(), live, {
    scanId: 'v2',
    inputMode: 'label-vision',
    category: 'food',
    strictnessTier: 'standard',
    nowUnixSec: NOW_SEC,
  }, index);

  assert.equal(res.verification.conflict_detected, true);
  assert.ok(res.verification.conflicts.some((c) => c.code === 'REFORMULATION_DETECTED'));
  assert.equal(res.verification.primary_source_of_truth, 'live_label_ocr');
  assert.equal(res.toxicity.cap_applied, 35);
  assert.equal(res.toxicity.verdict, 'avoid');
});

test('3. Blurry OCR (<0.70 legibility) defers to recent DB record and emits LOW_OCR_QUALITY', () => {
  const live: LiveLabelEvidence = {
    ingredients: ['blurry text'],
    ocrLegibility: 0.55,
  };
  const res = verifyAndEvaluate(baseDb(), live, {
    scanId: 'v3',
    inputMode: 'label-vision',
    category: 'food',
    strictnessTier: 'moderate',
    nowUnixSec: NOW_SEC,
  }, index);

  assert.equal(res.verification.primary_source_of_truth, 'open_food_facts_v2');
  assert.ok(res.verification.conflicts.some((c) => c.code === 'LOW_OCR_QUALITY'));
});

test('4. Stale DB record (>24 months) without live label emits STALE_DB_RECORD & reduces confidence', () => {
  const staleDb = baseDb({ lastModifiedUnix: NOW_SEC - 900 * 86400 });
  const res = verifyAndEvaluate(staleDb, null, {
    scanId: 'v4',
    inputMode: 'barcode',
    category: 'food',
    strictnessTier: 'moderate',
    nowUnixSec: NOW_SEC,
  }, index);

  assert.ok(res.verification.conflicts.some((c) => c.code === 'STALE_DB_RECORD'));
  assert.ok(res.verification.confidence_score < 60);
});

test('5. Serving size mismatch (>10%) is flagged cleanly', () => {
  const live: LiveLabelEvidence = {
    ingredients: ['Wheat Flour', 'Sugar', 'Cocoa Butter', 'Salt'],
    servingSizeG: 45, // +50% vs DB 30g
    ocrLegibility: 0.95,
  };
  const res = verifyAndEvaluate(baseDb(), live, {
    scanId: 'v5',
    inputMode: 'barcode',
    category: 'food',
    strictnessTier: 'moderate',
    nowUnixSec: NOW_SEC,
  }, index);

  assert.ok(res.verification.conflicts.some((c) => c.code === 'SERVING_SIZE_MISMATCH'));
});

const options = { scanId: 'check', inputMode: 'barcode', category: 'food',
  strictnessTier: 'moderate', nowUnixSec: NOW_SEC } as const;

test('Unreadable OCR cannot remove database E171 or award agreement', () => {
  for (const live of [
    { ingredients: [], ocrLegibility: 1 },
    { ingredients: ['  ', '،'], ocrLegibility: 0.98 },
    { ingredients: ['Other'], ocrLegibility: NaN },
    { ingredients: ['Other'], ocrLegibility: 0.5 },
  ]) {
    const r = verifyAndEvaluate(baseDb({ ingredients: [' E171 '] }), live, options, index);
    assert.equal(r.toxicity.score, 35);
    assert.equal(r.verification.primary_source_of_truth, 'open_food_facts_v2');
    assert.equal(r.verification.ingredient_overlap_ratio, null);
    assert.ok(r.verification.conflicts.some(c => c.code === 'LOW_OCR_QUALITY'));
    assert.ok(r.verification.confidence_score < 80);
  }
});

test('Both empty and whitespace-only evidence lists are absent', () => {
  for (const ingredients of [[], ['  ']]) {
    const r = verifyAndEvaluate(baseDb({ ingredients }), { ingredients, ocrLegibility: 1 }, options, index);
    assert.equal(r.verification.ingredient_overlap_ratio, null);
    assert.ok(r.verification.conflicts.some(c => c.code === 'MISSING_INGREDIENTS'));
    assert.ok(r.verification.confidence_score < 50);
  }
});

test('Jaccard distinguishes missing evidence, exact boundaries and small deltas', () => {
  const ids = Array.from({ length: 1001 }, (_, i) => String(i));
  assert.equal(computeJaccardOverlap(new Set(), new Set()), null);
  assert.equal(computeJaccardOverlap(new Set(['a']), new Set(['b'])), 0);
  assert.equal(computeJaccardOverlap(new Set(ids), new Set(ids.slice(0, 750))), 750 / 1001);
  const compare = (n: number, servingSizeG: number) => verifyAndEvaluate(
    baseDb({ ingredients: ids.slice(0, 4) }), { ingredients: ids.slice(0, n), servingSizeG, ocrLegibility: 1 },
    options, index).verification.conflicts.map(c => c.code);
  assert.deepEqual(compare(3, 33), []);
  assert.deepEqual(compare(3, 33.1), ['SERVING_SIZE_MISMATCH']);
  assert.deepEqual(compare(2, 30), ['REFORMULATION_DETECTED']);
});

test('Risky ID changes trigger reformulation even when overlap exceeds 85%', () => {
  const ingredients = ['a','b','c','d','e','f','g','h'];
  const r = verifyAndEvaluate(baseDb({ ingredients }), {
    ingredients: [...ingredients, 'E951 (E171)'], ocrLegibility: 1,
  }, options, index);
  assert.ok(r.verification.conflicts.some(c => c.code === 'REFORMULATION_DETECTED'));
  assert.ok(r.toxicity.score <= 35);
});

test('Freshness, missing nutrition, verified IDs and confidence bounds', () => {
  const db = baseDb({ ingredients: ['E951'] });
  const score = (changes: Partial<DatabaseCandidate>) =>
    verifyAndEvaluate({ ...db, ...changes }, null, options, index).verification.confidence_score;
  assert.equal(score({}), 80);
  assert.equal(score({ lastModifiedUnix: NOW_SEC + 1 }), 70);
  assert.equal(score({ nutritionPer100g: null }), 50);
  assert.equal(verifyAndEvaluate(db, { ingredients: ['E951'], ocrLegibility: 1 },
    options, index).verification.confidence_score, 100);
  assert.equal(verifyAndEvaluate(null, { ingredients: [], ocrLegibility: 0 },
    options, index).verification.confidence_score, 0);
});

test('Partial live profiles preserve DB nutrients and attribute each field', () => {
  const db = baseDb();
  const r = verifyAndEvaluate(db, { ingredients: db.ingredients, ocrLegibility: 1,
    nutritionPer100g: { sodium_mg: 42, carbs_g: null } }, options, index);
  assert.equal(r.nutrition?.per_100g.sodium_mg, 42);
  assert.equal(r.nutrition?.per_100g.carbs_g, 65);
  const sources = r.verification.provenance.map(p => p.source);
  assert.ok(sources.includes('live_label_ocr:sodium_mg'));
  assert.ok(sources.includes('open_food_facts_v2:carbs_g'));
});
