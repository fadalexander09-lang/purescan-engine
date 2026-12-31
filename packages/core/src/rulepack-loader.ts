import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ProductCategory, EfsaIndexFile, EfsaSubstanceRecord, RulepackEntry, RulepackFile } from './types.js';

import { normalizeToken } from './normalize.js';
export { normalizeToken, cleanIngredients } from './normalize.js';

export interface RulepackIndex {
  byCanonicalId: Map<string, RulepackEntry>;
  byCas: Map<string, RulepackEntry>;
  byENumber: Map<string, RulepackEntry>;
  byAlias: Map<string, RulepackEntry>;
  efsaByCas: Map<string, EfsaSubstanceRecord>;
  trustedCertifications: Set<string>;
  inertPackagingMaterials: Set<string>;
  diagnostics: string[];
  matchAll(token: string, category?: ProductCategory): RulepackEntry[];
  matchToken(token: string, category?: ProductCategory): RulepackEntry | undefined;
}

export function createRulepackIndex(
  packs: RulepackFile[],
  efsaIndex?: EfsaIndexFile,
  diagnostics: string[] = []
): RulepackIndex {
  const byCanonicalId = new Map<string, RulepackEntry>();
  const byCas = new Map<string, RulepackEntry>();
  const byENumber = new Map<string, RulepackEntry>();
  const byAlias = new Map<string, RulepackEntry>();
  const efsaByCas = new Map<string, EfsaSubstanceRecord>();
  const trustedCertifications = new Set<string>();
  const inertPackagingMaterials = new Set<string>();

  const patterns: { pattern: RegExp; entry: RulepackEntry }[] = [];
  for (const pack of packs) {
    for (const cert of pack.trusted_certifications ?? []) {
      trustedCertifications.add(normalizeToken(cert));
    }
    for (const mat of pack.inert_packaging_materials ?? []) {
      inertPackagingMaterials.add(normalizeToken(mat));
    }
    for (const entry of pack.entries) {
      const keys = [entry.canonical_id, entry.cas_rn, entry.e_number, entry.name.en,
        entry.name.ar, ...entry.aliases].filter((key): key is string => !!key);
      const aliases = [...new Set(keys.map(normalizeToken))].filter(Boolean)
        .map(key => key.replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&'));
      // Unicode boundaries prevent partial IDs and matches inside longer words.
      const pattern = new RegExp('(?<![\\p{L}\\p{N}])(?:' + aliases.join('|') + ')(?![\\p{L}\\p{N}])', 'u');
      patterns.push({ entry, pattern });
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

  function matchAll(token: string, category?: ProductCategory): RulepackEntry[] {
    const norm = normalizeToken(token);
    const hits = new Map<string, RulepackEntry>();
    for (const { entry, pattern } of patterns) {
      if ((!category || entry.category === category) && pattern.test(norm)) {
        hits.set(entry.canonical_id, entry);
      }
    }
    return [...hits.values()];
  }

  return {
    byCanonicalId,
    byCas,
    byENumber,
    byAlias,
    efsaByCas,
    trustedCertifications,
    inertPackagingMaterials,
    matchAll,
    diagnostics,
    matchToken: (token, category) => matchAll(token, category)[0],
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

  const diagnostics: string[] = [];
  let efsaIndex: EfsaIndexFile | undefined;
  try {
    efsaIndex = JSON.parse(
      readFileSync(join(rulepacksDir, 'efsa-oft3-index.json'), 'utf-8')
    ) as EfsaIndexFile;
    if (!efsaIndex.by_cas || typeof efsaIndex.by_cas !== 'object' || Array.isArray(efsaIndex.by_cas)) {
      throw new Error('Missing or invalid by_cas index');
    }
    if ('is_sample_subset' in efsaIndex && efsaIndex.is_sample_subset) {
      diagnostics.push('EFSA index contains a sample subset only.');
    }
  } catch (error) {
    diagnostics.push('EFSA index unavailable: ' + String(error));
    efsaIndex = undefined;
  }

  return createRulepackIndex(packs, efsaIndex, diagnostics);
}
