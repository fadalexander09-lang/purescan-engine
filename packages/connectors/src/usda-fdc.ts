import type { NutrientProfile, ProvenanceRecord } from '@purescan/core';
import {
  trustedBase,
  fetchJsonWithRetry,
  TtlCache,
  type FetchLike,
} from './http-resilience.js';

/**
 * Official USDA FoodData Central nutrient IDs (per 100g).
 */
const USDA_NUTRIENT_IDS = {
  ENERGY_KCAL: 1008,
  PROTEIN: 1003,
  FAT: 1004,
  CARBS: 1005,
  FIBER: 1079,
  SUGARS: 2000,
  ADDED_SUGARS: 1235,
  SODIUM: 1093,
  SATURATED_FAT: 1258,
  TRANS_FAT: 1257,
} as const;

export interface UsdaFdcConfig {
  apiKey?: string;
  allowDemoKey?: boolean;
  baseUrl?: string;
  cacheTtlMs?: number;
  fetchImpl?: FetchLike;
}

export interface UsdaFoodMatch {
  fdcId: number;
  description: string;
  brandOwner: string | null;
  gtinUpc?: string;
  servingSizeG: number | null;
  nutritionPer100g: NutrientProfile;
  usingDemoKey: boolean;
  rateLimitRemaining: number | null;
  provenance: ProvenanceRecord;
}

interface RawUsdaSearchResponse {
  foods?: Array<{
    fdcId: number;
    description: string;
    brandOwner?: string;
    gtinUpc?: string;
    servingSize?: number;
    servingSizeUnit?: string;
    foodNutrients?: Array<{
      nutrientId?: number;
      value?: number;
    }>;
  }>;
}

export class UsdaFdcConnector {
  private readonly apiKey: string;
  private readonly usingDemoKey: boolean;
  private readonly baseUrl: string;
  private readonly cache: TtlCache<UsdaFoodMatch[]>;
  private readonly fetchImpl?: FetchLike;

  constructor(config: UsdaFdcConfig = {}) {
    const key = config.apiKey?.trim() || process.env['USDA_FDC_API_KEY']?.trim() || (config.allowDemoKey ? 'DEMO_KEY' : '');
    this.apiKey = key === 'DEMO_KEY' && !config.allowDemoKey ? '' : key;
    this.usingDemoKey = key === 'DEMO_KEY';
    this.baseUrl = trustedBase('https://api.nal.usda.gov/fdc/v1', config.baseUrl, config.fetchImpl);
    this.cache = new TtlCache<UsdaFoodMatch[]>(config.cacheTtlMs ?? 24 * 60 * 60 * 1000);
    this.fetchImpl = config.fetchImpl;
  }

  async searchFoods(query: string, pageSize = 5): Promise<UsdaFoodMatch[]> {
    const q = query.trim();
    if (!this.apiKey || !q) return [];
    if (q.length > 512 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) {
      throw new RangeError('Invalid USDA search');
    }

    const cacheKey = `${q.toLowerCase()}:${pageSize}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const url = `${this.baseUrl}/foods/search?query=${encodeURIComponent(q)}&pageSize=${pageSize}&api_key=${encodeURIComponent(this.apiKey)}`;
    const resp = await fetchJsonWithRetry<RawUsdaSearchResponse>(url, {
      fetchImpl: this.fetchImpl,
    });

    if (!resp.ok || !Array.isArray(resp.data?.foods)) {
      return [];
    }

    const nowIso = new Date().toISOString();
    const matches: UsdaFoodMatch[] = resp.data.foods.filter(item =>
      item && Number.isSafeInteger(item.fdcId) && item.fdcId > 0 && typeof item.description === 'string'
    ).map((item) => {
      const byId = new Map<number, number>();
      for (const n of Array.isArray(item.foodNutrients) ? item.foodNutrients : []) {
        if (n && typeof n.nutrientId === 'number' && typeof n.value === 'number' && Number.isFinite(n.value) && n.value >= 0) {
          byId.set(n.nutrientId, n.value);
        }
      }

      const nutritionPer100g: NutrientProfile = {
        calories_kcal: byId.get(USDA_NUTRIENT_IDS.ENERGY_KCAL) ?? null,
        protein_g: byId.get(USDA_NUTRIENT_IDS.PROTEIN) ?? null,
        carbs_g: byId.get(USDA_NUTRIENT_IDS.CARBS) ?? null,
        sugars_g: byId.get(USDA_NUTRIENT_IDS.SUGARS) ?? null,
        added_sugars_g: byId.get(USDA_NUTRIENT_IDS.ADDED_SUGARS) ?? null,
        fiber_g: byId.get(USDA_NUTRIENT_IDS.FIBER) ?? null,
        fat_g: byId.get(USDA_NUTRIENT_IDS.FAT) ?? null,
        saturated_fat_g: byId.get(USDA_NUTRIENT_IDS.SATURATED_FAT) ?? null,
        trans_fat_g: byId.get(USDA_NUTRIENT_IDS.TRANS_FAT) ?? null,
        sodium_mg: byId.get(USDA_NUTRIENT_IDS.SODIUM) ?? null,
      };

      const servingSizeG =
        typeof item.servingSize === 'number' &&
        Number.isFinite(item.servingSize) && item.servingSize > 0 && item.servingSizeUnit?.toLowerCase() === 'g'
          ? item.servingSize
          : null;

      return {
        fdcId: item.fdcId,
        description: item.description,
        gtinUpc: typeof item.gtinUpc === 'string' ? item.gtinUpc : undefined,
        brandOwner: typeof item.brandOwner === 'string' ? item.brandOwner : null,
        servingSizeG,
        nutritionPer100g,
        usingDemoKey: this.usingDemoKey,
        rateLimitRemaining: resp.rateLimitRemaining ?? null,
        provenance: {
          source: 'usda_fdc',
          record_id: String(item.fdcId),
          revision: null,
          retrieved_at: nowIso,
        },
      };
    });

    this.cache.set(cacheKey, matches);
    return matches;
  }
}
