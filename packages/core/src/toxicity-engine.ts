import { validateProfile } from './nutrition-engine.js';
import { cleanIngredients, normalizeToken, type RulepackIndex } from './rulepack-loader.js';
import type {
  DeductionItem,
  GreenwashingFlag,
  NormalizedIngredient,
  NutrientProfile,
  ProductCategory,
  SeverityLevel,
  StrictnessTier,
  ToxicityResult,
  VerdictCode,
} from './types.js';

const DEDUCTION_MATRIX: Record<SeverityLevel, Record<StrictnessTier, number>> = {
  critical: { standard: -45, moderate: -50, strict: -55 },
  high: { standard: -25, moderate: -30, strict: -35 },
  moderate: { standard: -8, moderate: -15, strict: -22 },
  low: { standard: 0, moderate: -5, strict: -12 },
};

const NOVA_PENALTY: Record<3 | 4, Record<StrictnessTier, number>> = {
  3: { standard: 0, moderate: -3, strict: -6 },
  4: { standard: -5, moderate: -12, strict: -18 },
};

export interface ToxicityInput {
  category: ProductCategory;
  strictnessTier: StrictnessTier;
  ingredients: string[];
  packagingMaterials?: string[];
  packagingExposure?: 'ambient' | 'hot_acidic_fatty';
  cosmeticApplication?: 'rinse_off' | 'leave_on';
  certifications?: string[];
  frontClaims?: string[];
  novaGroup?: 1 | 2 | 3 | 4 | null;
  nutritionPer100g?: NutrientProfile | null;
}

export interface ToxicityEvaluationOutput {
  toxicity: ToxicityResult;
  normalizedIngredients: NormalizedIngredient[];
}

export function verdictFromScore(score: number): VerdictCode {
  if (score >= 80) return 'clean';
  if (score >= 60) return 'acceptable';
  if (score >= 40) return 'caution';
  return 'avoid';
}

export function scoreToxicity(
  input: ToxicityInput,
  index: RulepackIndex
): ToxicityEvaluationOutput {
  const tier = input.strictnessTier;
  if (!Object.hasOwn(DEDUCTION_MATRIX.high, tier) || typeof tier !== 'string' ||
      !['food', 'cosmetics', 'packaging', 'textiles'].includes(input.category)) {
    throw new TypeError('Invalid tier or category');
  }
  if (input.novaGroup != null && ![1,2,3,4].includes(input.novaGroup)) throw new TypeError('Invalid NOVA group');
  if (input.nutritionPer100g) validateProfile(input.nutritionPer100g);
  const deductions: DeductionItem[] = [];
  const seenIds = new Set<string>();
  const normalizedIngredients: NormalizedIngredient[] = [];
  const greenwashingFlags: GreenwashingFlag[] = [];

  let hardCap: number | null = null;
  const applyCap = (cap: number) => {
    hardCap = hardCap === null ? cap : Math.min(hardCap, cap);
  };

  // 1. Evaluate ingredients & materials
  const ingredients = cleanIngredients(input.ingredients);
  const materials = input.packagingMaterials ?? [];
  const combinedTokens = [
    ...ingredients.map(token => ({ token, material: false })),
    ...materials.map(token => ({ token, material: true })),
  ];

  const isLeaveOn =
    input.category === 'cosmetics' && input.cosmeticApplication === 'leave_on';
  const isHotAcidFat = input.packagingExposure === 'hot_acidic_fatty';

  const unresolved = new Set<string>();
  for (const { token: rawToken, material } of combinedTokens) {
    const matches = index.matchAll(rawToken, material ? 'packaging' : input.category);
    if (!matches.length) {
      const key = normalizeToken(rawToken);
      if (!material && !unresolved.has(key)) {
        unresolved.add(key);
        normalizedIngredients.push({
          canonical_id: normalizeToken(rawToken).replace(/\s+/g, '_'),
          cas_rn: null,
          e_number: null,
          pubchem_cid: null,
          dtxsid: null,
          name: { en: rawToken.trim(), ar: rawToken.trim() },
          risk_level: 'unknown',
        });
      }
      continue;
    }

    for (const matched of matches) {
      if (seenIds.has(matched.canonical_id)) continue;
      seenIds.add(matched.canonical_id);

      normalizedIngredients.push({
        canonical_id: matched.canonical_id,
        cas_rn: matched.cas_rn,
        e_number: matched.e_number,
        pubchem_cid: matched.pubchem_cid,
        dtxsid: matched.dtxsid,
        name: matched.name,
        risk_level: matched.severity,
      });

      if (matched.severity === 'critical') applyCap(35);
      if (matched.severity === 'high') applyCap(55);

      let pts = DEDUCTION_MATRIX[matched.severity][tier];
      if (isLeaveOn && matched.category === 'cosmetics') {
        pts = Math.round(pts * 1.2);
      }
      if (isHotAcidFat && matched.category === 'packaging') {
        pts = Math.round(pts * 1.5);
      }

      if (pts < 0) {
        deductions.push({
          id: matched.canonical_id,
          label: matched.name,
          severity: matched.severity,
          points: pts,
          reason: matched.reason,
          source: matched.source,
          source_url: matched.source_url,
        });
      }
    }
  }

  // 2. Packaging heat+acid+fat warning for generic plastic (when not already flagged as PFAS/BPA)
  if (
    isHotAcidFat &&
    !deductions.some(d => index.byCanonicalId.get(d.id.toLowerCase())?.category === 'packaging') &&
    materials.some((m) => {
      const n = normalizeToken(m);
      return (
        !index.inertPackagingMaterials.has(n) &&
        /(?<![\p{L}\p{N}])(?:plastic|pet|pp|بلاستيك)(?![\p{L}\p{N}])/u.test(n)
      );
    })
  ) {
    const plasticPts = tier === 'standard' ? -8 : tier === 'moderate' ? -15 : -22;
    deductions.push({
      id: 'plastic_heat_acid_fat',
      label: {
        en: 'Plastic Packaging with Heat / Acid / Fat Exposure',
        ar: 'تغليف بلاستيكي معرض للحرارة أو الحموضة أو الدهون',
      },
      severity: 'moderate',
      points: plasticPts,
      reason: {
        en: 'Heat, acidity, and fats accelerate microplastic and additive leaching from plastic containers.',
        ar: 'الحرارة والحموضة والدهون تسرّع تسرّب الميكروبلاستيك والمواد المضافة من العبوات البلاستيكية.',
      },
      source: 'PureScan Packaging Leaching Rubric',
      source_url: null,
    });
  }

  // 3. NOVA processing penalties (Food only)
  if (input.category === 'food' && (input.novaGroup === 3 || input.novaGroup === 4)) {
    const novaPts = NOVA_PENALTY[input.novaGroup][tier];
    if (novaPts < 0) {
      deductions.push({
        id: `nova_${input.novaGroup}`,
        label:
          input.novaGroup === 4
            ? { en: 'Ultra-Processed Food (NOVA 4)', ar: 'غذاء فائق المعالجة (NOVA 4)' }
            : { en: 'Processed Food (NOVA 3)', ar: 'غذاء معالَج (NOVA 3)' },
        severity: input.novaGroup === 4 ? 'moderate' : 'low',
        points: novaPts,
        reason:
          input.novaGroup === 4
            ? {
                en: 'Classified as NOVA 4 ultra-processed formulation with industrial additives.',
                ar: 'مصنّف كغذاء فائق المعالجة (NOVA 4) يحتوي على إضافات صناعية.',
              }
            : {
                en: 'Processed food (NOVA 3); penalized lightly under Moderate/Strict tiers.',
                ar: 'غذاء معالَج (NOVA 3)؛ يُخصم بشكل خفيف في المستويين المتوسط والصارم.',
              },
        source: 'Open Food Facts NOVA Classification',
        source_url: 'https://world.openfoodfacts.org/nova',
      });
    }
  }

  // 4. Nutritional red flags (Food only)
  const nut = input.nutritionPer100g;
  if (input.category === 'food' && nut) {
    if ((nut.trans_fat_g ?? 0) > 0.1 && !seenIds.has('partially_hydrogenated_oil')) {
      applyCap(35);
      deductions.push({
        id: 'trans_fat_detected',
        label: { en: 'Trans Fat Detected (>0.1g/100g)', ar: 'دهون متحولة (>0.1 غ/100 غ)' },
        severity: 'critical',
        points: DEDUCTION_MATRIX.critical[tier],
        reason: {
          en: 'Contains measurable trans fats linked to cardiovascular risk.',
          ar: 'يحتوي على دهون متحولة مرتبطة بمخاطر القلب والأوعية الدموية.',
        },
        source: 'WHO REPLACE / PureScan Nutrition Red-Flag Rubric',
        source_url: null,
      });
    }
    if ((nut.added_sugars_g ?? 0) > 15) {
      deductions.push({
        id: 'high_added_sugar',
        label: { en: 'Excess Added Sugar (>15g/100g)', ar: 'سكر مضاف مرتفع (>15 غ/100 غ)' },
        severity: 'moderate',
        points: tier === 'standard' ? -8 : tier === 'moderate' ? -15 : -20,
        reason: {
          en: `High added sugar content (${nut.added_sugars_g}g per 100g).`,
          ar: `نسبة سكر مضاف مرتفعة (${nut.added_sugars_g} غ لكل 100 غ).`,
        },
        source: 'PureScan Nutrition Red-Flag Rubric',
        source_url: null,
      });
    }
    if ((nut.sodium_mg ?? 0) > 600) {
      deductions.push({
        id: 'high_sodium',
        label: { en: 'High Sodium (>600mg/100g)', ar: 'صوديوم مرتفع (>600 ملغ/100 غ)' },
        severity: 'low',
        points: tier === 'standard' ? -4 : tier === 'moderate' ? -8 : -12,
        reason: {
          en: `High sodium concentration (${nut.sodium_mg}mg per 100g).`,
          ar: `تركيز صوديوم مرتفع (${nut.sodium_mg} ملغ لكل 100 غ).`,
        },
        source: 'WHO Sodium Guidelines / PureScan Rubric',
        source_url: null,
      });
    }
  }

  // 5. Greenwashing Detector
  const hasTrustedTextileCert = (input.certifications ?? []).some((c) =>
    index.trustedCertifications.has(normalizeToken(c))
  );

  for (const claim of input.frontClaims ?? []) {
    const nc = normalizeToken(claim);
    if (input.category === 'cosmetics' && /\bsul(?:f|ph)ate[- ]free\b|خال من الكبريتات/u.test(nc) &&
        (seenIds.has('sodium_lauryl_sulfate') ||
          ingredients.some(t => /\bsodium c14\s*-\s*16 olefin sulfonate\b/.test(normalizeToken(t))))) {
      greenwashingFlags.push({ claim, finding: {
        en: 'Check the sulfate-free claim against the listed sulfate or alternative surfactant.',
        ar: 'تحقق من ادعاء الخلو من الكبريتات ومن المواد المنظفة المدرجة أو البديلة.',
      } });
    }
    if (/\bbpa[- ]free\b|خال من البيسفينول/u.test(nc) &&
        (seenIds.has('bpa_epoxy_liner') || materials.some(t => {
          const material = normalizeToken(t);
          return /\b(bps|bpf|bisphenol [sf])\b/.test(material) ||
            (isHotAcidFat && /\b(polycarbonate|tritan)\b/.test(material));
        }))) {
      greenwashingFlags.push({ claim, finding: {
        en: 'Check the BPA-free claim and verify the liner or plastic composition.',
        ar: 'تحقق من ادعاء الخلو من مادة BPA ومن تركيبة البطانة أو البلاستيك.',
      } });
    }
    if (
      (nc.includes('natural') || nc.includes('طبيعي')) &&
      (input.novaGroup === 4 ||
        deductions.some((d) => d.severity === 'critical' || d.severity === 'high' || d.severity === 'moderate'))
    ) {
      greenwashingFlags.push({
        claim,
        finding: {
          en: 'Front label claims "Natural" while containing synthetic additives or NOVA 4 ultra-processing.',
          ar: 'يدّعي الملصق الأمامي أنه "طبيعي" رغم احتوائه على إضافات صناعية أو معالجة فائقة NOVA 4.',
        },
      });
    }
    if (
      (nc.includes('no artificial color') || nc.includes('بدون الوان صناعيه')) &&
      (seenIds.has('E171') || seenIds.has('E102') || seenIds.has('E127'))
    ) {
      greenwashingFlags.push({
        claim,
        finding: {
          en: 'Claims "No Artificial Colors" while containing restricted colorants such as E171 or synthetic dyes.',
          ar: 'يدّعي خلوّه من الألوان الصناعية رغم احتوائه على ملونات مقيّدة مثل E171 أو أصباغ صناعية.',
        },
      });
    }
    if (
      (nc.includes('wrinkle-free') || nc.includes('stain-resistant') || nc.includes('مقاوم للبقع')) &&
      !hasTrustedTextileCert
    ) {
      greenwashingFlags.push({
        claim,
        finding: {
          en: 'Performance textile claim without OEKO-TEX/GOTS certification often indicates PFAS or formaldehyde finishes.',
          ar: 'ادعاء مقاومة البقع أو التجعّد بدون شهادة OEKO-TEX أو GOTS يشير غالباً لمعالجة PFAS أو فورمالديهايد.',
        },
      });
    }
  }

  // 6. Final deterministic score with Hard Cap clamping
  const totalDeductions = deductions.reduce((acc, d) => acc + d.points, 0);
  let rawScore = Math.max(0, Math.min(100, 100 + totalDeductions));
  let capApplied: number | null = null;
  if (hardCap !== null && rawScore > hardCap) {
    rawScore = hardCap;
    capApplied = hardCap;
  }

  return {
    toxicity: {
      score: rawScore,
      verdict: verdictFromScore(rawScore),
      strictness_tier: tier,
      cap_applied: capApplied,
      nova_group: input.novaGroup ?? null,
      deductions,
      greenwashing_flags: greenwashingFlags,
    },
    normalizedIngredients,
  };
}
