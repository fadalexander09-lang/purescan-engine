import {
  evaluateScan,
  type ProductCategory,
  type ProvenanceRecord,
  type RulepackIndex,
  type StrictnessTier,
  type UnifiedScanResult,
} from '@purescan/core';
import { EpaCompToxConnector, type EpaCompToxConfig } from './epa-comptox.js';
import { OpenFactsConnector, type OpenFactsConfig } from './open-food-facts.js';
import { PubChemConnector, type PubChemConfig } from './pubchem.js';
import { UsdaFdcConnector, type UsdaFdcConfig } from './usda-fdc.js';

export interface ConnectorHubConfig {
  openFacts: OpenFactsConfig;
  usda?: UsdaFdcConfig;
  pubChem?: PubChemConfig;
  epaCompTox?: EpaCompToxConfig;
}

export interface BarcodeScanOptions {
  barcode: string;
  category: Extract<ProductCategory, 'food' | 'cosmetics'>;
  strictnessTier: StrictnessTier;
  resolveUnknownChemicalsViaPubChem?: boolean;
  enrichMissingNutritionViaUsda?: boolean;
  frontClaims?: string[];
  packagingExposure?: 'ambient' | 'hot_acidic_fatty';
  cosmeticApplication?: 'rinse_off' | 'leave_on';
}

/**
 * PureScanConnectorHub orchestrates the 2026 official API fallback chain:
 * 1. OFF v2 / OBF v2 barcode lookup
 * 2. Optional USDA FDC nutrition enrichment when food calories/macros are missing
 * 3. Local Rulepack + EFSA OFT 3.0 O(1) lookup -> PubChem CAS fallback -> EPA CompTox CTX
 * 4. Feeds normalized payload directly into `@purescan/core` evaluateScan()
 */
export class PureScanConnectorHub {
  readonly openFacts: OpenFactsConnector;
  readonly usda: UsdaFdcConnector;
  readonly pubChem: PubChemConnector;
  readonly epaCompTox: EpaCompToxConnector;

  constructor(config: ConnectorHubConfig) {
    this.openFacts = new OpenFactsConnector(config.openFacts);
    this.usda = new UsdaFdcConnector(config.usda);
    this.pubChem = new PubChemConnector(config.pubChem);
    this.epaCompTox = new EpaCompToxConnector(config.epaCompTox);
  }

  async scanBarcode(
    options: BarcodeScanOptions,
    index: RulepackIndex
  ): Promise<UnifiedScanResult | null> {
    const product = await this.openFacts.getProductByBarcode(options.barcode, options.category);
    if (!product) return null;

    const provenance: ProvenanceRecord[] = [product.provenance];
    let nutritionPer100g = product.nutritionPer100g;
    let servingSizeG = product.servingSizeG;

    // 1. Enrich missing food calories/macros via USDA FDC
    const missingCalories =
      options.category === 'food' &&
      (!nutritionPer100g || nutritionPer100g.calories_kcal === null || nutritionPer100g.calories_kcal === undefined);

    if (missingCalories && (options.enrichMissingNutritionViaUsda ?? true)) {
      const usdaMatches = await this.usda.searchFoods(product.name.en, 1);
      const best = usdaMatches[0];
      if (best) {
        nutritionPer100g = best.nutritionPer100g;
        servingSizeG = servingSizeG ?? best.servingSizeG;
        provenance.push(best.provenance);
      }
    }

    // 2. Optionally resolve unmatched chemical names via PubChem -> re-match by CAS RN
    const enrichedIngredients = [...product.ingredientTokens];
    if (options.resolveUnknownChemicalsViaPubChem) {
      const unmatched = product.ingredientTokens.filter((t) => !index.matchToken(t)).slice(0, 5);
      for (const token of unmatched) {
        const resolved = await this.pubChem.resolveChemicalName(token);
        if (resolved?.casRn) {
          provenance.push(resolved.provenance);
          if (index.matchToken(resolved.casRn)) {
            enrichedIngredients.push(resolved.casRn);
          }
          if (this.epaCompTox.isConfigured) {
            const ctx = await this.epaCompTox.lookupByCasOrName(resolved.casRn);
            if (ctx) provenance.push(ctx.provenance);
          }
        }
      }
    }

    return evaluateScan(
      {
        scanId: `scan_${options.barcode}_${Date.now()}`,
        inputMode: 'barcode',
        category: options.category,
        strictnessTier: options.strictnessTier,
        barcode: options.barcode,
        productName: product.name,
        brand: product.brand,
        ingredients: enrichedIngredients,
        ingredientsRaw: product.ingredientsRaw,
        packagingMaterials: product.packagingMaterials,
        packagingExposure: options.packagingExposure,
        cosmeticApplication: options.cosmeticApplication,
        frontClaims: options.frontClaims,
        novaGroup: product.novaGroup,
        nutritionInput:
          options.category === 'food' && nutritionPer100g
            ? {
                per100g: nutritionPer100g,
                servingSizeG,
                nutriScoreGrade: product.nutriScoreGrade,
              }
            : null,
        primarySourceOfTruth: product.source,
        provenance,
      },
      index
    );
  }
}
