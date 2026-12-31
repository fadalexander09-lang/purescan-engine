import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { evaluateScan, loadRulepacksFromDir } from '@purescan/core';
import { verifyAndEvaluate } from '@purescan/verifier';
import { PureScanConnectorHub } from '@purescan/connectors';
import { PureScanInputRouter } from '../src/index.js';

test('Draft 2020-12 validates serialized core, verifier and router results', async () => {
  const root = fileURLToPath(new URL('../../../../', import.meta.url));
  const index = loadRulepacksFromDir(root + 'data/rulepacks');
  const productName = { en: 'Fixture', ar: 'عينة' };
  const options = { scanId: 'schema', category: 'food', inputMode: 'barcode',
    strictnessTier: 'standard', productName } as const;
  const router = new PureScanInputRouter({
    enabledInputs: ['text-search', 'meal-vision'], rulepackIndex: index,
    hub: new PureScanConnectorHub({
      openFacts: { appName: 'Fixture', contactEmail: 'test@example.org' },
      usda: { apiKey: 'test', fetchImpl: async () => Response.json({ foods: [
        { fdcId: 77, description: 'Sample', foodNutrients: [{ nutrientId: 1008, value: 88 }] },
      ] }) },
    }),
  });
  const results = [
    evaluateScan({ ...options, ingredients: ['Unknown', 'E951 (E171)'],
      nutritionInput: { per100g: { calories_kcal: 0, fat_g: 3, protein_g: 0, carbs_g: 0 },
        alcoholGramsPer100g: 1 } }, index),
    verifyAndEvaluate(null, { ingredients: [' '], ocrLegibility: 0 }, options, index),
    verifyAndEvaluate({ source: 'open_food_facts_v2', productName, ingredients: ['E171'],
      provenance: { source: 'open_food_facts_v2', retrieved_at: '2026-01-01T00:00:00Z' } },
      { ingredients: ['E951'], ocrLegibility: 1 }, options, index),
    await router.handle({ ...options, mode: 'text-search', ingredientsText: 'إي ١٧١' }),
    await router.handle({ ...options, mode: 'meal-vision', mealName: productName,
      items: [{ name: 'Sample', grams: 30 }] }),
  ];
  const check = spawnSync('python3', ['-c', [
    'import json, sys, jsonschema',
    'with open("skills/purescan-engine/assets/result-schema.json", encoding="utf-8") as f:',
    '    schema = json.load(f)',
    'validator = jsonschema.Draft202012Validator(schema, format_checker=jsonschema.FormatChecker())',
    'validator.check_schema(schema)',
    'for result in json.loads(sys.argv[1]):',
    '    validator.validate(result)',
  ].join('\n'), JSON.stringify(results)], {
    cwd: root, encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.equal(check.status, 0, check.error?.message ?? check.stderr);
});
