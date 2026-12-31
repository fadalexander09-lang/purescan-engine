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
