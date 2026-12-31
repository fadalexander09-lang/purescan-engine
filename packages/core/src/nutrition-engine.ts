import type {
  DailyValuePct,
  MacroCalorieCheck,
  NutrientProfile,
  NutritionResult,
  NutriScoreGrade,
  BilingualText,
} from './types.js';

const DAILY_REFERENCE_VALUES = {
  calories: 2000,
  protein: 50,
  carbs: 275,
  fat: 78,
  saturated_fat: 20,
  fiber: 28,
  sodium: 2300,
} as const;

export const nutrientKeys = [
  'calories_kcal', 'protein_g', 'carbs_g', 'sugars_g', 'added_sugars_g', 'fiber_g',
  'fat_g', 'saturated_fat_g', 'trans_fat_g', 'sodium_mg',
] as const satisfies readonly (keyof NutrientProfile)[];

export function nonNegative(value: number): number {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('Expected a finite non-negative value');
  return value;
}

export function validateProfile(profile: NutrientProfile): void {
  for (const [key, value] of Object.entries(profile)) {
    if (!nutrientKeys.some(k => k === key)) throw new TypeError('Unexpected nutrient: ' + key);
    if (value != null) nonNegative(value);
  }
}

function round1(val: number): number {
  return nonNegative(Math.round(val * 10) / 10);
}

/**
 * EU labels list Salt (g); GCC/GSO & US labels list Sodium (mg).
 * Standard conversion: Salt (g) = Sodium (mg) * 2.5 / 1000
 */
export function saltGramsToSodiumMg(saltGrams: number): number {
  return round1((saltGrams * 1000) / 2.5);
}

export function sodiumMgToSaltGrams(sodiumMg: number): number {
  return round1((sodiumMg * 2.5) / 1000);
}

export function scaleNutrientProfile(
  per100g: NutrientProfile,
  servingSizeG: number | null
): NutrientProfile {
  validateProfile(per100g);
  if (servingSizeG != null && !Number.isFinite(servingSizeG)) throw new RangeError('Invalid serving size');
  const factor = servingSizeG && servingSizeG > 0 ? servingSizeG / 100 : null;
  const scale = (v: number | null | undefined): number | null =>
    typeof v === 'number' && factor !== null ? round1(v * factor) : null;

  return {
    calories_kcal: scale(per100g.calories_kcal),
    protein_g: scale(per100g.protein_g),
    carbs_g: scale(per100g.carbs_g),
    sugars_g: scale(per100g.sugars_g),
    added_sugars_g: scale(per100g.added_sugars_g),
    fiber_g: scale(per100g.fiber_g),
    fat_g: scale(per100g.fat_g),
    saturated_fat_g: scale(per100g.saturated_fat_g),
    trans_fat_g: scale(per100g.trans_fat_g),
    sodium_mg: scale(per100g.sodium_mg),
  };
}

export function computeDailyValuePct(perServing: NutrientProfile): DailyValuePct {
  validateProfile(perServing);
  const pct = (val: number | null | undefined, ref: number): number | null =>
    typeof val === 'number' ? round1((val / ref) * 100) : null;

  return {
    calories: pct(perServing.calories_kcal, DAILY_REFERENCE_VALUES.calories),
    protein: pct(perServing.protein_g, DAILY_REFERENCE_VALUES.protein),
    carbs: pct(perServing.carbs_g, DAILY_REFERENCE_VALUES.carbs),
    fat: pct(perServing.fat_g, DAILY_REFERENCE_VALUES.fat),
    saturated_fat: pct(perServing.saturated_fat_g, DAILY_REFERENCE_VALUES.saturated_fat),
    fiber: pct(perServing.fiber_g, DAILY_REFERENCE_VALUES.fiber),
    sodium: pct(perServing.sodium_mg, DAILY_REFERENCE_VALUES.sodium),
  };
}

/**
 * Atwater Macro-to-Calorie Arithmetic Audit:
 * Expected kcal = 4*Protein + 4*NetCarbs + 2*Fiber + 9*Fat + 7*Alcohol
 * Tolerance: +-15% (or +-20 kcal for low-calorie foods < 100 kcal).
 */
export function auditMacroCalories(profile: NutrientProfile | null | undefined, alcoholGrams = 0): MacroCalorieCheck {
  nonNegative(alcoholGrams);
  if (profile) validateProfile(profile);
  if (
    !profile ||
    typeof profile.calories_kcal !== 'number' ||
    typeof profile.protein_g !== 'number' ||
    typeof profile.carbs_g !== 'number' ||
    typeof profile.fat_g !== 'number'
  ) {
    return { status: 'not_applicable', delta_pct: null };
  }

  const fiber = typeof profile.fiber_g === 'number' ? Math.min(profile.fiber_g, profile.carbs_g) : 0;
  const netCarbs = Math.max(0, profile.carbs_g - fiber);
  const calculated = 4 * profile.protein_g + 4 * netCarbs + 2 * fiber +
    9 * profile.fat_g + 7 * alcoholGrams;
  const reported = profile.calories_kcal;
  const diff = Math.abs(reported - calculated);
  const tolerance = reported < 100 ? 20 : reported * 0.15;
  return {
    status: diff <= tolerance ? 'passed' : 'mismatch',
    reported_kcal: reported,
    calculated_kcal: round1(calculated),
    delta_pct: reported > 0 ? round1(diff / reported * 100) : null,
  };
}

export interface ComputeNutritionInput {
  per100g: NutrientProfile;
  servingSizeG?: number | null;
  servingLabel?: BilingualText;
  nutriScoreGrade?: NutriScoreGrade;
  alcoholGramsPer100g?: number;
  saltGramsPer100g?: number | null;
}

export function computeNutrition(input: ComputeNutritionInput): NutritionResult {
  if (input.alcoholGramsPer100g != null) nonNegative(input.alcoholGramsPer100g);
  if (input.saltGramsPer100g != null) nonNegative(input.saltGramsPer100g);
  if (input.nutriScoreGrade != null && !['a','b','c','d','e'].includes(input.nutriScoreGrade)) {
    throw new TypeError('Invalid Nutri-Score');
  }
  const normalizedPer100g: NutrientProfile = { ...input.per100g };
  if (
    (normalizedPer100g.sodium_mg === undefined || normalizedPer100g.sodium_mg === null) &&
    typeof input.saltGramsPer100g === 'number'
  ) {
    normalizedPer100g.sodium_mg = saltGramsToSodiumMg(input.saltGramsPer100g);
  }

  const perServing = scaleNutrientProfile(normalizedPer100g, input.servingSizeG ?? null);
  const servingSizeG = input.servingSizeG && input.servingSizeG > 0 ? input.servingSizeG : null;

  return {
    serving_size_g: servingSizeG,
    ...(input.servingLabel ? { serving_label: input.servingLabel } : {}),
    nutriscore_grade: input.nutriScoreGrade ?? null,
    per_100g: normalizedPer100g,
    per_serving: perServing,
    daily_value_pct: computeDailyValuePct(perServing),
  };
}
