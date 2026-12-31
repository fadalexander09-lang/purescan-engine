import {
  evaluateScan,
  nonNegative,
  nutrientKeys,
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
  mapBounded,
  type PureScanConnectorHub,
  type UsdaFdcConnector,
} from '@purescan/connectors';
import {
  verifyAndEvaluate,
  type DatabaseCandidate,
  type LiveLabelEvidence,
} from '@purescan/verifier';

export { validateGtinChecksum } from '@purescan/connectors';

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
  const weights = new Map<string, number>();
  for (const item of req.items) {
    if (nonNegative(item.grams) === 0) continue;
    const name = item.name.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!name) throw new TypeError('Missing meal item name');
    weights.set(name, nonNegative((weights.get(name) ?? 0) + item.grams));
  }
  const ingredients = [...weights.keys()];
  const items = await mapBounded(ingredients, 3, async name => ({
    grams: weights.get(name)!,
    food: (await usda.searchFoods(name, 1)).find(match =>
      nutrientKeys.some(key => match.nutritionPer100g[key] != null)),
  }));
  const records = items.flatMap(({ food }) => food ? [food.provenance] : []);
  const totalGrams = nonNegative(items.reduce((sum, item) => sum + item.grams, 0));
  const matchedGrams = items.reduce((sum, item) => sum + (item.food ? item.grams : 0), 0);
  if (!matchedGrams || !records.length) throw new Error('No matched meal items');

  // A total is known only if every positive-weight item supplied this nutrient.
  const per100g: NutrientProfile = {};
  for (const key of nutrientKeys) {
    let covered = 0;
    let sum = 0;
    for (const { food, grams } of items) {
      const value = food?.nutritionPer100g[key];
      if (value == null) continue;
      covered += grams;
      sum += nonNegative(value) * grams;
    }
    per100g[key] = covered === totalGrams ? sum / totalGrams : null;
  }
  const result = verifyAndEvaluate({
    source: 'usda_fdc',
    productName: req.mealName,
    ingredients,
    servingSizeG: totalGrams,
    nutritionPer100g: per100g,
    provenance: { source: 'meal_vision_estimate', record_id: req.scanId, retrieved_at: new Date().toISOString() },
    additionalProvenance: records,
  }, null, {
    scanId: req.scanId,
    inputMode: 'meal-vision',
    category: 'food',
    strictnessTier: req.strictnessTier,
  }, index);
  if (matchedGrams < totalGrams) {
    result.summary.headline = {
      en: 'Incomplete meal estimate. Matched ' + matchedGrams + ' of ' + totalGrams + ' g.',
      ar: 'تقدير غير مكتمل. تمت مطابقة ' + matchedGrams + ' من ' + totalGrams + ' غ.',
    };
  }
  return result;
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
      packagingExposure?: 'ambient' | 'hot_acidic_fatty';
      cosmeticApplication?: 'rinse_off' | 'leave_on';
      enrichMissingNutritionViaUsda?: boolean;
      resolveUnknownChemicalsViaPubChem?: boolean;
      liveLabelOverlay?: LiveLabelEvidence | null;
    }
  | {
      mode: 'label-vision';
      scanId: string;
      category: ProductCategory;
      packagingExposure?: 'ambient' | 'hot_acidic_fatty';
      cosmeticApplication?: 'rinse_off' | 'leave_on';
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
      packagingExposure?: 'ambient' | 'hot_acidic_fatty';
      cosmeticApplication?: 'rinse_off' | 'leave_on';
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
        const prod = await this.config.hub.lookupBarcode(payload, this.config.rulepackIndex);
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
              additionalProvenance: prod.additionalProvenance,
              nutritionSources: prod.nutritionSources,
              servingSource: prod.servingSource,
              nutriScoreGrade: prod.nutriScoreGrade,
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
            packagingExposure: payload.packagingExposure,
            cosmeticApplication: payload.cosmeticApplication,
            strictnessTier: payload.strictnessTier,
          },
          this.config.rulepackIndex
        );
      }

      case 'label-vision': {
        return verifyAndEvaluate(
          payload.optionalDbCandidate ?? null,
          payload.liveLabel,
          {
            scanId: payload.scanId,
            inputMode: 'label-vision',
            productName: payload.productName,
            category: payload.category,
            packagingExposure: payload.packagingExposure,
            cosmeticApplication: payload.cosmeticApplication,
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
        return evaluateText(payload, this.config.rulepackIndex);
      }
    }
  }
}

export function evaluateText(payload: Extract<ScanInputPayload, {mode: 'text-search'}>, index: RulepackIndex) {
  return evaluateScan({
    scanId: payload.scanId,
    inputMode: 'text-search',
    category: payload.category,
    productName: payload.productName,
    strictnessTier: payload.strictnessTier,
    cosmeticApplication: payload.cosmeticApplication,
    packagingExposure: payload.packagingExposure,
    ingredients: splitIngredientList(payload.ingredientsText),
    ingredientsRaw: /[\u0600-\u06ff]/.test(payload.ingredientsText)
      ? { ar: payload.ingredientsText } : { en: payload.ingredientsText },
    primarySourceOfTruth: 'merged_verified',
    provenance: [{ source: 'manual_text', record_id: payload.scanId, retrieved_at: new Date().toISOString() }],
  }, index);
}
