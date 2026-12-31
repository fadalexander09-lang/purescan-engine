import { normalizeToken } from '@purescan/core/normalize';
import type { VerificationResult, BilingualText, ConfidenceTier, StrictnessTier, VerdictCode } from '@purescan/core';

export type SupportedLocale = 'en' | 'ar';
export type TextDirection = 'ltr' | 'rtl';

export function getDirection(locale: SupportedLocale): TextDirection {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

export const UI_LABELS = {
  verdicts: {
    clean: { en: 'Clean', ar: 'نظيف / آمن' },
    acceptable: { en: 'Acceptable with Caveats', ar: 'مقبول مع ملاحظات' },
    caution: { en: 'Caution', ar: 'يُنصح بالحذر' },
    avoid: { en: 'Avoid', ar: 'يُنصح بتجنّبه' },
  } satisfies Record<VerdictCode, BilingualText>,

  strictness: {
    standard: { en: 'Standard', ar: 'قياسي' },
    moderate: { en: 'Moderate', ar: 'متوسط' },
    strict: { en: 'Strict', ar: 'صارم' },
  } satisfies Record<StrictnessTier, BilingualText>,

  confidence: {
    high: { en: 'High Confidence', ar: 'ثقة عالية' },
    medium: { en: 'Medium Confidence', ar: 'ثقة متوسطة' },
    low: { en: 'Low Confidence', ar: 'ثقة منخفضة' },
  } satisfies Record<ConfidenceTier, BilingualText>,

  nutrition: {
    title: { en: 'Nutrition Facts', ar: 'القيمة الغذائية' },
    per_100g: { en: 'Per 100g', ar: 'لكل 100 غ' },
    per_serving: { en: 'Per Serving', ar: 'لكل حصة' },
    daily_value: { en: '% Daily Value', ar: '% من الاحتياج اليومي' },
    calories: { en: 'Calories', ar: 'السعرات الحرارية' },
    protein: { en: 'Protein', ar: 'البروتين' },
    carbs: { en: 'Total Carbohydrates', ar: 'إجمالي الكربوهيدرات' },
    sugars: { en: 'Total Sugars', ar: 'السكريات الكلية' },
    added_sugars: { en: 'Added Sugars', ar: 'السكر المضاف' },
    fiber: { en: 'Dietary Fiber', ar: 'الألياف الغذائية' },
    fat: { en: 'Total Fat', ar: 'إجمالي الدهون' },
    saturated_fat: { en: 'Saturated Fat', ar: 'الدهون المشبعة' },
    trans_fat: { en: 'Trans Fat', ar: 'الدهون المتحولة' },
    sodium: { en: 'Sodium', ar: 'الصوديوم' },
  },

  units: {
    kcal: { en: 'kcal', ar: 'سعرة' },
    g: { en: 'g', ar: 'غ' },
    mg: { en: 'mg', ar: 'ملغ' },
    mcg: { en: 'mcg', ar: 'مكغ' },
    ml: { en: 'ml', ar: 'مل' },
  },

  banners: {
    conflictDetected: {
      en: 'Review the scan evidence and verification warnings.',
      ar: 'راجع أدلة الفحص وتنبيهات التحقق.',
    },
    promptBackLabel: {
      en: 'Photograph the back label for higher verification confidence.',
      ar: 'صوّر الملصق الخلفي للمنتج لرفع دقة التحقق ونسبة الثقة.',
    },
  },
} as const;

export interface ENumberEntry {
  code: string;
  name: BilingualText;
  role: BilingualText;
}

export const E_NUMBER_GLOSSARY: Record<string, ENumberEntry> = {
  E102: { code: 'E102', name: { en: 'Tartrazine (Yellow 5)', ar: 'تارترازين (أصفر 5)' }, role: { en: 'Synthetic Color', ar: 'لون صناعي' } },
  E110: { code: 'E110', name: { en: 'Sunset Yellow FCF', ar: 'أصفر الغروب' }, role: { en: 'Synthetic Color', ar: 'لون صناعي' } },
  E127: { code: 'E127', name: { en: 'Erythrosine (Red 3)', ar: 'إريثروسين (أحمر 3)' }, role: { en: 'Synthetic Color', ar: 'لون صناعي' } },
  E129: { code: 'E129', name: { en: 'Allura Red AC (Red 40)', ar: 'أحمر ألورا (أحمر 40)' }, role: { en: 'Synthetic Color', ar: 'لون صناعي' } },
  E171: { code: 'E171', name: { en: 'Titanium Dioxide', ar: 'ثاني أكسيد التيتانيوم' }, role: { en: 'Whitening Colorant', ar: 'ملوّن مبيّض' } },
  E211: { code: 'E211', name: { en: 'Sodium Benzoate', ar: 'بنزوات الصوديوم' }, role: { en: 'Preservative', ar: 'مادة حافظة' } },
  E250: { code: 'E250', name: { en: 'Sodium Nitrite', ar: 'نتريت الصوديوم' }, role: { en: 'Curing Preservative', ar: 'مادة حافظة للحوم' } },
  E320: { code: 'E320', name: { en: 'Butylated Hydroxyanisole (BHA)', ar: 'مضاد الأكسدة BHA' }, role: { en: 'Synthetic Antioxidant', ar: 'مضاد أكسدة صناعي' } },
  E321: { code: 'E321', name: { en: 'Butylated Hydroxytoluene (BHT)', ar: 'مضاد الأكسدة BHT' }, role: { en: 'Synthetic Antioxidant', ar: 'مضاد أكسدة صناعي' } },
  E322: { code: 'E322', name: { en: 'Lecithins', ar: 'ليسيثين' }, role: { en: 'Emulsifier', ar: 'مستحلب' } },
  E330: { code: 'E330', name: { en: 'Citric Acid', ar: 'حمض الستريك' }, role: { en: 'Acidity Regulator', ar: 'منظّم حموضة' } },
  E407: { code: 'E407', name: { en: 'Carrageenan', ar: 'كاراجينان' }, role: { en: 'Thickener', ar: 'مادة مثخّنة' } },
  E433: { code: 'E433', name: { en: 'Polysorbate 80', ar: 'بوليسوربات 80' }, role: { en: 'Synthetic Emulsifier', ar: 'مستحلب صناعي' } },
  E466: { code: 'E466', name: { en: 'Carboxymethylcellulose', ar: 'كربوكسي ميثيل السليلوز' }, role: { en: 'Thickener / Emulsifier', ar: 'مثخّن ومستحلب' } },
  E621: { code: 'E621', name: { en: 'Monosodium Glutamate (MSG)', ar: 'غلوتامات أحادية الصوديوم' }, role: { en: 'Flavor Enhancer', ar: 'معزّز نكهة' } },
  E950: { code: 'E950', name: { en: 'Acesulfame Potassium', ar: 'أسيسولفام البوتاسيوم' }, role: { en: 'Artificial Sweetener', ar: 'محلّي صناعي' } },
  E951: { code: 'E951', name: { en: 'Aspartame', ar: 'أسبارتام' }, role: { en: 'Artificial Sweetener', ar: 'محلّي صناعي' } },
  E955: { code: 'E955', name: { en: 'Sucralose', ar: 'سوكرالوز' }, role: { en: 'Artificial Sweetener', ar: 'محلّي صناعي' } },
};

export function lookupENumber(code: string): ENumberEntry | undefined {
  const normalized = normalizeToken(code).toUpperCase();
  return Object.hasOwn(E_NUMBER_GLOSSARY, normalized) ? E_NUMBER_GLOSSARY[normalized] : undefined;
}

export function pickText(text: BilingualText, locale: SupportedLocale): string {
  return locale === 'ar' ? text.ar : text.en;
}

export function formatNutrientValue(
  value: number | null | undefined,
  unit: keyof typeof UI_LABELS.units,
  locale: SupportedLocale,
  easternArabicDigits = false
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return locale === 'ar' ? 'غير متوفر' : 'N/A';
  }
  const formatter = new Intl.NumberFormat(
    locale === 'ar' && easternArabicDigits ? 'ar-EG' : 'en-US',
    { maximumFractionDigits: 1 }
  );
  const unitLabel = pickText(UI_LABELS.units[unit], locale);
  return `${formatter.format(value)} ${unitLabel}`;
}

// Use the verifier's localized, code-specific explanations including all concurrent conflicts.
export function conflictBanner(verification: Pick<VerificationResult, 'conflicts'>, locale: SupportedLocale): string {
  return verification.conflicts.map(conflict => pickText(conflict.message, locale)).join(' ');
}
