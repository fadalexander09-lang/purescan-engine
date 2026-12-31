import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  auditMacroCalories,
  computeNutrition,
  evaluateScan,
  loadRulepacksFromDir,
  saltGramsToSodiumMg,
  scoreToxicity,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULEPACKS_DIR = resolve(__dirname, '../../../../data/rulepacks');
const index = loadRulepacksFromDir(RULEPACKS_DIR);

test('1. Clean whole food scores 100/100 with clean verdict', () => {
  const res = scoreToxicity(
    {
      category: 'food',
      strictnessTier: 'strict',
      ingredients: ['Organic Rolled Oats', 'Water', 'Sea Salt'],
      packagingMaterials: ['glass_jar'],
      novaGroup: 1,
      nutritionPer100g: { calories_kcal: 379, protein_g: 13.2, carbs_g: 67.7, fiber_g: 10.1, fat_g: 6.5, added_sugars_g: 0, sodium_mg: 6 },
    },
    index
  );
  assert.equal(res.toxicity.score, 100);
  assert.equal(res.toxicity.verdict, 'clean');
  assert.equal(res.toxicity.deductions.length, 0);
});

test('2. Critical banned additive (E171 / Arabic alias) enforces hard score cap <= 35', () => {
  const res = scoreToxicity(
    {
      category: 'food',
      strictnessTier: 'standard',
      ingredients: ['سكر', 'ثاني أكسيد التيتانيوم'],
      frontClaims: ['No Artificial Colors'],
    },
    index
  );
  assert.ok(res.toxicity.score <= 35, `Expected <= 35, got ${res.toxicity.score}`);
  assert.equal(res.toxicity.cap_applied, 35);
  assert.equal(res.toxicity.verdict, 'avoid');
  assert.equal(res.toxicity.greenwashing_flags.length, 1);
});

test('3. Strictness tiers differentiate scores deterministically on same UPF product', () => {
  const base = {
    category: 'food' as const,
    ingredients: ['Water', 'Aspartame', 'Acesulfame K', 'Natural Flavors'],
    novaGroup: 4 as const,
  };
  const std = scoreToxicity({ ...base, strictnessTier: 'standard' }, index).toxicity.score;
  const mod = scoreToxicity({ ...base, strictnessTier: 'moderate' }, index).toxicity.score;
  const str = scoreToxicity({ ...base, strictnessTier: 'strict' }, index).toxicity.score;

  assert.ok(std > mod && mod > str, `Expected standard(${std}) > moderate(${mod}) > strict(${str})`);
});

test('4. Leave-on cosmetics apply 1.2x dermal multiplier and flag EU-banned Lilial', () => {
  const rinseOff = scoreToxicity(
    {
      category: 'cosmetics',
      strictnessTier: 'moderate',
      cosmeticApplication: 'rinse_off',
      ingredients: ['Aqua', 'Parfum', 'Sodium Lauryl Sulfate'],
    },
    index
  );
  const leaveOn = scoreToxicity(
    {
      category: 'cosmetics',
      strictnessTier: 'moderate',
      cosmeticApplication: 'leave_on',
      ingredients: ['Aqua', 'Parfum', 'Sodium Lauryl Sulfate'],
    },
    index
  );
  assert.ok(leaveOn.toxicity.score < rinseOff.toxicity.score);

  const lilial = scoreToxicity(
    {
      category: 'cosmetics',
      strictnessTier: 'standard',
      ingredients: ['Aqua', 'Butylphenyl Methylpropional'],
    },
    index
  );
  assert.equal(lilial.toxicity.cap_applied, 35);
  assert.equal(lilial.toxicity.verdict, 'avoid');
});

test('5. Packaging Heat+Acid+Fat rule penalizes plastic while keeping glass at 100', () => {
  const plasticHot = scoreToxicity(
    {
      category: 'packaging',
      strictnessTier: 'moderate',
      ingredients: [],
      packagingMaterials: ['PP Plastic Container'],
      packagingExposure: 'hot_acidic_fatty',
    },
    index
  );
  const glassHot = scoreToxicity(
    {
      category: 'packaging',
      strictnessTier: 'moderate',
      ingredients: [],
      packagingMaterials: ['glass_jar'],
      packagingExposure: 'hot_acidic_fatty',
    },
    index
  );
  assert.equal(glassHot.toxicity.score, 100);
  assert.equal(plasticHot.toxicity.score, 85);
});

test('6. Textile greenwashing flags uncertified wrinkle-free polyester but clears GOTS cotton', () => {
  const riskyShirt = scoreToxicity(
    {
      category: 'textiles',
      strictnessTier: 'strict',
      ingredients: ['100% Polyester'],
      frontClaims: ['Wrinkle-Free'],
    },
    index
  );
  assert.equal(riskyShirt.toxicity.greenwashing_flags.length, 1);
  assert.equal(riskyShirt.toxicity.score, 88);

  const gotsShirt = scoreToxicity(
    {
      category: 'textiles',
      strictnessTier: 'strict',
      ingredients: ['100% Organic Cotton'],
      certifications: ['GOTS'],
      frontClaims: ['Wrinkle-Free'],
    },
    index
  );
  assert.equal(gotsShirt.toxicity.greenwashing_flags.length, 0);
  assert.equal(gotsShirt.toxicity.score, 100);
});

test('7. Nutrition engine scales per-100g to serving, converts EU salt, and audits Atwater macros', () => {
  assert.equal(saltGramsToSodiumMg(1.0), 400);

  const nut = computeNutrition({
    per100g: {
      calories_kcal: 200,
      protein_g: 10,
      carbs_g: 20,
      fiber_g: 4,
      fat_g: 10,
    },
    saltGramsPer100g: 1.5,
    servingSizeG: 50,
    servingLabel: { en: '1 bar (50g)', ar: 'لوح واحد (50 غ)' },
  });

  assert.equal(nut.per_100g.sodium_mg, 600);
  assert.equal(nut.per_serving.calories_kcal, 100);
  assert.equal(nut.per_serving.protein_g, 5);
  assert.equal(nut.daily_value_pct?.protein, 10);

  const passAudit = auditMacroCalories(nut.per_100g);
  assert.equal(passAudit.status, 'passed');

  const badAudit = auditMacroCalories({
    calories_kcal: 500,
    protein_g: 5,
    carbs_g: 10,
    fat_g: 2,
  });
  assert.equal(badAudit.status, 'mismatch');
});

test('8. Full evaluateScan produces schema-compliant bilingual UnifiedScanResult', () => {
  const full = evaluateScan(
    {
      scanId: 'test_scan_001',
      inputMode: 'barcode',
      category: 'food',
      strictnessTier: 'moderate',
      barcode: '6281000000001',
      productName: { en: 'Greek Yogurt', ar: 'زبادي يوناني' },
      ingredients: ['Pasteurized Milk', 'Live Active Cultures'],
      packagingMaterials: ['glass_jar'],
      novaGroup: 1,
      nutritionInput: {
        per100g: { calories_kcal: 97, protein_g: 9.0, carbs_g: 3.6, fat_g: 5.0, sodium_mg: 36 },
        servingSizeG: 150,
        servingLabel: { en: '1 cup (150g)', ar: 'كوب واحد (150 غ)' },
      },
    },
    index
  );

  assert.equal(full.schema_version, '1.0.0');
  assert.equal(full.toxicity.score, 100);
  assert.equal(full.verification.macro_calorie_check.status, 'passed');
  assert.equal(full.verification.confidence_tier, 'high');
  assert.ok(full.summary.headline.ar.length > 0);
});
