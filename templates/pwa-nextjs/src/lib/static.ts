import { createRulepackIndex, type RulepackFile, type EfsaIndexFile } from '@purescan/core';
import { evaluateText } from '@purescan/inputs';
import food from '../../../../data/rulepacks/food-hazards.json';
import cosmetics from '../../../../data/rulepacks/cosmetics-sccs-reach.json';
import packaging from '../../../../data/rulepacks/packaging-textiles.json';
import efsa from '../../../../data/rulepacks/efsa-oft3-index.json';
import { auditSample } from './samples';
import { parseScan, InvalidScan } from './request';

const index = createRulepackIndex([food, cosmetics, packaging] as RulepackFile[], efsa as EfsaIndexFile);

export async function localScan(body: string) {
  try {
    // Use the same bounded parser as the API without sending a network request.
    const payload = await parseScan(
      new Request(location.href, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      }),
    );
    if (payload.mode === 'demo') return auditSample(payload, index);
    if (payload.mode === 'text-search') return evaluateText(payload, index);
    throw 422;
  } catch (error) {
    if (error instanceof InvalidScan) throw error.status;
    throw error;
  }
}
