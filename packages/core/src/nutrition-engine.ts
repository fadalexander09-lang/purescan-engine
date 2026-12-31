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

function round1(val: number): number {
  return Math.round(val * 10) / 10;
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
  if (!servingSizeG || servingSizeG <= 0) {
    return { ...per100g };
  }
  const factor = servingSizeG / 100;
  const scale = (v: number | null | undefined): number | null =>
    typeof v === 'number' ? round1(v * factor) : null;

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
 * Expected kcal = 4*Protein + 4*NetCarbs + 2*Fiber + 9*Fat
 * Tolerance: +-15% (or +-20 kcal for low-calorie foods < 100 kcal).
 */
export function auditMacroCalories(profile: NutrientProfile | null | undefined): MacroCalorieCheck {
  if (
    !profile ||
    typeof profile.calories_kcal !== 'number' ||
    typeof profile.protein_g !== 'number' ||
    typeof profile.carbs_g !== 'number' ||
    typeof profile.fat_g !== 'number'
  ) {
    return { status: 'not_applicable' };
  }

  const fiber = typeof profile.fiber_g === 'number' ? Math.min(profile.fiber_g, profile.carbs_g) : 0;
  const netCarbs = Math.max(0, profile.carbs_g - fiber);
  const calculated = round1(
    4 * profile.protein_g + 4 * netCarbs + 2 * fiber + 9 * profile.fat_g
  );
  const reported = profile.calories_kcal;
  const diff = Math.abs(reported - calculated);

  if (reported < 100) {
    const deltaPct = reported > 0 ? round1((diff / reported) * 100) : 0;
    return {
      status: diff <= 20 ? 'passed' : 'mismatch',
      reported_kcal: reported,
      calculated_kcal: calculated,
      delta_pct: deltaPct,
    };
  }

  const deltaPct = round1((diff / reported) * 100);
  return {
    status: deltaPct <= 15 ? 'passed' : 'mismatch',
    reported_kcal: reported,
    calculated_kcal: calculated,
    delta_pct: deltaPct,
  };
}

export interface ComputeNutritionInput {
  per100g: NutrientProfile;
  servingSizeG?: number | null;
  servingLabel?: BilingualText;
  nutriScoreGrade?: NutriScoreGrade;
  saltGramsPer100g?: number | null;
}

export function computeNutrition(input: ComputeNutritionInput): NutritionResult {
  const normalizedPer100g: NutrientProfile = { ...input.per100g };
  if (
    (normalizedPer100g.sodium_mg === undefined || normalizedPer100g.sodium_mg === null) &&
    typeof input.saltGramsPer100g === 'number'
  ) {
    normalizedPer100g.sodium_mg = saltGramsToSodiumMg(input.saltGramsPer100g);
  }

  const servingSizeG = input.servingSizeG ?? null;
  const perServing = scaleNutrientProfile(normalizedPer100g, servingSizeG);

  return {
    serving_size_g: servingSizeG,
    ...(input.servingLabel ? { serving_label: input.servingLabel } : {}),
    nutriscore_grade: input.nutriScoreGrade ?? null,
    per_100g: normalizedPer100g,
    per_serving: perServing,
    daily_value_pct: computeDailyValuePct(perServing),
  };
}
