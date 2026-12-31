import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EfsaIndexFile, EfsaSubstanceRecord, RulepackEntry, RulepackFile } from './types.js';

/**
 * Normalizes English and Arabic ingredient tokens for deterministic matching.
 * - Strips Arabic diacritics (tashkeel) and tatweel
 * - Canonicalizes أ/إ/آ -> ا, ى -> ي, ة -> ه
 * - Normalizes whitespace and punctuation
 */
export function normalizeToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\bins\s*(\d{3,4}[a-z]?)\b/gi, 'e$1')
    .replace(/إي\s*(\d{3,4}[a-z]?)/gi, 'e$1')
    .replace(/اي\s*(\d{3,4}[a-z]?)/gi, 'e$1')
    .replace(/[()[\]{},;:•·]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface RulepackIndex {
  byCanonicalId: Map<string, RulepackEntry>;
  byCas: Map<string, RulepackEntry>;
  byENumber: Map<string, RulepackEntry>;
  byAlias: Map<string, RulepackEntry>;
  efsaByCas: Map<string, EfsaSubstanceRecord>;
  trustedCertifications: Set<string>;
  inertPackagingMaterials: Set<string>;
  matchToken(token: string): RulepackEntry | undefined;
}

export function createRulepackIndex(
  packs: RulepackFile[],
  efsaIndex?: EfsaIndexFile
): RulepackIndex {
  const byCanonicalId = new Map<string, RulepackEntry>();
  const byCas = new Map<string, RulepackEntry>();
  const byENumber = new Map<string, RulepackEntry>();
  const byAlias = new Map<string, RulepackEntry>();
  const efsaByCas = new Map<string, EfsaSubstanceRecord>();
  const trustedCertifications = new Set<string>();
  const inertPackagingMaterials = new Set<string>();

  for (const pack of packs) {
    for (const cert of pack.trusted_certifications ?? []) {
      trustedCertifications.add(normalizeToken(cert));
    }
    for (const mat of pack.inert_packaging_materials ?? []) {
      inertPackagingMaterials.add(normalizeToken(mat));
    }
    for (const entry of pack.entries) {
      byCanonicalId.set(entry.canonical_id.toLowerCase(), entry);
      if (entry.cas_rn) {
        byCas.set(entry.cas_rn.trim(), entry);
      }
      if (entry.e_number) {
        byENumber.set(entry.e_number.toLowerCase(), entry);
      }
      byAlias.set(normalizeToken(entry.canonical_id.replace(/_/g, ' ')), entry);
      byAlias.set(normalizeToken(entry.name.en), entry);
      byAlias.set(normalizeToken(entry.name.ar), entry);
      for (const alias of entry.aliases) {
        byAlias.set(normalizeToken(alias), entry);
      }
    }
  }

  if (efsaIndex?.by_cas) {
    for (const [cas, record] of Object.entries(efsaIndex.by_cas)) {
      efsaByCas.set(cas.trim(), record);
    }
  }

  const matchToken = (rawToken: string): RulepackEntry | undefined => {
    const trimmed = rawToken.trim();
    if (!trimmed) return undefined;

    // 1. Direct CAS RN or canonical ID match
    if (byCas.has(trimmed)) return byCas.get(trimmed);
    const lower = trimmed.toLowerCase();
    if (byCanonicalId.has(lower)) return byCanonicalId.get(lower);

    // 2. Normalized exact alias or E-number match
    const norm = normalizeToken(trimmed);
    if (byENumber.has(norm)) return byENumber.get(norm);
    if (byAlias.has(norm)) return byAlias.get(norm);

    // 3. Extract embedded E-number (e.g. "colorant (e171)")
    const eMatch = norm.match(/\b(e\d{3,4}[a-z]?)\b/i);
    if (eMatch?.[1]) {
      const eFound = byENumber.get(eMatch[1].toLowerCase());
      if (eFound) return eFound;
    }

    // 4. Substring phrase match for longer multi-word aliases (>= 4 chars)
    for (const [alias, entry] of byAlias.entries()) {
      if (alias.length >= 4 && norm.includes(alias)) {
        return entry;
      }
    }

    return undefined;
  };

  return {
    byCanonicalId,
    byCas,
    byENumber,
    byAlias,
    efsaByCas,
    trustedCertifications,
    inertPackagingMaterials,
    matchToken,
  };
}

/**
 * Node.js convenience loader for the repository's `data/rulepacks/` directory.
 */
export function loadRulepacksFromDir(rulepacksDir: string): RulepackIndex {
  const packFiles = [
    'food-hazards.json',
    'cosmetics-sccs-reach.json',
    'packaging-textiles.json',
  ];
  const packs: RulepackFile[] = packFiles.map((file) =>
    JSON.parse(readFileSync(join(rulepacksDir, file), 'utf-8')) as RulepackFile
  );

  let efsaIndex: EfsaIndexFile | undefined;
  try {
    efsaIndex = JSON.parse(
      readFileSync(join(rulepacksDir, 'efsa-oft3-index.json'), 'utf-8')
    ) as EfsaIndexFile;
  } catch {
    efsaIndex = undefined;
  }

  return createRulepackIndex(packs, efsaIndex);
}
