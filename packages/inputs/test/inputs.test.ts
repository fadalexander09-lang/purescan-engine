import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadRulepacksFromDir } from '@purescan/core';
import { PureScanConnectorHub, type FetchLike } from '@purescan/connectors';
import { PureScanInputRouter, validateGtinChecksum } from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const index = loadRulepacksFromDir(resolve(__dirname, '../../../../data/rulepacks'));

function mockResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('1. validateGtinChecksum validates real EAN-13 and rejects corrupted digits', () => {
  assert.equal(validateGtinChecksum('3017620422003'), true);
  assert.equal(validateGtinChecksum('3017620422004'), false);
  assert.equal(validateGtinChecksum('abc'), false);
});

test('2. PureScanInputRouter enforces enabledInputs modularity', async () => {
  const hub = new PureScanConnectorHub({
    openFacts: { appName: 'Test', contactEmail: 't@t.dev' },
  });
  const router = new PureScanInputRouter({
    enabledInputs: ['text-search'],
    hub,
    rulepackIndex: index,
  });

  await assert.rejects(
    () =>
      router.handle({
        mode: 'barcode',
        scanId: 'r1',
        barcode: '3017620422003',
        category: 'food',
        strictnessTier: 'moderate',
      }),
    /disabled/
  );
});

test('3. MealVision sums USDA macros across multiple foods and calibrates estimation confidence', async () => {
  const fakeFetch: FetchLike = async (url) => {
    const u = String(url).toLowerCase();
    if (u.includes('chicken')) {
      return mockResponse({
        foods: [
          {
            fdcId: 101,
            description: 'Chicken breast, grilled',
            foodNutrients: [
              { nutrientId: 1008, value: 165 },
              { nutrientId: 1003, value: 31 },
              { nutrientId: 1004, value: 3.6 },
              { nutrientId: 1005, value: 0 },
              { nutrientId: 1093, value: 74 },
            ],
          },
        ],
      });
    }
    return mockResponse({
      foods: [
        {
          fdcId: 102,
          description: 'White rice, cooked',
          foodNutrients: [
            { nutrientId: 1008, value: 130 },
            { nutrientId: 1003, value: 2.7 },
            { nutrientId: 1004, value: 0.3 },
            { nutrientId: 1005, value: 28.2 },
            { nutrientId: 1093, value: 1 },
          ],
        },
      ],
    });
  };

  const hub = new PureScanConnectorHub({
    openFacts: { appName: 'Test', contactEmail: 't@t.dev', fetchImpl: fakeFetch },
    usda: { apiKey: 'TEST', fetchImpl: fakeFetch },
  });

  const router = new PureScanInputRouter({
    enabledInputs: ['meal-vision', 'text-search'],
    hub,
    rulepackIndex: index,
  });

  const meal = await router.handle({
    mode: 'meal-vision',
    scanId: 'meal_01',
    mealName: { en: 'Grilled Chicken & Rice', ar: 'دجاج مشوي مع أرز' },
    strictnessTier: 'moderate',
    items: [
      { name: 'chicken breast', grams: 200 },
      { name: 'white rice', grams: 150 },
    ],
  });

  assert.ok(meal);
  assert.equal(meal.input_mode, 'meal-vision');
  assert.equal(meal.verification.primary_source_of_truth, 'meal_vision_estimate');
  assert.equal(meal.nutrition?.serving_size_g, 350);
  // 200g chicken (330 kcal) + 150g rice (195 kcal) = ~525 kcal
  assert.ok((meal.nutrition?.per_serving.calories_kcal ?? 0) >= 520);
  assert.ok((meal.nutrition?.per_serving.protein_g ?? 0) >= 65);
});

const base = { scanId: 'sample', category: 'food', strictnessTier: 'moderate' } as const;
const name = { en: 'Example', ar: 'مثال' };

function routerWith(fetchImpl: FetchLike) {
  return new PureScanInputRouter({
    enabledInputs: ['barcode', 'text-search', 'meal-vision', 'label-vision'],
    rulepackIndex: index,
    hub: new PureScanConnectorHub({
      openFacts: { appName: 'Test', contactEmail: 'test@example.org', fetchImpl },
      usda: { apiKey: 'test', fetchImpl },
    }),
  });
}

test('GTIN-8, UPC-A, EAN-13 and GTIN-14 valid and corrupted checksums', () => {
  for (const gtin of ['96385074', '036000291452', '3017620422003', '10012345678902']) {
    assert.equal(validateGtinChecksum(gtin), true);
    assert.equal(validateGtinChecksum(gtin.slice(0, -1) + '9'), false);
  }
});

test('A failed meal cannot return synthetic zero nutrients or pass Atwater', async () => {
  const router = routerWith(async () => mockResponse({ foods: [] }));
  for (const grams of [100, 0, NaN, Infinity, -1]) {
    await assert.rejects(router.handle({ ...base, mode: 'meal-vision', mealName: name,
      items: [{ name: 'unknown', grams }] }));
  }
});

test('Partial meal coverage preserves nulls, matched weights and real FDC records', async () => {
  let calls = 0, pending = 0, peak = 0;
  const router = routerWith(async url => {
    calls++;
    peak = Math.max(peak, ++pending);
    await new Promise(resolve => setTimeout(resolve, 5));
    pending--;
    if (String(url).includes('unknown')) return mockResponse({ foods: [] });
    return mockResponse({ foods: [{ fdcId: 45, description: 'Test',
      foodNutrients: [{ nutrientId: 1008, value: 120 }, { nutrientId: 1004, value: 0 }] }] });
  });
  const items = ['A', ' a ', 'b', 'c', 'd'].map(name => ({ name, grams: 10 }));
  const meal = { ...base, mode: 'meal-vision', mealName: name } as const;
  const complete = await router.handle({ ...meal, items });
  assert.equal(calls, 4);
  assert.equal(peak, 3);
  assert.equal(complete?.nutrition?.per_serving.calories_kcal, 60);
  assert.equal(complete?.nutrition?.per_serving.fat_g, 0);
  assert.equal(complete?.nutrition?.per_serving.carbs_g, null);
  const partial = await router.handle({ ...meal, items: [...items, { name: 'unknown', grams: 50 }] });
  assert.equal(partial?.nutrition?.per_serving.calories_kcal, null);
  assert.equal(partial?.verification.macro_calorie_check.status, 'not_applicable');
  assert.match(partial!.summary.headline.en, /50 of 100/);
  const records = partial!.verification.provenance.filter(r => r.source === 'usda_fdc');
  assert.equal(records.length, 4);
  assert.ok(records.every(r => r.record_id === '45'));
});

test('Barcode routing forwards exposure and enriches only missing fields from matching USDA records', async () => {
  let calls = 0;
  const router = routerWith(async url => {
    if (String(url).includes('openfoodfacts')) {
      assert.ok(String(url).includes('/3017620422003.json'));
      return mockResponse({ status: 1, product: {
        product_name: 'Test', ingredients_text: 'E951', packaging_tags: ['en:pp'],
        nutriments: { proteins_100g: 10 },
      } });
    }
    calls++;
    return mockResponse({ foods: [
      { fdcId: 12, gtinUpc: '96385074', description: 'Test', foodNutrients: [{ nutrientId: 1008, value: 1 }] },
      { fdcId: 13, gtinUpc: '3017620422003', description: 'Test',
        foodNutrients: [{ nutrientId: 1008, value: 135 }, { nutrientId: 1003, value: 99 }] },
    ] });
  });
  const payload = { ...base, mode: 'barcode', barcode: '301 7620422003', packagingExposure: 'hot_acidic_fatty' } as const;
  const raw = await router.handle({ ...payload, enrichMissingNutritionViaUsda: false });
  assert.equal(raw?.nutrition?.per_100g.calories_kcal, null);
  assert.equal(calls, 0);
  const result = await router.handle(payload);
  assert.equal(result?.product.barcode, '3017620422003');
  assert.equal(result?.nutrition?.per_100g.calories_kcal, 135);
  assert.equal(result?.nutrition?.per_100g.protein_g, 10);
  assert.ok(result?.toxicity.deductions.some(d => d.id === 'plastic_heat_acid_fat'));
  assert.ok(result?.verification.provenance.some(p => p.source === 'usda_fdc:calories_kcal' && p.record_id === '13'));
  assert.ok(!result?.verification.provenance.some(p => p.record_id === '12'));
});

test('Manual and live names survive routing without synthetic OCR or DB evidence', async () => {
  const router = routerWith(async () => { throw new Error('Unexpected lookup'); });
  const text = await router.handle({ ...base, mode: 'text-search', productName: name, ingredientsText: 'Water' });
  assert.deepEqual(text?.product.name, name);
  assert.deepEqual(text?.verification.provenance.map(r => r.source), ['manual_text']);
  assert.equal(text?.verification.primary_source_of_truth, 'merged_verified');
  const label = await router.handle({ ...base, mode: 'label-vision', category: 'cosmetics',
    cosmeticApplication: 'leave_on', productName: name, liveLabel: { ingredients: ['Parfum'], ocrLegibility: 1 } });
  assert.deepEqual(label?.product.name, name);
  assert.equal(label?.toxicity.deductions[0]?.points, -18);
  assert.equal(label?.verification.primary_source_of_truth, 'live_label_ocr');
});
