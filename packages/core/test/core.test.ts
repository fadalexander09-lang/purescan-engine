import assert from 'node:assert/strict';
import { mkdtempSync, copyFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  auditMacroCalories,
  evaluateProduct,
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
  assert.equal(full.verification.confidence_tier, 'medium'); // Unresolved cultures.
  assert.ok(full.summary.headline.ar.length > 0);
});

const scan = {
  scanId: 'test', inputMode: 'barcode', category: 'food', strictnessTier: 'moderate',
  productName: { en: 'Sample', ar: 'عينة' }, ingredients: ['Unknown'],
} as const;
const request = { ...scan, ingredients: [...scan.ingredients] };

test('Unresolved ingredients qualify the headline and confidence', () => {
  const result = evaluateProduct(request, index);
  assert.equal(result.product.ingredients_normalized?.[0]?.risk_level, 'unknown');
  assert.match(result.summary.headline.en, /unresolved/);
  assert.doesNotMatch(result.summary.headline.en, /clean/i);
  assert.ok(result.verification.confidence_score < 80);
});

test('Bounded Unicode aliases, nested identifiers, deduplication and category scoping', () => {
  for (const token of ['E 171', 'إي ١٧١', 'INS ۱۷۱', 'colorant،E171', 'E-171']) {
    assert.equal(index.matchToken(token)?.canonical_id, 'E171', token);
  }
  for (const token of ['XE171', 'E1710', 'E171a', 'E171foo', 'تجربةE171']) {
    assert.equal(index.matchToken(token), undefined, token);
  }
  const nested = scoreToxicity({ ...request, ingredients: ['E951 (E171)', 'INS 951'] }, index);
  assert.deepEqual(nested.toxicity.deductions.map(d => d.id).sort(), ['E171', 'E951']);
  assert.ok(nested.toxicity.score <= 35);
  assert.equal(scoreToxicity({ ...request, ingredients: ['E250'] }, index).toxicity.score, 55);
  for (const ingredient of ['Titanium Dioxide', 'TiO2', 'E171']) {
    const cosmetic = scoreToxicity({ ...request, ingredients: [ingredient], category: 'cosmetics' }, index);
    assert.equal(cosmetic.toxicity.cap_applied, null);
    assert.equal(cosmetic.normalizedIngredients[0]?.risk_level, 'unknown');
  }
});

test('Packaging precedence, bounded material names and claim checks', () => {
  const pack = (material: string) => scoreToxicity({
    ...request, category: 'packaging', ingredients: [], packagingMaterials: [material],
    packagingExposure: 'hot_acidic_fatty', frontClaims: ['BPA-free'],
  }, index).toxicity;
  assert.equal(pack('copper').score, 100);
  assert.equal(pack('PP').score, 85);
  assert.deepEqual(pack('BPA plastic').deductions.map(d => d.points), [-75]);
  for (const material of ['BPS', 'BPF', 'polycarbonate', 'Tritan']) {
    assert.equal(pack(material).greenwashing_flags.length, 1);
  }
  assert.equal(pack('glass').greenwashing_flags.length, 0);
  const cosmetic = (ingredient: string) => scoreToxicity({
    ...request, ingredients: [ingredient], category: 'cosmetics',
    cosmeticApplication: 'leave_on', frontClaims: ['Sulfate-free'],
  }, index).toxicity;
  assert.equal(cosmetic('Sodium C14-16 Olefin Sulfonate').greenwashing_flags.length, 1);
  assert.equal(cosmetic('SLS').greenwashing_flags.length, 1);
  assert.equal(cosmetic('Parfum').deductions[0]?.points, -18);
  assert.equal(cosmetic('Parfum').greenwashing_flags.length, 0);
});

test('Invalid numeric inputs, categories and tiers fail at public boundaries', () => {
  for (const n of [NaN, Infinity, -Infinity, -1]) {
    assert.throws(() => evaluateProduct({ ...request, nutritionInput: { per100g: { fat_g: n } } }, index));
    assert.throws(() => auditMacroCalories({ sodium_mg: n }));
  }
  for (const n of [Infinity, NaN, -Infinity]) {
    assert.throws(() => computeNutrition({ per100g: {}, servingSizeG: n }));
  }
  assert.throws(() => evaluateProduct({ ...request, strictnessTier: 'bad' as never }, index));
  assert.throws(() => evaluateProduct({ ...request, category: 'bad' as never }, index));
  assert.throws(() => evaluateProduct({ ...request, provenance: [] }, index));
});

test('Missing serving weights preserve per-100g while all derived values remain unknown', () => {
  for (const servingSizeG of [null, undefined, 0, -1]) {
    const n = computeNutrition({ per100g: { calories_kcal: 10 }, servingSizeG });
    assert.equal(n.serving_size_g, null);
    assert.equal(n.per_100g.calories_kcal, 10);
    assert.equal(n.per_serving.calories_kcal, null);
    assert.ok(Object.values(n.daily_value_pct!).every(x => x === null));
  }
});

test('Atwater uses raw deltas, null percentages and verified alcohol', () => {
  const profile = { calories_kcal: 300, protein_g: 86.275, carbs_g: 0, fat_g: 0 };
  assert.equal(auditMacroCalories(profile).status, 'mismatch');
  assert.equal(auditMacroCalories({ ...profile, protein_g: 86.25 }).status, 'passed');
  assert.equal(auditMacroCalories({ ...profile, calories_kcal: 0 }).delta_pct, null);
  assert.equal(auditMacroCalories({}).delta_pct, null);
  const result = evaluateScan({ ...request, nutritionInput: {
    per100g: { ...profile, protein_g: 0, calories_kcal: 70 }, alcoholGramsPer100g: 10,
  } }, index);
  assert.equal(result.verification.macro_calorie_check.calculated_kcal, 70);
  assert.equal(result.verification.macro_calorie_check.status, 'passed');
  assert.ok(!JSON.stringify(result).includes('alcoholGramsPer100g'));
});

test('Rulepack diagnostics disclose absent, corrupt and sample EFSA data', t => {
  const dir = mkdtempSync(resolve(tmpdir(), 'purescan-test-'));
  t.after(() => rmSync(dir, { recursive: true }));
  for (const file of ['food-hazards.json', 'cosmetics-sccs-reach.json', 'packaging-textiles.json']) {
    copyFileSync(resolve(RULEPACKS_DIR, file), resolve(dir, file));
  }
  const efsa = resolve(dir, 'efsa-oft3-index.json');
  assert.match(loadRulepacksFromDir(dir).diagnostics.join(), /unavailable/);
  writeFileSync(efsa, '{');
  assert.match(loadRulepacksFromDir(dir).diagnostics.join(), /unavailable/);
  writeFileSync(efsa, JSON.stringify({ is_sample_subset: true, by_cas: {} }));
  assert.match(loadRulepacksFromDir(dir).diagnostics.join(), /sample subset/);
});
