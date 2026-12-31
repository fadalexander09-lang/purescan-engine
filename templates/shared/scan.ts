import type { BilingualText, RiskLevel, UnifiedScanResult } from '@purescan/core';

export const riskLabels = {
  safe: { en: 'Safe', ar: 'آمن' },
  low: { en: 'Low', ar: 'منخفض' },
  moderate: { en: 'Moderate', ar: 'متوسط' },
  high: { en: 'High', ar: 'مرتفع' },
  critical: { en: 'Critical', ar: 'حرج' },
  unknown: { en: 'Unknown', ar: 'غير معروف' },
} satisfies Record<RiskLevel, BilingualText>;

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function label(value: unknown) {
  return object(value) && typeof value.en === 'string' && value.en.trim().length > 0 &&
    typeof value.ar === 'string' && value.ar.trim().length > 0;
}

function score(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

function nutrients(value: unknown) {
  return object(value) && Object.values(value).every(n =>
    n === null || (typeof n === 'number' && Number.isFinite(n) && n >= 0));
}

// Check fields consumed by both result views before handing network data to React.
export function isScanResult(value: unknown): value is UnifiedScanResult {
  if (!object(value) || value.schema_version !== '1.0.0' || !object(value.product) ||
      !label(value.product.name) || !object(value.summary) || !label(value.summary.headline)) return false;
  const { toxicity, verification, nutrition } = value;
  const ingredients = value.product.ingredients_normalized;
  if (ingredients !== undefined && (!Array.isArray(ingredients) || !ingredients.every(i =>
    object(i) && typeof i.canonical_id === 'string' && label(i.name) && typeof i.risk_level === 'string' &&
    Object.prototype.hasOwnProperty.call(riskLabels, i.risk_level)))) return false;
  if (!object(toxicity) || !score(toxicity.score) || typeof toxicity.verdict !== 'string' ||
      !['clean', 'acceptable', 'caution', 'avoid'].includes(toxicity.verdict) ||
      !Array.isArray(toxicity.deductions) || !toxicity.deductions.every(d =>
        object(d) && typeof d.id === 'string' && label(d.label) && label(d.reason) &&
        typeof d.source === 'string' && typeof d.points === 'number' && Number.isFinite(d.points) && d.points <= 0)) return false;
  if (!object(verification) || !score(verification.confidence_score) ||
      typeof verification.confidence_tier !== 'string' ||
      !['low', 'medium', 'high'].includes(verification.confidence_tier) ||
      typeof verification.conflict_detected !== 'boolean' || !Array.isArray(verification.conflicts) ||
      !verification.conflicts.every(c => object(c) && label(c.message))) return false;
  return nutrition == null || (object(nutrition) && nutrients(nutrition.per_100g) && nutrients(nutrition.per_serving));
}
