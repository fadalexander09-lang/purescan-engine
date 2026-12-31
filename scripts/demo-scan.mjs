#!/usr/bin/env node
/**
 * PureScan Engine v1.0.0 — Zero-Setup Interactive Showcase Demo (English default)
 * Run with: npm run demo
 */

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRulepacksFromDir, scoreToxicity } from '../packages/core/dist/src/index.js';
import { verifyAndEvaluate } from '../packages/verifier/dist/src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const index = loadRulepacksFromDir(resolve(__dirname, '../data/rulepacks'));

console.log('\n============================================================');
console.log('  PureScan Engine v1.0.0 — Modular Toxicity & Nutrition Demo');
console.log('============================================================\n');

// Demo 1: Strictness Tier Comparison on the same Ultra-Processed Drink
const upfIngredients = ['Carbonated Water', 'Aspartame', 'Acesulfame K', 'Sodium Benzoate', 'Natural Flavors'];
console.log('1) Strictness Tier Differentiation (Same UPF Beverage):');
for (const tier of ['standard', 'moderate', 'strict']) {
  const res = scoreToxicity(
    { category: 'food', strictnessTier: tier, ingredients: upfIngredients, novaGroup: 4 },
    index
  );
  console.log(`   - ${tier.padEnd(9)} -> ${res.toxicity.score}/100 (${res.toxicity.verdict}) | deductions: ${res.toxicity.deductions.length}`);
}

// Demo 2: Internal Verification Layer — Catching a Silent Reformulation
console.log('\n2) Internal Verification Layer (DB vs. Live Label Reformulation Check):');
const verified = verifyAndEvaluate(
  {
    source: 'open_food_facts_v2',
    barcode: '0001234567890',
    productName: { en: 'Vanilla Cream Wafer', ar: 'ويفر كريمة الفانيليا' },
    ingredients: ['Wheat Flour', 'Sugar', 'Cocoa Butter', 'Salt'],
    servingSizeG: 30,
    nutritionPer100g: { calories_kcal: 450, protein_g: 6, carbs_g: 65, fat_g: 18, sodium_mg: 120 },
    lastModifiedUnix: Math.floor(Date.now() / 1000) - 45 * 86400,
    provenance: {
      source: 'open_food_facts_v2',
      record_id: '0001234567890',
      revision: 9,
      retrieved_at: new Date().toISOString(),
    },
  },
  {
    ingredients: ['Wheat Flour', 'Sugar', 'Cocoa Butter', 'Salt', 'Titanium Dioxide (E171)'],
    servingSizeG: 30,
    frontClaims: ['No Artificial Colors'],
    ocrLegibility: 0.95,
  },
  {
    scanId: 'demo_reformulation_01',
    inputMode: 'label-vision',
    category: 'food',
    strictnessTier: 'standard',
  },
  index
);

console.log(`   - Primary Source of Truth : ${verified.verification.primary_source_of_truth}`);
console.log(`   - Toxicity Score          : ${verified.toxicity.score}/100 (${verified.toxicity.verdict}, hard cap: ${verified.toxicity.cap_applied})`);
console.log(`   - Confidence Score        : ${verified.verification.confidence_score}% (${verified.verification.confidence_tier})`);
console.log(`   - Detected Conflicts      : ${verified.verification.conflicts.map((c) => c.code).join(', ')}`);
console.log(`   - Greenwashing Flags      : ${verified.toxicity.greenwashing_flags.length} (${verified.toxicity.greenwashing_flags[0]?.claim ?? 'none'})`);
console.log(`   - Per-Serving Calories    : ${verified.nutrition?.per_serving.calories_kcal} kcal (Atwater check: ${verified.verification.macro_calorie_check.status})`);
console.log('\n[PASS] PureScan Engine demo completed successfully.\n');
