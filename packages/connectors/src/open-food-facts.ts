import { normalizeGtin } from './gtin.js';
import {
  saltGramsToSodiumMg,
  type BilingualText,
  type NutrientProfile,
  type NutriScoreGrade,
  type ProvenanceRecord,
} from '@purescan/core';
import {
  trustedBase,
  fetchJsonWithRetry,
  TtlCache,
  type FetchLike,
} from './http-resilience.js';

const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_ar',
  'brands',
  'ingredients_text',
  'ingredients_text_ar',
  'additives_tags',
  'allergens_tags',
  'nutriments',
  'nova_group',
  'nutriscore_grade',
  'packaging_tags',
  'serving_quantity',
  'serving_size',
  'rev',
  'last_modified_t',
].join(',');

export interface OpenFactsConfig {
  appName: string;
  appVersion?: string;
  contactEmail: string;
  foodBaseUrl?: string;
  beautyBaseUrl?: string;
  cacheTtlMs?: number;
  fetchImpl?: FetchLike;
}

export interface NormalizedProductRecord {
  found: boolean;
  source: 'open_food_facts_v2' | 'open_beauty_facts_v2';
  barcode: string;
  name: BilingualText;
  brand: string | null;
  ingredientsRaw: { en: string | null; ar: string | null };
  ingredientTokens: string[];
  packagingMaterials: string[];
  novaGroup: 1 | 2 | 3 | 4 | null;
  nutriScoreGrade: NutriScoreGrade;
  servingSizeG: number | null;
  nutritionPer100g: NutrientProfile | null;
  lastModifiedUnix: number | null;
  provenance: ProvenanceRecord;
}

interface RawOffResponse {
  status?: number;
  product?: {
    code?: string;
    product_name?: string;
    product_name_ar?: string;
    brands?: string;
    ingredients_text?: string;
    ingredients_text_ar?: string;
    additives_tags?: string[];
    packaging_tags?: string[];
    nova_group?: number;
    nutriscore_grade?: string;
    serving_quantity?: number | string;
    rev?: number;
    last_modified_t?: number;
    nutriments?: Record<string, number | string | undefined>;
  };
}

function numOrNull(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

export function splitIngredientList(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  const tokens: string[] = [];
  let current = '';
  let depth = 0;

  for (const ch of raw) {
    if (ch === '(' || ch === '[') depth += 1;
    else if ((ch === ')' || ch === ']') && depth > 0) depth -= 1;

    if ((ch === ',' || ch === '،' || ch === ';' || ch === '؛') && depth === 0) {
      const cleaned = current.trim().replace(/\.$/, '');
      if (cleaned) tokens.push(cleaned);
      current = '';
    } else {
      current += ch;
    }
  }
  const last = current.trim().replace(/\.$/, '');
  if (last) tokens.push(last);
  return tokens;
}

export class OpenFactsConnector {
  private readonly userAgent: string;
  private readonly foodBaseUrl: string;
  private readonly beautyBaseUrl: string;
  private readonly cache: TtlCache<NormalizedProductRecord>;
  private readonly fetchImpl?: FetchLike;

  constructor(config: OpenFactsConfig) {
    if (!config.appName || !config.contactEmail) {
      throw new Error('OpenFactsConnector requires appName and contactEmail for User-Agent compliance');
    }
    this.userAgent = `${config.appName}/${config.appVersion ?? '1.0.0'} (${config.contactEmail})`;
    this.foodBaseUrl = trustedBase('https://world.openfoodfacts.org/api/v2', config.foodBaseUrl, config.fetchImpl);
    this.beautyBaseUrl = trustedBase('https://world.openbeautyfacts.org/api/v2', config.beautyBaseUrl, config.fetchImpl);
    this.cache = new TtlCache<NormalizedProductRecord>(config.cacheTtlMs ?? 24 * 60 * 60 * 1000);
    this.fetchImpl = config.fetchImpl;
  }

  async getProductByBarcode(
    barcode: string,
    domain: 'food' | 'cosmetics' = 'food'
  ): Promise<NormalizedProductRecord | null> {
    const cleanCode = normalizeGtin(barcode);

    const cacheKey = `${domain}:${cleanCode}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const baseUrl = domain === 'food' ? this.foodBaseUrl : this.beautyBaseUrl;
    const source = domain === 'food' ? 'open_food_facts_v2' : 'open_beauty_facts_v2';
    const url = `${baseUrl}/product/${encodeURIComponent(cleanCode)}.json?fields=${OFF_FIELDS}`;

    const resp = await fetchJsonWithRetry<RawOffResponse>(url, {
      headers: { 'User-Agent': this.userAgent },
      fetchImpl: this.fetchImpl,
    });

    if (!resp.ok || !resp.data || resp.data.status !== 1 || !resp.data.product) {
      return null;
    }

    const p = resp.data.product;
    if (p.code && p.code !== cleanCode) return null;
    const nameEn = p.product_name?.trim() || p.product_name_ar?.trim() || `Product ${cleanCode}`;
    const nameAr = p.product_name_ar?.trim() || nameEn;

    const ingEn = p.ingredients_text?.trim() || null;
    const ingAr = p.ingredients_text_ar?.trim() || null;

    const additiveCodes = (p.additives_tags ?? [])
      .map((tag) => tag.replace(/^[a-z]{2}:/i, '').toUpperCase())
      .filter(Boolean);

    const parsedTokens = [
      ...splitIngredientList(ingEn),
      ...splitIngredientList(ingAr),
      ...additiveCodes,
    ];

    const nut = p.nutriments;
    let nutritionPer100g: NutrientProfile | null = null;
    if (domain === 'food' && nut) {
      const sodiumGrams = numOrNull(nut['sodium_100g']);
      const saltGrams = numOrNull(nut['salt_100g']);
      const sodiumMg =
        sodiumGrams !== null
          ? Math.round(sodiumGrams * 1000 * 10) / 10
          : saltGrams !== null
            ? saltGramsToSodiumMg(saltGrams)
            : null;

      nutritionPer100g = {
        calories_kcal: numOrNull(nut['energy-kcal_100g']),
        protein_g: numOrNull(nut['proteins_100g']),
        carbs_g: numOrNull(nut['carbohydrates_100g']),
        sugars_g: numOrNull(nut['sugars_100g']),
        added_sugars_g: numOrNull(nut['added-sugars_100g']),
        fiber_g: numOrNull(nut['fiber_100g']),
        fat_g: numOrNull(nut['fat_100g']),
        saturated_fat_g: numOrNull(nut['saturated-fat_100g']),
        trans_fat_g: numOrNull(nut['trans-fat_100g']),
        sodium_mg: sodiumMg,
      };
    }

    const novaRaw = p.nova_group;
    const novaGroup: 1 | 2 | 3 | 4 | null =
      novaRaw === 1 || novaRaw === 2 || novaRaw === 3 || novaRaw === 4 ? novaRaw : null;

    const rawGrade = p.nutriscore_grade?.toLowerCase();
    const nutriScoreGrade: NutriScoreGrade =
      rawGrade === 'a' || rawGrade === 'b' || rawGrade === 'c' || rawGrade === 'd' || rawGrade === 'e'
        ? rawGrade
        : null;

    const record: NormalizedProductRecord = {
      found: true,
      source,
      barcode: cleanCode,
      name: { en: nameEn, ar: nameAr },
      brand: p.brands?.trim() || null,
      ingredientsRaw: { en: ingEn, ar: ingAr },
      ingredientTokens: parsedTokens,
      packagingMaterials: (p.packaging_tags ?? []).map((t) => t.replace(/^[a-z]{2}:/i, '')),
      novaGroup,
      nutriScoreGrade,
      servingSizeG: numOrNull(p.serving_quantity),
      nutritionPer100g,
      lastModifiedUnix: numOrNull(p.last_modified_t),
      provenance: {
        source,
        record_id: cleanCode,
        revision: p.rev ?? null,
        retrieved_at: new Date().toISOString(),
      },
    };

    this.cache.set(cacheKey, record);
    return record;
  }
}
