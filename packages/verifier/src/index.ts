import {
  auditMacroCalories,
  evaluateScan,
  normalizeToken,
  type BilingualText,
  type InputMode,
  type NutrientProfile,
  type PrimarySourceOfTruth,
  type ProductCategory,
  type ProvenanceRecord,
  type RulepackIndex,
  type StrictnessTier,
  type UnifiedScanResult,
  type VerificationConflict,
} from '@purescan/core';

export interface DatabaseCandidate {
  source: 'open_food_facts_v2' | 'open_beauty_facts_v2' | 'usda_fdc';
  barcode?: string | null;
  productName: BilingualText;
  brand?: string | null;
  ingredients: string[];
  ingredientsRaw?: { en?: string | null; ar?: string | null };
  packagingMaterials?: string[];
  novaGroup?: 1 | 2 | 3 | 4 | null;
  servingSizeG?: number | null;
  nutritionPer100g?: NutrientProfile | null;
  lastModifiedUnix?: number | null;
  provenance: ProvenanceRecord;
}

export interface LiveLabelEvidence {
  ingredients: string[];
  ingredientsRaw?: { en?: string | null; ar?: string | null };
  servingSizeG?: number | null;
  nutritionPer100g?: NutrientProfile | null;
  frontClaims?: string[];
  packagingMaterials?: string[];
  ocrLegibility: number; // 0.0 to 1.0
  provenance?: ProvenanceRecord;
}

export interface VerifyAndEvaluateOptions {
  scanId: string;
  inputMode: InputMode;
  category: ProductCategory;
  strictnessTier: StrictnessTier;
  region?: string | null;
  certifications?: string[];
  packagingExposure?: 'ambient' | 'hot_acidic_fatty';
  cosmeticApplication?: 'rinse_off' | 'leave_on';
  preferLiveLabelOnConflict?: boolean;
  nowUnixSec?: number;
}

function canonicalizeSet(tokens: string[], index: RulepackIndex): Set<string> {
  const out = new Set<string>();
  for (const t of tokens) {
    const matched = index.matchToken(t);
    if (matched) {
      out.add(matched.canonical_id.toLowerCase());
    } else {
      const norm = normalizeToken(t);
      if (norm) out.add(norm);
    }
  }
  return out;
}

export function computeJaccardOverlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return Math.round((intersection / union) * 1000) / 1000;
}

function findHighRiskIds(tokens: string[], index: RulepackIndex): Set<string> {
  const risky = new Set<string>();
  for (const t of tokens) {
    const m = index.matchToken(t);
    if (m && (m.severity === 'critical' || m.severity === 'high')) {
      risky.add(m.canonical_id);
    }
  }
  return risky;
}

/**
 * Internal Verification Layer:
 * Triangulates DB record vs. Live OCR/Vision label, detects reformulations,
 * checks serving size & Atwater macro consistency, calculates Confidence Score (0-100),
 * and enforces the Source-of-Truth conflict policy before returning a UnifiedScanResult.
 */
export function verifyAndEvaluate(
  db: DatabaseCandidate | null,
  live: LiveLabelEvidence | null,
  options: VerifyAndEvaluateOptions,
  index: RulepackIndex
): UnifiedScanResult {
  const nowSec = options.nowUnixSec ?? Math.floor(Date.now() / 1000);
  const nowIso = new Date(nowSec * 1000).toISOString();
  const preferLive = options.preferLiveLabelOnConflict ?? true;

  const conflicts: VerificationConflict[] = [];
  const provenance: ProvenanceRecord[] = [];
  if (db) provenance.push(db.provenance);
  if (live) {
    provenance.push(
      live.provenance ?? {
        source: 'live_label_ocr',
        record_id: options.scanId,
        revision: null,
        retrieved_at: nowIso,
      }
    );
  }
  if (provenance.length === 0) {
    provenance.push({
      source: 'purescan_verifier_manual',
      record_id: options.scanId,
      revision: null,
      retrieved_at: nowIso,
    });
  }

  let confidence = 50;
  let overlapRatio: number | null = null;
  let reformulationDetected = false;
  let lowOcrQuality = false;

  // Stage A & B: DB vs Live Label cross-check
  if (live && live.ocrLegibility < 0.7) {
    lowOcrQuality = true;
    confidence -= 20;
    conflicts.push({
      code: 'LOW_OCR_QUALITY',
      severity: 'medium',
      message: {
        en: `Live label OCR legibility is low (${Math.round(live.ocrLegibility * 100)}%); please recapture in better lighting.`,
        ar: `وضوح قراءة الملصق الحي منخفض (${Math.round(live.ocrLegibility * 100)}%)؛ يرجى إعادة التصوير بإضاءة أوضح.`,
      },
    });
  }

  if (db && live && !lowOcrQuality) {
    const dbSet = canonicalizeSet(db.ingredients, index);
    const liveSet = canonicalizeSet(live.ingredients, index);
    overlapRatio = computeJaccardOverlap(dbSet, liveSet);

    const dbRisky = findHighRiskIds(db.ingredients, index);
    const liveRisky = findHighRiskIds(live.ingredients, index);
    const addedRisky = [...liveRisky].filter((id) => !dbRisky.has(id));
    const removedRisky = [...dbRisky].filter((id) => !liveRisky.has(id));

    if (overlapRatio < 0.75 || addedRisky.length > 0 || removedRisky.length > 0) {
      reformulationDetected = true;
      confidence -= 25;
      const diffDetailEn =
        addedRisky.length > 0
          ? ` Live label includes unrecorded high-risk substance(s): ${addedRisky.join(', ')}.`
          : '';
      const diffDetailAr =
        addedRisky.length > 0
          ? ` الملصق الحي يحتوي على مواد عالية الخطورة غير مسجلة في القاعدة: ${addedRisky.join('، ')}.`
          : '';

      conflicts.push({
        code: 'REFORMULATION_DETECTED',
        severity: 'high',
        message: {
          en: `Ingredient mismatch between database and live label (overlap ${Math.round(overlapRatio * 100)}%).${diffDetailEn}`,
          ar: `تعارض في المكونات بين قاعدة البيانات والملصق الحي (نسبة التطابق ${Math.round(overlapRatio * 100)}%).${diffDetailAr}`,
        },
      });
    } else if (overlapRatio >= 0.85) {
      confidence += 35;
    } else {
      confidence += 15;
    }

    // Serving size mismatch (> 10%)
    if (
      typeof db.servingSizeG === 'number' &&
      db.servingSizeG > 0 &&
      typeof live.servingSizeG === 'number' &&
      live.servingSizeG > 0
    ) {
      const ratioDiff = Math.abs(db.servingSizeG - live.servingSizeG) / db.servingSizeG;
      if (ratioDiff > 0.1) {
        confidence -= 10;
        conflicts.push({
          code: 'SERVING_SIZE_MISMATCH',
          severity: 'medium',
          message: {
            en: `Serving size differs: database lists ${db.servingSizeG}g while live label shows ${live.servingSizeG}g.`,
            ar: `اختلاف في حجم الحصة: قاعدة البيانات تسجل ${db.servingSizeG} غ بينما الملصق الحي يظهر ${live.servingSizeG} غ.`,
          },
        });
      }
    }
  } else if (live && !db && !lowOcrQuality) {
    confidence += live.ocrLegibility >= 0.9 ? 25 : 15;
  }

  // DB freshness signal
  if (db?.lastModifiedUnix) {
    const ageDays = (nowSec - db.lastModifiedUnix) / 86400;
    if (ageDays <= 365) {
      confidence += 10;
    } else if (ageDays > 730 && !live) {
      confidence -= 15;
      conflicts.push({
        code: 'STALE_DB_RECORD',
        severity: 'low',
        message: {
          en: 'Database record has not been updated in over 24 months; verify against physical packaging.',
          ar: 'سجل قاعدة البيانات لم يُحدّث منذ أكثر من 24 شهراً؛ يُفضّل التحقق من العبوة الفعلية.',
        },
      });
    }
  }

  // Source-of-Truth Policy
  let primarySource: PrimarySourceOfTruth;
  let winningIngredients: string[];
  let winningNutrition: NutrientProfile | null;
  let winningServingG: number | null;
  let winningRaw: { en?: string | null; ar?: string | null };

  if (options.inputMode === 'meal-vision') {
    primarySource = 'meal_vision_estimate';
    confidence -= 25;
    winningIngredients = live?.ingredients ?? db?.ingredients ?? [];
    winningNutrition = live?.nutritionPer100g ?? db?.nutritionPer100g ?? null;
    winningServingG = live?.servingSizeG ?? db?.servingSizeG ?? null;
    winningRaw = live?.ingredientsRaw ?? db?.ingredientsRaw ?? {};
  } else if (live && !lowOcrQuality && (!db || (reformulationDetected && preferLive && live.ocrLegibility >= 0.85))) {
    primarySource = 'live_label_ocr';
    winningIngredients = live.ingredients;
    winningNutrition = live.nutritionPer100g ?? db?.nutritionPer100g ?? null;
    winningServingG = live.servingSizeG ?? db?.servingSizeG ?? null;
    winningRaw = live.ingredientsRaw ?? db?.ingredientsRaw ?? {};
  } else if (db && live && !lowOcrQuality && !reformulationDetected) {
    primarySource = 'merged_verified';
    winningIngredients = live.ingredients.length >= db.ingredients.length ? live.ingredients : db.ingredients;
    winningNutrition = live.nutritionPer100g ?? db.nutritionPer100g ?? null;
    winningServingG = live.servingSizeG ?? db.servingSizeG ?? null;
    winningRaw = {
      en: live.ingredientsRaw?.en ?? db.ingredientsRaw?.en ?? null,
      ar: live.ingredientsRaw?.ar ?? db.ingredientsRaw?.ar ?? null,
    };
  } else if (db) {
    primarySource = db.source;
    winningIngredients = db.ingredients;
    winningNutrition = db.nutritionPer100g ?? null;
    winningServingG = db.servingSizeG ?? null;
    winningRaw = db.ingredientsRaw ?? {};
  } else {
    primarySource = 'live_label_ocr';
    winningIngredients = live?.ingredients ?? [];
    winningNutrition = live?.nutritionPer100g ?? null;
    winningServingG = live?.servingSizeG ?? null;
    winningRaw = live?.ingredientsRaw ?? {};
  }

  // Stage C: Macro-calorie arithmetic check on winning nutrition
  const macroCheck = auditMacroCalories(winningNutrition);
  if (macroCheck.status === 'passed') {
    confidence += 10;
  } else if (macroCheck.status === 'mismatch') {
    confidence -= 15;
    conflicts.push({
      code: 'MACRO_CALORIE_MISMATCH',
      severity: 'medium',
      message: {
        en: `Reported calories (${macroCheck.reported_kcal} kcal) disagree with macro calculation (${macroCheck.calculated_kcal} kcal, Δ${macroCheck.delta_pct}%).`,
        ar: `السعرات المعلنة (${macroCheck.reported_kcal} سعرة) لا تتطابق مع مجموع الماكروز (${macroCheck.calculated_kcal} سعرة، فرق ${macroCheck.delta_pct}%).`,
      },
    });
  }

  // Missing ingredients penalty
  if (winningIngredients.length === 0 && options.category !== 'packaging') {
    confidence -= 20;
    conflicts.push({
      code: 'MISSING_INGREDIENTS',
      severity: 'high',
      message: {
        en: 'No ingredients available from database or live label; scan the ingredients panel.',
        ar: 'لا توجد قائمة مكونات في القاعدة أو الملصق؛ يرجى تصوير قائمة المكونات.',
      },
    });
  }

  // Clamp confidence & evaluate through @purescan/core
  const finalConfidence = Math.max(0, Math.min(100, Math.round(confidence)));
  const confidenceTier = finalConfidence >= 80 ? 'high' : finalConfidence >= 50 ? 'medium' : 'low';

  const result = evaluateScan(
    {
      scanId: options.scanId,
      scannedAt: nowIso,
      inputMode: options.inputMode,
      category: options.category,
      strictnessTier: options.strictnessTier,
      barcode: db?.barcode ?? null,
      productName: db?.productName ?? { en: 'Scanned Label', ar: 'ملصق ممسوح' },
      brand: db?.brand ?? null,
      region: options.region ?? null,
      ingredients: winningIngredients,
      ingredientsRaw: winningRaw,
      packagingMaterials: live?.packagingMaterials ?? db?.packagingMaterials ?? [],
      certifications: options.certifications ?? [],
      frontClaims: live?.frontClaims ?? [],
      packagingExposure: options.packagingExposure,
      cosmeticApplication: options.cosmeticApplication,
      novaGroup: db?.novaGroup ?? null,
      nutritionInput:
        options.category === 'food' && winningNutrition
          ? {
              per100g: winningNutrition,
              servingSizeG: winningServingG,
            }
          : null,
      primarySourceOfTruth: primarySource,
      provenance,
    },
    index
  );

  // Override verification block with full triangulated verifier findings
  return {
    ...result,
    verification: {
      confidence_score: finalConfidence,
      confidence_tier: confidenceTier,
      conflict_detected: conflicts.length > 0,
      primary_source_of_truth: primarySource,
      ingredient_overlap_ratio: overlapRatio,
      macro_calorie_check: macroCheck,
      conflicts,
      provenance,
    },
  };
}
