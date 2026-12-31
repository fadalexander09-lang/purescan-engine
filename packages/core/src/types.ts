/**
 * Canonical PureScan Engine types matching `skills/purescan-engine/assets/result-schema.json`.
 */

export type StrictnessTier = 'standard' | 'moderate' | 'strict';
export type InputMode = 'barcode' | 'label-vision' | 'meal-vision' | 'text-search';
export type ProductCategory = 'food' | 'cosmetics' | 'packaging' | 'textiles';
export type SeverityLevel = 'low' | 'moderate' | 'high' | 'critical';
export type RiskLevel = 'safe' | 'low' | 'moderate' | 'high' | 'critical' | 'unknown';
export type VerdictCode = 'clean' | 'acceptable' | 'caution' | 'avoid';
export type ConfidenceTier = 'high' | 'medium' | 'low';
export type NutriScoreGrade = 'a' | 'b' | 'c' | 'd' | 'e' | null;
export type PrimarySourceOfTruth =
  | 'live_label_ocr'
  | 'open_food_facts_v2'
  | 'open_beauty_facts_v2'
  | 'usda_fdc'
  | 'meal_vision_estimate'
  | 'merged_verified';

export interface BilingualText {
  en: string;
  ar: string;
}

export interface NormalizedIngredient {
  canonical_id: string;
  cas_rn: string | null;
  e_number: string | null;
  pubchem_cid: number | null;
  dtxsid: string | null;
  name: BilingualText;
  risk_level: RiskLevel;
}

export interface DeductionItem {
  id: string;
  label: BilingualText;
  severity: SeverityLevel;
  points: number; // Always <= 0
  reason: BilingualText;
  source: string;
  source_url: string | null;
}

export interface GreenwashingFlag {
  claim: string;
  finding: BilingualText;
}

export interface NutrientProfile {
  calories_kcal?: number | null;
  protein_g?: number | null;
  carbs_g?: number | null;
  sugars_g?: number | null;
  added_sugars_g?: number | null;
  fiber_g?: number | null;
  fat_g?: number | null;
  saturated_fat_g?: number | null;
  trans_fat_g?: number | null;
  sodium_mg?: number | null;
}

export interface DailyValuePct {
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  saturated_fat?: number | null;
  fiber?: number | null;
  sodium?: number | null;
}

export interface NutritionResult {
  serving_size_g: number | null;
  serving_label?: BilingualText;
  nutriscore_grade?: NutriScoreGrade;
  per_100g: NutrientProfile;
  per_serving: NutrientProfile;
  daily_value_pct?: DailyValuePct;
}

export interface MacroCalorieCheck {
  status: 'passed' | 'mismatch' | 'not_applicable';
  reported_kcal?: number | null;
  calculated_kcal?: number | null;
  delta_pct?: number | null;
}

export type ConflictCode =
  | 'REFORMULATION_DETECTED'
  | 'SERVING_SIZE_MISMATCH'
  | 'MACRO_CALORIE_MISMATCH'
  | 'LOW_OCR_QUALITY'
  | 'STALE_DB_RECORD'
  | 'MISSING_INGREDIENTS';

export interface VerificationConflict {
  code: ConflictCode;
  severity: 'low' | 'medium' | 'high';
  message: BilingualText;
}

export interface ProvenanceRecord {
  source: string;
  record_id?: string | null;
  revision?: string | number | null;
  retrieved_at: string;
}

export interface VerificationResult {
  confidence_score: number;
  confidence_tier: ConfidenceTier;
  conflict_detected: boolean;
  primary_source_of_truth: PrimarySourceOfTruth;
  ingredient_overlap_ratio?: number | null;
  macro_calorie_check: MacroCalorieCheck;
  conflicts: VerificationConflict[];
  provenance: ProvenanceRecord[];
}

export interface ToxicityResult {
  score: number;
  verdict: VerdictCode;
  strictness_tier: StrictnessTier;
  cap_applied: number | null;
  nova_group?: number | null;
  deductions: DeductionItem[];
  greenwashing_flags: GreenwashingFlag[];
}

export interface UnifiedScanResult {
  schema_version: '1.0.0';
  scan_id: string;
  scanned_at: string;
  input_mode: InputMode;
  category: ProductCategory;
  product: {
    barcode?: string | null;
    name: BilingualText;
    brand?: string | null;
    region?: string | null;
    packaging_materials?: string[];
    certifications?: string[];
    ingredients_raw?: {
      en?: string | null;
      ar?: string | null;
    };
    ingredients_normalized?: NormalizedIngredient[];
  };
  toxicity: ToxicityResult;
  nutrition?: NutritionResult | null;
  verification: VerificationResult;
  summary: {
    headline: BilingualText;
    cleaner_alternative_tip: BilingualText;
  };
}

export interface RulepackEntry {
  canonical_id: string;
  cas_rn: string | null;
  e_number: string | null;
  pubchem_cid: number | null;
  dtxsid: string | null;
  category: ProductCategory;
  severity: SeverityLevel;
  aliases: string[];
  name: BilingualText;
  reason: BilingualText;
  source: string;
  source_url: string | null;
}

export interface RulepackFile {
  schema_version: string;
  pack_id: string;
  updated_at: string;
  sources: string[];
  entries: RulepackEntry[];
  trusted_certifications?: string[];
  inert_packaging_materials?: string[];
}

export interface EfsaSubstanceRecord {
  substance_name: string;
  cas_rn: string;
  ec_number?: string | null;
  ref_value_type?: string | null;
  ref_value_mg_kg_bw_day?: number | null;
}

export interface EfsaIndexFile {
  schema_version: string;
  source: string;
  generated_at: string;
  by_cas: Record<string, EfsaSubstanceRecord>;
}
