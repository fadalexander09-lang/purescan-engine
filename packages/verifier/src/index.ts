import {
  auditMacroCalories,
  evaluateScan,
  normalizeToken,
  cleanIngredients,
  nutrientKeys,
  validateProfile,
  type BilingualText,
  type InputMode,
  type NutrientProfile,
  type NutriScoreGrade,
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
  alcoholGramsPer100g?: number;
  ingredientsRaw?: { en?: string | null; ar?: string | null };
  packagingMaterials?: string[];
  novaGroup?: 1 | 2 | 3 | 4 | null;
  servingSizeG?: number | null;
  nutritionPer100g?: NutrientProfile | null;
  lastModifiedUnix?: number | null;
  provenance: ProvenanceRecord;
  additionalProvenance?: ProvenanceRecord[];
  servingSource?: ProvenanceRecord;
  nutritionSources?: Partial<Record<keyof NutrientProfile, ProvenanceRecord>>;
  nutriScoreGrade?: NutriScoreGrade;
}

export interface LiveLabelEvidence {
  ingredients: string[];
  alcoholGramsPer100g?: number;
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
  productName?: BilingualText;
  region?: string | null;
  certifications?: string[];
  packagingExposure?: 'ambient' | 'hot_acidic_fatty';
  cosmeticApplication?: 'rinse_off' | 'leave_on';
  preferLiveLabelOnConflict?: boolean;
  nowUnixSec?: number;
}

function evidence(tokens: string[], index: RulepackIndex, category: ProductCategory) {
  const ids = new Set<string>();
  const risky = new Set<string>();
  for (const token of tokens) {
    const matches = index.matchAll(token, category);
    if (!matches.length) ids.add(normalizeToken(token));
    for (const m of matches) {
      ids.add(m.canonical_id.toLowerCase());
      if (m.severity === 'critical' || m.severity === 'high') risky.add(m.canonical_id);
    }
  }
  return { ids, risky };
}

export function computeJaccardOverlap(a: Set<string>, b: Set<string>): number | null {
  if (!a.size || !b.size) return null;
  let intersection = 0;
  for (const item of a) if (b.has(item)) intersection++;
  return intersection / (a.size + b.size - intersection);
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
  if (!Number.isFinite(nowSec) || nowSec < 0) throw new RangeError('Invalid reference time');
  if (db) db = { ...db, ingredients: cleanIngredients(db.ingredients) };
  if (live) live = { ...live, ingredients: cleanIngredients(live.ingredients) };
  for (const source of [db, live]) {
    if (source?.nutritionPer100g) validateProfile(source.nutritionPer100g);
    if (source?.servingSizeG != null && !Number.isFinite(source.servingSizeG)) throw new RangeError('Invalid serving size');
  }
  const nowIso = new Date(nowSec * 1000).toISOString();
  const preferLive = options.preferLiveLabelOnConflict ?? true;

  const conflicts: VerificationConflict[] = [];
  const provenance: ProvenanceRecord[] = [];
  if (db) provenance.push(db.provenance, ...(db.additionalProvenance ?? []));
  const liveRecord = live?.provenance ?? { source: 'live_label_ocr', record_id: options.scanId, retrieved_at: nowIso };
  if (live) provenance.push(liveRecord);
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
  if (live && (!live.ingredients.length || !Number.isFinite(live.ocrLegibility) ||
      live.ocrLegibility < 0.7 || live.ocrLegibility > 1)) {
    lowOcrQuality = true;
    confidence -= 20;
    conflicts.push({
      code: 'LOW_OCR_QUALITY',
      severity: 'medium',
      message: {
        en: 'Label ingredients are missing or unreadable. Please recapture the label.',
        ar: 'المكونات مفقودة أو غير مقروءة. يرجى إعادة تصوير الملصق.',
      },
    });
  }

  if (db?.ingredients.length && live && !lowOcrQuality) {
    const { ids: dbSet, risky: dbRisky } = evidence(db.ingredients, index, options.category);
    const { ids: liveSet, risky: liveRisky } = evidence(live.ingredients, index, options.category);
    overlapRatio = computeJaccardOverlap(dbSet, liveSet);

    const addedRisky = [...liveRisky].filter((id) => !dbRisky.has(id));
    const removedRisky = [...dbRisky].filter((id) => !liveRisky.has(id));

    if (overlapRatio !== null && (overlapRatio < 0.75 || addedRisky.length > 0 || removedRisky.length > 0)) {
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
    } else if (overlapRatio !== null && overlapRatio >= 0.85) {
      confidence += 35;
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
  } else if (live && !db?.ingredients.length && !lowOcrQuality) {
    confidence += live.ocrLegibility >= 0.9 ? 25 : 0;
  }

  // DB freshness signal
  if (db?.lastModifiedUnix && Number.isFinite(db.lastModifiedUnix) && db.lastModifiedUnix > 0 && db.lastModifiedUnix <= nowSec) {
    const ageDays = (nowSec - db.lastModifiedUnix) / 86400;
    if (ageDays <= 365) {
      confidence += 10;
    } else if (ageDays > 730 && (!live || lowOcrQuality)) {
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
  const meal = options.inputMode === 'meal-vision';
  if (meal) confidence -= 25;
  const usableLive = live && !lowOcrQuality &&
    (!db?.ingredients.length || !reformulationDetected || (preferLive && live.ocrLegibility >= 0.85))
    ? live : null;
  const merged = !!(usableLive && db?.ingredients.length && !reformulationDetected);
  const primarySource: PrimarySourceOfTruth = meal ? 'meal_vision_estimate' :
    merged ? 'merged_verified' : usableLive ? 'live_label_ocr' : db?.source ?? 'merged_verified';
  const winner = merged && db && usableLive && db.ingredients.length > usableLive.ingredients.length
    ? db : usableLive ?? db;
  const winningIngredients = winner?.ingredients ?? [];
  const winningRaw = winner?.ingredientsRaw ?? {};
  const winningNutrition: NutrientProfile = {};
  // The schema has no field map. Keep record identity and tag field assignments in source.
  function attribute(field: string, record?: ProvenanceRecord) {
    if (record) provenance.push({ ...record, source: record.source + ':' + field });
  }
  if (winningIngredients.length) attribute('ingredients', winner === db ? db?.provenance : liveRecord);
  for (const key of nutrientKeys) {
    const liveValue = usableLive?.nutritionPer100g?.[key];
    const value = liveValue ?? db?.nutritionPer100g?.[key] ?? null;
    winningNutrition[key] = value;
    if (value != null) attribute(key, liveValue != null ? liveRecord :
      db?.nutritionSources?.[key] ?? db?.provenance);
  }
  const liveServing = usableLive?.servingSizeG;
  const useLiveServing = liveServing != null && liveServing > 0;
  const winningServingG = useLiveServing ? liveServing : db?.servingSizeG ?? null;
  if (winningServingG && winningServingG > 0) attribute('serving_size_g', useLiveServing ? liveRecord : db?.servingSource ?? db?.provenance);
  const hasNutrition = options.category === 'food' &&
    !!(usableLive?.nutritionPer100g || db?.nutritionPer100g);
  const alcohol = usableLive?.alcoholGramsPer100g ?? db?.alcoholGramsPer100g;
  const macroCheck = auditMacroCalories(hasNutrition ? winningNutrition : null, alcohol);
  const missingNutrition = options.category === 'food' && macroCheck.status === 'not_applicable';
  if (missingNutrition) confidence -= 20;
  if (macroCheck.status === 'passed') {
    confidence += 10;
  } else if (macroCheck.status === 'mismatch') {
    confidence -= 15;
    conflicts.push({
      code: 'MACRO_CALORIE_MISMATCH',
      severity: 'medium',
      message: {
        en: `Reported calories (${macroCheck.reported_kcal} kcal) disagree with macro calculation (${macroCheck.calculated_kcal} kcal).`,
        ar: `السعرات المعلنة (${macroCheck.reported_kcal} سعرة) لا تتطابق مع مجموع الماكروز (${macroCheck.calculated_kcal} سعرة).`,
      },
    });
  }

  // Missing ingredients penalty
  if ((!winningIngredients.length || (live && !live.ingredients.length)) && options.category !== 'packaging') {
    confidence -= 20;
    conflicts.push({
      code: 'MISSING_INGREDIENTS',
      severity: 'high',
      message: {
        en: 'Ingredient evidence is incomplete. Scan the ingredients panel.',
        ar: 'قائمة المكونات غير مكتملة؛ يرجى تصوير قائمة المكونات.',
      },
    });
  }

  const matches = winningIngredients.map(token => index.matchAll(token, options.category));
  const unresolved = matches.some(entries => !entries.length);
  const identified = matches.filter(entries => entries.some(m => m.cas_rn || m.e_number)).length;
  if (winningIngredients.length && identified / winningIngredients.length >= 0.9) confidence += 10;
  if (unresolved) confidence -= 20;
  const ceiling = unresolved || !winningIngredients.length || lowOcrQuality || missingNutrition ? 79 : 100;
  const finalConfidence = Math.max(0, Math.min(ceiling, Math.round(confidence)));
  const confidenceTier = finalConfidence >= 80 ? 'high' : finalConfidence >= 50 ? 'medium' : 'low';

  const result = evaluateScan(
    {
      scanId: options.scanId,
      scannedAt: nowIso,
      inputMode: options.inputMode,
      category: options.category,
      strictnessTier: options.strictnessTier,
      barcode: db?.barcode ?? null,
      productName: options.productName ?? db?.productName ?? { en: 'Scanned Label', ar: 'ملصق ممسوح' },
      brand: db?.brand ?? null,
      region: options.region ?? null,
      ingredients: winningIngredients,
      ingredientsRaw: winningRaw,
      packagingMaterials: usableLive?.packagingMaterials?.length ? usableLive.packagingMaterials : db?.packagingMaterials ?? [],
      certifications: options.certifications ?? [],
      frontClaims: usableLive?.frontClaims ?? [],
      packagingExposure: options.packagingExposure,
      cosmeticApplication: options.cosmeticApplication,
      novaGroup: db?.novaGroup ?? null,
      nutritionInput:
        hasNutrition
          ? {
              per100g: winningNutrition,
              alcoholGramsPer100g: alcohol,
              nutriScoreGrade: db?.nutriScoreGrade,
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
