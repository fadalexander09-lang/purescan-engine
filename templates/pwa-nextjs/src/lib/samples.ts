import type { RulepackIndex, StrictnessTier } from '@purescan/core';
import { verifyAndEvaluate, type DatabaseCandidate } from '@purescan/verifier';

type Sample = Pick<
  DatabaseCandidate,
  'productName' | 'ingredients' | 'servingSizeG' | 'nutritionPer100g' | 'novaGroup'
>;

// Local examples only. Source names in provenance distinguish these from network lookups.
const samples = {
  // scripts/demo-scan.mjs, reformulation example
  wafer: {
    productName: { en: 'Vanilla cream wafer', ar: 'ويفر بكريمة الفانيليا' },
    ingredients: ['Wheat flour', 'Sugar', 'Cocoa butter', 'Salt'],
    servingSizeG: 30,
    nutritionPer100g: { calories_kcal: 450, protein_g: 6, carbs_g: 65, fat_g: 18, sodium_mg: 120 },
  },
  // skills/purescan-engine/assets/sample-result.json
  spread: {
    productName: { en: 'Chocolate hazelnut spread', ar: 'كريمة الشوكولاتة بالبندق' },
    ingredients: [
      'Sugar',
      'Palm oil',
      'Hazelnuts',
      'Skimmed milk powder',
      'Fat-reduced cocoa',
      'Soy lecithin (E322)',
      'Vanillin',
    ],
    novaGroup: 4,
    servingSizeG: 15,
    nutritionPer100g: {
      calories_kcal: 539,
      protein_g: 6.3,
      carbs_g: 57.5,
      sugars_g: 56.3,
      added_sugars_g: 50,
      fiber_g: 3.4,
      fat_g: 30.9,
      saturated_fat_g: 10.6,
      trans_fat_g: 0,
      sodium_mg: 43,
    },
  },
  // USDA SR Legacy NDB 04053, generic olive oil reference, 1 tbsp.
  oil: {
    productName: { en: 'Extra-virgin olive oil', ar: 'زيت زيتون بكر ممتاز' },
    ingredients: ['Extra-virgin olive oil'],
    servingSizeG: 13.5,
    nutritionPer100g: {
      calories_kcal: 884,
      protein_g: 0,
      carbs_g: 0,
      sugars_g: 0,
      fiber_g: 0,
      fat_g: 100,
      saturated_fat_g: 13.808,
      sodium_mg: 2,
    },
  },
} satisfies Record<string, Sample>;

export type DemoRequest = {
  mode: 'demo';
  sample: keyof typeof samples;
  scanId: string;
  strictnessTier: StrictnessTier;
};

export function auditSample({ sample, scanId, strictnessTier }: DemoRequest, index: RulepackIndex) {
  const record = samples[sample];
  const retrieved_at = new Date().toISOString();
  const provenance = { source: 'demo_database', record_id: sample, retrieved_at };
  const ingredients = [...record.ingredients, 'Titanium dioxide (E171)'];
  return verifyAndEvaluate(
    {
      ...record,
      source: sample === 'oil' ? 'usda_fdc' : 'open_food_facts_v2',
      provenance:
        sample === 'oil' ? { source: 'demo_usda_sr_legacy', record_id: '04053', retrieved_at } : provenance,
    },
    sample === 'wafer'
      ? {
          ingredients,
          ocrLegibility: 0.95,
          servingSizeG: record.servingSizeG,
          provenance: { ...provenance, source: 'demo_label_ocr' },
        }
      : null,
    {
      scanId,
      strictnessTier,
      inputMode: sample === 'wafer' ? 'label-vision' : 'text-search',
      category: 'food',
    },
    index,
  );
}
