import {
  evaluateScan,
  normalizeToken,
  nutrientKeys,
  type NutrientProfile,
  type ProductCategory,
  type ProvenanceRecord,
  type RulepackIndex,
  type StrictnessTier,
  type UnifiedScanResult,
} from '@purescan/core';
import { mapBounded } from './http-resilience.js';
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
 * 3. Local rulepack lookup -> PubChem CAS fallback -> EPA CompTox CTX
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

  async lookupBarcode(options: BarcodeScanOptions, index: RulepackIndex) {
    const product = await this.openFacts.getProductByBarcode(options.barcode, options.category);
    if (!product) return null;
    const additionalProvenance: ProvenanceRecord[] = [];
    const nutritionSources: Partial<Record<keyof NutrientProfile, ProvenanceRecord>> = {};
    let nutritionPer100g = product.nutritionPer100g;
    let servingSizeG = product.servingSizeG;
    let servingSource: ProvenanceRecord | undefined;

    const enrich = options.category === 'food' && options.enrichMissingNutritionViaUsda !== false &&
      nutrientKeys.some(key => product.nutritionPer100g?.[key] == null);
    const unknown = options.resolveUnknownChemicalsViaPubChem
      ? [...new Set(product.ingredientTokens.filter(t => !index.matchToken(t, options.category)))].slice(0, 5)
      : [];
    const [foods, chemicals] = await Promise.all([
      enrich ? this.usda.searchFoods(product.name.en) : [],
      mapBounded(unknown, 2, async token => {
        const compound = await this.pubChem.resolveChemicalName(token);
        const hazard = compound?.casRn && this.epaCompTox.isConfigured
          ? await this.epaCompTox.lookupByCasOrName(compound.casRn) : null;
        return { compound, hazard };
      }),
    ]);
    const match = foods.find(food => {
      if (food.gtinUpc) return /^\d{8,14}$/.test(food.gtinUpc) &&
        food.gtinUpc.padStart(14, '0') === product.barcode.padStart(14, '0');
      return product.brand && food.brandOwner &&
        normalizeToken(product.brand) === normalizeToken(food.brandOwner) &&
        normalizeToken(product.name.en) === normalizeToken(food.description);
    });
    if (match) {
      for (const key of nutrientKeys) {
        const value = match.nutritionPer100g[key];
        if (nutritionPer100g?.[key] == null && value != null) {
          nutritionPer100g = { ...nutritionPer100g, [key]: value };
          nutritionSources[key] = match.provenance;
        }
      }
      if (!servingSizeG && match.servingSizeG) {
        servingSizeG = match.servingSizeG;
        servingSource = match.provenance;
      }
      if (servingSource || Object.keys(nutritionSources).length) additionalProvenance.push(match.provenance);
    }
    const ingredientTokens = [...product.ingredientTokens];
    for (const { compound, hazard } of chemicals) {
      if (compound?.casRn && index.matchToken(compound.casRn, options.category)) {
        ingredientTokens.push(compound.casRn);
        additionalProvenance.push(compound.provenance);
      }
      if (hazard) additionalProvenance.push(hazard.provenance);
    }
    return { ...product, ingredientTokens, nutritionPer100g, servingSizeG,
      servingSource, nutritionSources, additionalProvenance };
  }

  async scanBarcode(options: BarcodeScanOptions, index: RulepackIndex): Promise<UnifiedScanResult | null> {
    const product = await this.lookupBarcode(options, index);
    if (!product) return null;
    const { nutritionPer100g, servingSizeG } = product;
    return evaluateScan(
      {
        scanId: `scan_${product.barcode}_${Date.now()}`,
        inputMode: 'barcode',
        category: options.category,
        strictnessTier: options.strictnessTier,
        barcode: product.barcode,
        productName: product.name,
        brand: product.brand,
        ingredients: product.ingredientTokens,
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
        provenance: [product.provenance, ...product.additionalProvenance],
      },
      index
    );
  }
}
