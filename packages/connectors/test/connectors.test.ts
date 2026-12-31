import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadRulepacksFromDir } from '@purescan/core';
import {
  EpaCompToxConnector,
  fetchJsonWithRetry,
  OpenFactsConnector,
  PubChemConnector,
  PureScanConnectorHub,
  TtlCache,
  UsdaFdcConnector,
  type FetchLike,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULEPACKS_DIR = resolve(__dirname, '../../../../data/rulepacks');
const index = loadRulepacksFromDir(RULEPACKS_DIR);

function mockResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

test('1. TtlCache respects expiry and LRU maxEntries eviction', () => {
  const cache = new TtlCache<string>(1000, 2);
  cache.set('a', '1', 1000, 100);
  cache.set('b', '2', 1000, 100);
  assert.equal(cache.get('a', 200), '1'); // 'a' becomes most recently used
  cache.set('c', '3', 1000, 200); // evicts 'b'
  assert.equal(cache.get('b', 200), undefined);
  assert.equal(cache.get('a', 200), '1');
  assert.equal(cache.get('a', 1200), undefined); // expired
});

test('2. fetchJsonWithRetry retries transient 429/503 responses and succeeds', async () => {
  let calls = 0;
  const fakeFetch: FetchLike = async () => {
    calls += 1;
    if (calls < 2) return mockResponse({ error: 'rate limited' }, 429);
    return mockResponse({ ok: true }, 200, { 'x-ratelimit-remaining': '995' });
  };
  const res = await fetchJsonWithRetry<{ ok: boolean }>('https://example.test/api', {
    fetchImpl: fakeFetch,
    retryDelayMs: 5,
    maxRetries: 2,
  });
  assert.equal(res.ok, true);
  assert.equal(calls, 2);
  assert.equal(res.rateLimitRemaining, 995);
});

test('3. OpenFactsConnector enforces custom User-Agent, converts EU salt, and parses Arabic + English', async () => {
  let capturedUa = '';
  const fakeFetch: FetchLike = async (_url, init) => {
    const h = init?.headers as Record<string, string>;
    capturedUa = h?.['User-Agent'] ?? '';
    return mockResponse({
      status: 1,
      product: {
        code: '3017620422003',
        product_name: 'Hazelnut Spread',
        product_name_ar: 'كريمة البندق',
        brands: 'Demo',
        ingredients_text: 'Sugar, Palm Oil, Emulsifier (Soy Lecithin), Aspartame',
        ingredients_text_ar: 'سكر، زيت نخيل، أسبارتام',
        additives_tags: ['en:e951'],
        packaging_tags: ['en:glass-jar'],
        nova_group: 4,
        nutriscore_grade: 'e',
        serving_quantity: 15,
        rev: 12,
        last_modified_t: 1767000000,
        nutriments: {
          'energy-kcal_100g': 539,
          proteins_100g: 6.3,
          carbohydrates_100g: 57.5,
          fat_100g: 30.9,
          salt_100g: 0.1,
        },
      },
    });
  };

  const off = new OpenFactsConnector({
    appName: 'PureScanTest',
    contactEmail: 'test@purescan.dev',
    fetchImpl: fakeFetch,
  });

  const prod = await off.getProductByBarcode('3017620422003', 'food');
  assert.ok(prod);
  assert.equal(capturedUa, 'PureScanTest/1.0.0 (test@purescan.dev)');
  assert.equal(prod.name.ar, 'كريمة البندق');
  assert.equal(prod.nutritionPer100g?.sodium_mg, 40); // 0.1g salt -> 40mg sodium
  assert.equal(prod.novaGroup, 4);
});

test('4. UsdaFdcConnector maps official nutrient IDs and tracks rate-limit headers', async () => {
  const fakeFetch: FetchLike = async () =>
    mockResponse(
      {
        foods: [
          {
            fdcId: 171688,
            description: 'Apples, raw, with skin',
            servingSize: 182,
            servingSizeUnit: 'g',
            foodNutrients: [
              { nutrientId: 1008, value: 52 },
              { nutrientId: 1003, value: 0.26 },
              { nutrientId: 1004, value: 0.17 },
              { nutrientId: 1005, value: 13.81 },
              { nutrientId: 1079, value: 2.4 },
              { nutrientId: 1093, value: 1 },
            ],
          },
        ],
      },
      200,
      { 'x-ratelimit-remaining': '999' }
    );

  const usda = new UsdaFdcConnector({ apiKey: 'TEST_KEY', fetchImpl: fakeFetch });
  const results = await usda.searchFoods('apple', 1);
  assert.equal(results.length, 1);
  assert.equal(results[0]?.nutritionPer100g.calories_kcal, 52);
  assert.equal(results[0]?.nutritionPer100g.fiber_g, 2.4);
  assert.equal(results[0]?.usingDemoKey, false);
  assert.equal(results[0]?.rateLimitRemaining, 999);
});

test('5. PubChemConnector resolves CID + CAS RN and caches repeat queries', async () => {
  let httpCalls = 0;
  const fakeFetch: FetchLike = async (url) => {
    httpCalls += 1;
    const u = String(url);
    if (u.includes('/cids/JSON')) return mockResponse({ IdentifierList: { CID: [134601] } });
    if (u.includes('/synonyms/JSON')) {
      return mockResponse({
        InformationList: { Information: [{ CID: 134601, Synonym: ['Aspartame', '22839-47-0', 'E951'] }] },
      });
    }
    return mockResponse({
      PropertyTable: { Properties: [{ CID: 134601, MolecularFormula: 'C14H18N2O5', IUPACName: 'Aspartame' }] },
    });
  };

  const pubchem = new PubChemConnector({ fetchImpl: fakeFetch });
  const first = await pubchem.resolveChemicalName('aspartame');
  const callsAfterFirst = httpCalls;
  const second = await pubchem.resolveChemicalName('ASPARTAME');

  assert.equal(first?.cid, 134601);
  assert.equal(first?.casRn, '22839-47-0');
  assert.equal(second?.casRn, '22839-47-0');
  assert.equal(httpCalls, callsAfterFirst, 'Second lookup must be served from cache');
});

test('6. EpaCompToxConnector degrades gracefully without key and sends x-api-key when configured', async () => {
  const unconfigured = new EpaCompToxConnector({ apiKey: '' });
  assert.equal(unconfigured.isConfigured, false);
  assert.equal(await unconfigured.lookupByCasOrName('80-05-7'), null);

  let sentKey = '';
  const fakeFetch: FetchLike = async (url, init) => {
    sentKey = (init?.headers as Record<string, string>)?.['x-api-key'] ?? '';
    if (String(url).includes('/chemical/search/')) {
      return mockResponse([{ dtxsid: 'DTXSID7020182', casrn: '80-05-7', preferredName: 'Bisphenol A' }]);
    }
    return mockResponse([{ hazardId: 1 }, { hazardId: 2 }]);
  };

  const ctx = new EpaCompToxConnector({ apiKey: 'EPA_SECRET', fetchImpl: fakeFetch });
  const summary = await ctx.lookupByCasOrName('80-05-7');
  assert.equal(sentKey, 'EPA_SECRET');
  assert.equal(summary?.dtxsid, 'DTXSID7020182');
  assert.equal(summary?.hazardRecordsCount, 2);
});

test('7. PureScanConnectorHub orchestrates OFF -> USDA fallback -> PubChem CAS -> @purescan/core', async () => {
  const fakeFetch: FetchLike = async (url) => {
    const u = String(url);
    if (u.includes('openfoodfacts.org')) {
      return mockResponse({
        status: 1,
        product: {
          code: '999000111',
          product_name: 'Sparkling Diet Cola',
          product_name_ar: 'كولا دايت فوارة',
          ingredients_text: 'Carbonated Water, NutraSweetMysteryChemical',
          nova_group: 4,
          nutriments: {}, // Missing calories -> triggers USDA enrichment!
        },
      });
    }
    if (u.includes('api.nal.usda.gov')) {
      return mockResponse({
        foods: [
          {
            fdcId: 555001,
            description: 'Sparkling Diet Cola',
            servingSize: 330,
            servingSizeUnit: 'ml',
            foodNutrients: [
              { nutrientId: 1008, value: 1 },
              { nutrientId: 1003, value: 0 },
              { nutrientId: 1004, value: 0 },
              { nutrientId: 1005, value: 0 },
              { nutrientId: 1093, value: 12 },
            ],
          },
        ],
      });
    }
    if (u.includes('pubchem.ncbi.nlm.nih.gov') && u.includes('/cids/JSON')) {
      return mockResponse({ IdentifierList: { CID: [134601] } });
    }
    if (u.includes('pubchem.ncbi.nlm.nih.gov') && u.includes('/synonyms/JSON')) {
      return mockResponse({
        InformationList: { Information: [{ CID: 134601, Synonym: ['22839-47-0'] }] }, // Aspartame CAS!
      });
    }
    return mockResponse({ PropertyTable: { Properties: [{ CID: 134601 }] } });
  };

  const hub = new PureScanConnectorHub({
    openFacts: { appName: 'PureScanHub', contactEmail: 'dev@purescan.dev', fetchImpl: fakeFetch },
    usda: { apiKey: 'TEST', fetchImpl: fakeFetch },
    pubChem: { fetchImpl: fakeFetch },
  });

  const scan = await hub.scanBarcode(
    {
      barcode: '999000111',
      category: 'food',
      strictnessTier: 'moderate',
      resolveUnknownChemicalsViaPubChem: true,
      enrichMissingNutritionViaUsda: true,
    },
    index
  );

  assert.ok(scan);
  assert.equal(scan.nutrition?.per_100g.calories_kcal, 1); // Enriched from USDA!
  assert.ok(
    scan.toxicity.deductions.some((d) => d.id === 'E951'),
    'PubChem CAS resolution should trigger E951 Aspartame rulepack match'
  );
  assert.ok(scan.verification.provenance.some((p) => p.source === 'usda_fdc'));
  assert.ok(scan.verification.provenance.some((p) => p.source === 'pubchem_pug_rest'));
});
