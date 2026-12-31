import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EfsaIndexFile, RulepackFile } from './types.js';
import { createRulepackIndex, type RulepackIndex } from './rulepack-loader.js';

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
