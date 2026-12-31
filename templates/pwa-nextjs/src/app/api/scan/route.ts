import { auditSample } from '../../../lib/samples';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { NextResponse } from 'next/server';
import { loadRulepacksFromDir } from '@purescan/core';
import { PureScanConnectorHub } from '@purescan/connectors';
import { PureScanInputRouter } from '@purescan/inputs';
import { InvalidScan, parseScan } from '../../../lib/request';

export const runtime = 'nodejs';

// Resolve once for Next's template cwd, standalone server or repository-root runner.
const directory = ['../../data/rulepacks', 'data/rulepacks']
  .map(path => resolve(process.cwd(), path))
  .find(path => existsSync(resolve(path, 'food-hazards.json')));
if (!directory) throw new Error('Missing PureScan rulepack directory.');
const rulepackIndex = loadRulepacksFromDir(directory);
const project = 'https://github.com/fadalexander09-lang/purescan-engine';
const contact = process.env.PURESCAN_CONTACT_EMAIL?.trim() || project;
const userAgent = process.env.PURESCAN_USER_AGENT?.trim() || 'PureScanEngine/1.0.0 (' + contact + ')';

const hub = new PureScanConnectorHub({
  openFacts: {
    appName: 'PureScanEngine',
    contactEmail: contact,
    fetchImpl: (url, init) => {
      const headers = new Headers(init?.headers);
      headers.set('User-Agent', userAgent);
      return fetch(url, { ...init, headers, cache: 'no-store' });
    },
  },
});
const router = new PureScanInputRouter({ enabledInputs: ['barcode', 'text-search'], hub, rulepackIndex });

// Per-process backstop for outbound traffic. Apply per-client quotas at the trusted ingress.
let resetAt = 0;
let requests = 0;

export async function POST(request: Request) {
  try {
    const payload = await parseScan(request);
    if (payload.mode === 'barcode') {
      const now = Date.now();
      if (now >= resetAt) {
        resetAt = now + 60000;
        requests = 0;
      }
      if (++requests > 60) {
        return NextResponse.json({ error: 'Try again later.' }, {
          status: 429, headers: { 'Retry-After': String(Math.ceil((resetAt - now) / 1000)) },
        });
      }
    }
    const result = payload.mode === 'demo' ? auditSample(payload, rulepackIndex) : await router.handle(payload);
    if (!result) return NextResponse.json({ error: 'Product unavailable.' }, { status: 404 });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof InvalidScan) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Unable to complete the scan.' }, { status: 500 });
  }
}
