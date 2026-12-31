import {
  type BilingualText,
  type InputMode,
  type NutrientProfile,
  type ProductCategory,
  type RulepackIndex,
  type StrictnessTier,
  type UnifiedScanResult,
} from '@purescan/core';
import {
  splitIngredientList,
  type PureScanConnectorHub,
  type UsdaFdcConnector,
} from '@purescan/connectors';
import {
  verifyAndEvaluate,
  type DatabaseCandidate,
  type LiveLabelEvidence,
} from '@purescan/verifier';

/**
 * Validates EAN-8, UPC-A (12), EAN-13, or GTIN-14 barcode check digits.
 */
export function validateGtinChecksum(barcode: string): boolean {
  const digits = barcode.replace(/\s+/g, '');
  if (!/^\d{8}$|^\d{12,14}$/.test(digits)) return false;

  const body = digits.slice(0, -1);
  const expectedCheck = Number(digits.slice(-1));
  let sum = 0;

  for (let i = 0; i < body.length; i++) {
    const val = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? val * 3 : val;
  }
  const computedCheck = (10 - (sum % 10)) % 10;
  return computedCheck === expectedCheck;
}

export interface MealItemEstimate {
  name: string;
  grams: number;
}

export interface MealVisionRequest {
  scanId: string;
  mealName: BilingualText;
  items: MealItemEstimate[];
  strictnessTier: StrictnessTier;
}

/**
 * Estimates total meal nutrition by mapping vision-detected food items & gram weights
 * against USDA FoodData Central, returning a schema-valid UnifiedScanResult tagged as
 * `meal-vision` with calibrated estimation confidence.
 */
export async function evaluateMealVision(
  req: MealVisionRequest,
  usda: UsdaFdcConnector,
  index: RulepackIndex
): Promise<UnifiedScanResult> {
  const totals: Required<{
    [K in keyof NutrientProfile]: number;
  }> = {
    calories_kcal: 0,
    protein_g: 0,
    carbs_g: 0,
    sugars_g: 0,
    added_sugars_g: 0,
    fiber_g: 0,
    fat_g: 0,
    saturated_fat_g: 0,
    trans_fat_g: 0,
    sodium_mg: 0,
  };

  let totalGrams = 0;
  const ingredients: string[] = [];

  for (const item of req.items) {
    if (item.grams <= 0) continue;
    totalGrams += item.grams;
    ingredients.push(item.name);

    const matches = await usda.searchFoods(item.name, 1);
    const top = matches[0];
    if (!top) continue;

    const factor = item.grams / 100;
    const p = top.nutritionPer100g;
    totals.calories_kcal += (p.calories_kcal ?? 0) * factor;
    totals.protein_g += (p.protein_g ?? 0) * factor;
    totals.carbs_g += (p.carbs_g ?? 0) * factor;
    totals.sugars_g += (p.sugars_g ?? 0) * factor;
    totals.added_sugars_g += (p.added_sugars_g ?? 0) * factor;
    totals.fiber_g += (p.fiber_g ?? 0) * factor;
    totals.fat_g += (p.fat_g ?? 0) * factor;
    totals.saturated_fat_g += (p.saturated_fat_g ?? 0) * factor;
    totals.trans_fat_g += (p.trans_fat_g ?? 0) * factor;
    totals.sodium_mg += (p.sodium_mg ?? 0) * factor;
  }

  // Convert meal totals back to per-100g so computeNutrition() scales cleanly to totalGrams serving
  const scaleTo100 = totalGrams > 0 ? 100 / totalGrams : 1;
  const round1 = (v: number) => Math.round(v * 10) / 10;

  const per100g: NutrientProfile = {
    calories_kcal: round1(totals.calories_kcal * scaleTo100),
    protein_g: round1(totals.protein_g * scaleTo100),
    carbs_g: round1(totals.carbs_g * scaleTo100),
    sugars_g: round1(totals.sugars_g * scaleTo100),
    added_sugars_g: round1(totals.added_sugars_g * scaleTo100),
    fiber_g: round1(totals.fiber_g * scaleTo100),
    fat_g: round1(totals.fat_g * scaleTo100),
    saturated_fat_g: round1(totals.saturated_fat_g * scaleTo100),
    trans_fat_g: round1(totals.trans_fat_g * scaleTo100),
    sodium_mg: round1(totals.sodium_mg * scaleTo100),
  };

  return verifyAndEvaluate(
    {
      source: 'usda_fdc',
      productName: req.mealName,
      ingredients,
      servingSizeG: round1(totalGrams),
      nutritionPer100g: per100g,
      provenance: {
        source: 'usda_fdc',
        record_id: req.scanId,
        revision: null,
        retrieved_at: new Date().toISOString(),
      },
    },
    null,
    {
      scanId: req.scanId,
      inputMode: 'meal-vision',
      category: 'food',
      strictnessTier: req.strictnessTier,
    },
    index
  );
}

export interface RouterConfig {
  enabledInputs: InputMode[];
  hub: PureScanConnectorHub;
  rulepackIndex: RulepackIndex;
}

export type ScanInputPayload =
  | {
      mode: 'barcode';
      scanId: string;
      barcode: string;
      category: Extract<ProductCategory, 'food' | 'cosmetics'>;
      strictnessTier: StrictnessTier;
      liveLabelOverlay?: LiveLabelEvidence | null;
    }
  | {
      mode: 'label-vision';
      scanId: string;
      category: ProductCategory;
      strictnessTier: StrictnessTier;
      productName?: BilingualText;
      liveLabel: LiveLabelEvidence;
      optionalDbCandidate?: DatabaseCandidate | null;
    }
  | {
      mode: 'meal-vision';
      scanId: string;
      mealName: BilingualText;
      items: MealItemEstimate[];
      strictnessTier: StrictnessTier;
    }
  | {
      mode: 'text-search';
      scanId: string;
      category: ProductCategory;
      strictnessTier: StrictnessTier;
      productName: BilingualText;
      ingredientsText: string;
    };

/**
 * PureScanInputRouter enforces developer-configured input modularity (`enabledInputs`)
 * and routes Barcode, Label Vision, Meal Vision, and Text inputs through the same
 * verified pipeline.
 */
export class PureScanInputRouter {
  private readonly enabled: Set<InputMode>;

  constructor(private readonly config: RouterConfig) {
    this.enabled = new Set(config.enabledInputs);
  }

  isEnabled(mode: InputMode): boolean {
    return this.enabled.has(mode);
  }

  async handle(payload: ScanInputPayload): Promise<UnifiedScanResult | null> {
    if (!this.enabled.has(payload.mode)) {
      throw new Error(`Input mode "${payload.mode}" is disabled in PureScan configuration.`);
    }

    switch (payload.mode) {
      case 'barcode': {
        if (!validateGtinChecksum(payload.barcode)) {
          throw new Error(`Invalid GTIN/EAN/UPC barcode checksum: ${payload.barcode}`);
        }
        const prod = await this.config.hub.openFacts.getProductByBarcode(
          payload.barcode,
          payload.category
        );
        const dbCandidate: DatabaseCandidate | null = prod
          ? {
              source: prod.source,
              barcode: prod.barcode,
              productName: prod.name,
              brand: prod.brand,
              ingredients: prod.ingredientTokens,
              ingredientsRaw: prod.ingredientsRaw,
              packagingMaterials: prod.packagingMaterials,
              novaGroup: prod.novaGroup,
              servingSizeG: prod.servingSizeG,
              nutritionPer100g: prod.nutritionPer100g,
              lastModifiedUnix: prod.lastModifiedUnix,
              provenance: prod.provenance,
            }
          : null;

        if (!dbCandidate && !payload.liveLabelOverlay) return null;

        return verifyAndEvaluate(
          dbCandidate,
          payload.liveLabelOverlay ?? null,
          {
            scanId: payload.scanId,
            inputMode: 'barcode',
            category: payload.category,
            strictnessTier: payload.strictnessTier,
          },
          this.config.rulepackIndex
        );
      }

      case 'label-vision': {
        const db: DatabaseCandidate | null = payload.optionalDbCandidate ?? (payload.productName
          ? {
              source: 'open_food_facts_v2',
              productName: payload.productName,
              ingredients: payload.liveLabel.ingredients,
              provenance: {
                source: 'live_label_ocr',
                record_id: payload.scanId,
                revision: null,
                retrieved_at: new Date().toISOString(),
              },
            }
          : null);

        return verifyAndEvaluate(
          payload.optionalDbCandidate ?? null,
          payload.liveLabel,
          {
            scanId: payload.scanId,
            inputMode: 'label-vision',
            category: payload.category,
            strictnessTier: payload.strictnessTier,
          },
          this.config.rulepackIndex
        );
      }

      case 'meal-vision': {
        return evaluateMealVision(
          {
            scanId: payload.scanId,
            mealName: payload.mealName,
            items: payload.items,
            strictnessTier: payload.strictnessTier,
          },
          this.config.hub.usda,
          this.config.rulepackIndex
        );
      }

      case 'text-search': {
        const tokens = splitIngredientList(payload.ingredientsText);
        return verifyAndEvaluate(
          null,
          {
            ingredients: tokens,
            ingredientsRaw: { en: payload.ingredientsText, ar: payload.ingredientsText },
            ocrLegibility: 1.0,
          },
          {
            scanId: payload.scanId,
            inputMode: 'text-search',
            category: payload.category,
            strictnessTier: payload.strictnessTier,
          },
          this.config.rulepackIndex
        );
      }
    }
  }
}
