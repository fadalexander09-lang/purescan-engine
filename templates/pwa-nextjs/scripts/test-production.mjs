import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const port = process.env.TEST_PORT ?? '41731';
const base = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, ['.next/standalone/templates/pwa-nextjs/server.js'], {
  env: { ...process.env, PORT: port, HOSTNAME: '127.0.0.1' },
  stdio: 'inherit',
});

async function scan(input, expected) {
  const response = await fetch(base + '/api/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof input === 'string' ? input : JSON.stringify(input),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, expected);
  const result = await response.json();
  if (expected >= 400) assert.deepEqual(Object.keys(result), ['error']);
  return result;
}

try {
  let page;
  for (let i = 0; i < 100 && server.exitCode === null; i++) {
    page = await fetch(base, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (page) break;
    await delay(100);
  }
  assert.equal(page?.status, 200);
  const html = await page.text();
  assert.match(html, /<html lang="en" dir="ltr"/);
  const css = html.match(/href="(\/_next\/static\/css\/[^"]+)"/)?.[1];
  assert.ok(css);
  assert.match(await (await fetch(base + css)).text(), /--paper:/);
  assert.equal((await fetch(base + '/manifest.webmanifest')).status, 200);

  const trace = JSON.parse(readFileSync('.next/server/app/api/scan/route.js.nft.json', 'utf8'));
  for (const file of ['food-hazards', 'cosmetics-sccs-reach', 'efsa-oft3-index', 'packaging-textiles']) {
    const path = 'data/rulepacks/' + file + '.json';
    assert.ok(trace.files.some(name => name.endsWith('/' + path)), path);
    assert.deepEqual(readFileSync('.next/standalone/' + path), readFileSync('../../' + path));
  }
  const demo = (sample, strictnessTier = 'moderate') => scan({ mode: 'demo', sample, strictnessTier }, 200);
  const wafer = await demo('wafer');
  assert.equal(wafer.toxicity.score, 35);
  assert.equal(wafer.toxicity.cap_applied, 35);
  assert.equal(wafer.verification.primary_source_of_truth, 'live_label_ocr');
  assert.ok(wafer.verification.conflicts.some(c => c.code === 'REFORMULATION_DETECTED'));
  assert.ok(wafer.verification.confidence_score < 80);
  const snack = await demo('spread');
  assert.equal(snack.toxicity.nova_group, 4);
  assert.ok(snack.toxicity.deductions.length > 0);
  assert.ok((await demo('spread', 'standard')).toxicity.score > snack.toxicity.score);
  assert.ok((await demo('spread', 'strict')).toxicity.score < snack.toxicity.score);
  const oil = await demo('oil');
  assert.equal(oil.toxicity.verdict, 'clean');
  assert.equal(oil.nutrition.per_100g.calories_kcal, 884);
  assert.ok(oil.product.ingredients_normalized.some(i => i.risk_level === 'unknown'));
  await scan({ mode: 'demo', sample: '__proto__' }, 422);
  await scan({ mode: 'demo', sample: 'oil', ingredients: ['E171'] }, 422);

  const text = { mode: 'text-search', ingredientsText: 'E951 (E171), Water' };
  const result = await scan(text, 200);
  assert.ok(result.toxicity.score <= 35);
  assert.ok(result.product.ingredients_normalized.some(i => i.risk_level === 'unknown'));
  const arabic = await scan({ mode: 'text-search', ingredients: ['إي ١٧١'],
    productName: { en: 'Fixture', ar: 'عينة' } }, 200);
  assert.equal(arabic.toxicity.score, 35);
  for (const invalid of ['{', null, [], { mode: 'meal-vision' }]) await scan(invalid, 400);
  for (const invalid of [
    { ...text, category: 'invalid' }, { ...text, strictnessTier: null },
    { ...text, productName: 123 }, { ...text, barcode: '3017620422003' },
    { mode: 'barcode', barcode: '3017620422004' }, { mode: 'barcode', barcode: '../path' },
    { mode: 'barcode', barcode: '3017620422003', category: 'textiles' },
    { mode: 'text-search', ingredients: [null] },
  ]) await scan(invalid, 422);
  await scan({ ...text, ingredientsText: 'ب'.repeat(33000) }, 413);
  console.log('Standalone assets, rulepacks and scan responses passed (200, 400, 413, 422).');
} finally {
  server.kill();
}
