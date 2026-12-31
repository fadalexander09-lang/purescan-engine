import assert from 'node:assert/strict';
import test from 'node:test';
import { formatNutrientValue, getDirection, lookupENumber, pickText, UI_LABELS } from '../src/index.js';

test('1. getDirection returns rtl for Arabic and ltr for English', () => {
  assert.equal(getDirection('ar'), 'rtl');
  assert.equal(getDirection('en'), 'ltr');
});

test('2. lookupENumber resolves E-codes and INS codes to bilingual labels', () => {
  const e211 = lookupENumber('INS 211');
  assert.equal(e211?.code, 'E211');
  assert.equal(e211?.name.ar, 'بنزوات الصوديوم');
  assert.equal(pickText(UI_LABELS.verdicts.avoid, 'ar'), 'يُنصح بتجنّبه');
});

test('3. formatNutrientValue formats Western & Eastern Arabic digits cleanly', () => {
  assert.equal(formatNutrientValue(210, 'kcal', 'ar'), '210 سعرة');
  assert.equal(formatNutrientValue(12.5, 'g', 'en'), '12.5 g');
  assert.equal(formatNutrientValue(null, 'mg', 'ar'), 'غير متوفر');
});
