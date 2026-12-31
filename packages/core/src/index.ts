import { auditMacroCalories, computeNutrition, type ComputeNutritionInput } from './nutrition-engine.js';
import { cleanIngredients, type RulepackIndex } from './rulepack-loader.js';
import { scoreToxicity, type ToxicityInput } from './toxicity-engine.js';
import type {
  BilingualText,
  InputMode,
  PrimarySourceOfTruth,
  ProvenanceRecord,
  UnifiedScanResult,
  VerificationConflict,
} from './types.js';

export * from './types.js';
export * from './rulepack-loader.js';
export * from './toxicity-engine.js';
export * from './nutrition-engine.js';

export interface EvaluateScanRequest extends ToxicityInput {
  scanId: string;
  scannedAt?: string;
  inputMode: InputMode;
  productName: BilingualText;
  barcode?: string | null;
  brand?: string | null;
  region?: string | null;
  ingredientsRaw?: { en?: string | null; ar?: string | null };
  nutritionInput?: ComputeNutritionInput | null;
  primarySourceOfTruth?: PrimarySourceOfTruth;
  provenance?: ProvenanceRecord[];
}

export function evaluateScan(
  request: EvaluateScanRequest,
  index: RulepackIndex
): UnifiedScanResult {
  if (!request.scanId?.trim() || !request.productName?.en?.trim() || !request.productName?.ar?.trim() ||
      !['barcode', 'text-search', 'meal-vision', 'label-vision'].includes(request.inputMode)) {
    throw new TypeError('Invalid scan identity or input mode');
  }
  if (request.primarySourceOfTruth !== undefined &&
      !['live_label_ocr', 'open_food_facts_v2', 'open_beauty_facts_v2', 'usda_fdc',
        'meal_vision_estimate', 'merged_verified'].includes(request.primarySourceOfTruth)) {
    throw new TypeError('Invalid primary source');
  }
  if (request.provenance && (!request.provenance.length || request.provenance.some(p =>
    !p.source?.trim() || !Number.isFinite(Date.parse(p.retrieved_at))))) {
    throw new TypeError('Invalid provenance');
  }
  const scannedAt = request.scannedAt ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(scannedAt))) throw new TypeError('Invalid scan timestamp');
  const nutrition =
    request.category === 'food' && request.nutritionInput
      ? computeNutrition(request.nutritionInput)
      : null;

  const { toxicity, normalizedIngredients } = scoreToxicity(
    {
      ...request,
      nutritionPer100g: nutrition?.per_100g ?? request.nutritionPer100g ?? null,
    },
    index
  );

  const macroCheck = auditMacroCalories(nutrition?.per_100g, request.nutritionInput?.alcoholGramsPer100g);
  const conflicts: VerificationConflict[] = [];
  let confidence = 75;

  if (macroCheck.status === 'passed') {
    confidence += 10;
  } else if (macroCheck.status === 'mismatch') {
    confidence -= 15;
    conflicts.push({
      code: 'MACRO_CALORIE_MISMATCH',
      severity: 'medium',
      message: {
        en: `Reported calories (${macroCheck.reported_kcal} kcal) differ from macro sum (${macroCheck.calculated_kcal} kcal).`,
        ar: `السعرات المعلنة (${macroCheck.reported_kcal} سعرة) تختلف عن مجموع الماكروز (${macroCheck.calculated_kcal} سعرة).`,
      },
    });
  }

  const missing = !cleanIngredients(request.ingredients).length && request.category !== 'packaging';
  const unresolved = normalizedIngredients.filter(i => i.risk_level === 'unknown').length;
  if (unresolved) confidence -= 20;
  if (request.category === 'food' && macroCheck.status === 'not_applicable') confidence -= 20;
  if (missing) {
    confidence -= 20;
    conflicts.push({
      code: 'MISSING_INGREDIENTS',
      severity: 'high',
      message: {
        en: 'Ingredient list is missing; photograph the back label for a complete audit.',
        ar: 'قائمة المكونات غير متوفرة؛ يرجى تصوير الملصق الخلفي لفحص مكتمل.',
      },
    });
  }

  confidence = Math.max(0, Math.min(100, confidence));
  const confidenceTier = confidence >= 80 ? 'high' : confidence >= 50 ? 'medium' : 'low';

  const verdictHeadlines: Record<typeof toxicity.verdict, BilingualText> = {
    clean: {
      en: `Clean profile (${toxicity.score}/100) under ${toxicity.strictness_tier} tier with no major hazards detected.`,
      ar: `تقييم نظيف (${toxicity.score}/100) ضمن مستوى ${toxicity.strictness_tier} بدون مخاطر رئيسية.`,
    },
    acceptable: {
      en: `Acceptable (${toxicity.score}/100) with ${toxicity.deductions.length} noted caveat(s).`,
      ar: `مقبول (${toxicity.score}/100) مع ${toxicity.deductions.length} ملاحظة مسجلة.`,
    },
    caution: {
      en: `Caution (${toxicity.score}/100): multiple flagged additives or risk factors detected.`,
      ar: `يُنصح بالحذر (${toxicity.score}/100): تم رصد عدة إضافات أو عوامل خطورة.`,
    },
    avoid: {
      en: `Avoid (${toxicity.score}/100). Review the listed deductions.`,
      ar: `يُنصح بتجنّبه (${toxicity.score}/100): راجع الخصومات المدرجة.`,
    },
  };

  const headline = verdictHeadlines[toxicity.verdict];
  if (missing || unresolved) {
    const warning = missing ? 'Missing ingredient list' : String(unresolved) + ' unresolved ingredient(s)';
    const warningAr = missing ? 'قائمة المكونات مفقودة' : String(unresolved) + ' مكونات غير مؤكدة';
    headline.en = warning + '. Verify the label. ' +
      (toxicity.verdict === 'clean' ? 'Only known matches were scored.' : headline.en);
    headline.ar = warningAr + '. تحقق من الملصق. ' +
      (toxicity.verdict === 'clean' ? 'التقييم للمكونات المعروفة فقط.' : headline.ar);
  }

  const cleanerAlternativeTip: BilingualText =
    request.category === 'food'
      ? {
          en: 'Choose minimally processed (NOVA 1-2) alternatives with short, recognizable whole ingredients and glass packaging.',
          ar: 'اختر بدائل قليلة المعالجة (NOVA 1-2) بمكونات طبيعية قصيرة وواضحة وتغليف زجاجي.',
        }
      : request.category === 'cosmetics'
        ? {
            en: 'Look for fragrance-free, PFAS-free formulas with transparent INCI lists and gentle surfactants.',
            ar: 'ابحث عن تركيبات خالية من العطور غير المفصّلة والـ PFAS وبقائمة مكونات INCI شفافة ولطيفة.',
          }
        : {
            en: 'Prefer inert materials (glass, 304/316 stainless steel) or OEKO-TEX / GOTS certified natural fibers.',
            ar: 'فضّل المواد الخاملة (زجاج أو ستانلس ستيل 304/316) أو الألياف الطبيعية الحاصلة على شهادة OEKO-TEX أو GOTS.',
          };

  return {
    schema_version: '1.0.0',
    scan_id: request.scanId,
    scanned_at: scannedAt,
    input_mode: request.inputMode,
    category: request.category,
    product: {
      barcode: request.barcode ?? null,
      name: request.productName,
      brand: request.brand ?? null,
      region: request.region ?? null,
      packaging_materials: request.packagingMaterials ?? [],
      certifications: request.certifications ?? [],
      ingredients_raw: request.ingredientsRaw ?? { en: null, ar: null },
      ingredients_normalized: normalizedIngredients,
    },
    toxicity,
    nutrition,
    verification: {
      confidence_score: confidence,
      confidence_tier: confidenceTier,
      conflict_detected: conflicts.length > 0,
      primary_source_of_truth: request.primarySourceOfTruth ?? 'merged_verified',
      ingredient_overlap_ratio: null,
      macro_calorie_check: macroCheck,
      conflicts,
      provenance: request.provenance ?? [
        {
          source: 'purescan_core_rulepacks',
          record_id: request.barcode ?? request.scanId,
          revision: '2026.1',
          retrieved_at: scannedAt,
        },
      ],
    },
    summary: {
      headline,
      cleaner_alternative_tip: cleanerAlternativeTip,
    },
  };
}

// Both public entry points apply the same runtime checks.
export const evaluateProduct = evaluateScan;
