import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadRulepacksFromDir } from '@purescan/core';
import { verifyAndEvaluate, type DatabaseCandidate, type LiveLabelEvidence } from '../src/index.js';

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

test('1. Matching DB + Live OCR achieves merged_verified & high confidence (100)', () => {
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
  assert.equal(res.verification.confidence_tier, 'high');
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
