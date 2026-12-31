import { resolve } from 'node:path';
import { NextResponse } from 'next/server';
import {
  loadRulepacksFromDir,
  type ProductCategory,
  type StrictnessTier,
} from '@purescan/core';
import { PureScanConnectorHub } from '@purescan/connectors';
import { PureScanInputRouter } from '@purescan/inputs';

/**
 * Vercel React Best Practices:
 * - `server-hoist-static-io`: Load & index regulatory rulepacks once at module level (0ms per request).
 * - `async-cheap-condition-before-await`: Validate request fields synchronously before network calls.
 */
const RULEPACKS_DIR = resolve(process.cwd(), '../../data/rulepacks');
const rulepackIndex = loadRulepacksFromDir(RULEPACKS_DIR);

const hub = new PureScanConnectorHub({
  openFacts: {
    appName: process.env['PURESCAN_APP_NAME'] ?? 'PureScanPWA',
    contactEmail: process.env['PURESCAN_CONTACT_EMAIL'] ?? 'dev@purescan.local',
  },
  usda: { apiKey: process.env['USDA_FDC_API_KEY'] },
  epaCompTox: { apiKey: process.env['EPA_CTX_API_KEY'] },
});

const router = new PureScanInputRouter({
  enabledInputs: ['barcode', 'label-vision', 'meal-vision', 'text-search'],
  hub,
  rulepackIndex,
});

interface ScanApiBody {
  mode: 'barcode' | 'text-search';
  barcode?: string;
  ingredientsText?: string;
  productNameEn?: string;
  productNameAr?: string;
  category?: ProductCategory;
  strictnessTier?: StrictnessTier;
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: ScanApiBody;
  try {
    body = (await request.json()) as ScanApiBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const strictnessTier: StrictnessTier = body.strictnessTier ?? 'moderate';
  const category: ProductCategory = body.category ?? 'food';
  const scanId = `pwa_${Date.now()}`;

  try {
    if (body.mode === 'barcode') {
      if (!body.barcode?.trim()) {
        return NextResponse.json({ error: 'Barcode is required.' }, { status: 400 });
      }
      const barcodeCategory = category === 'cosmetics' ? 'cosmetics' : 'food';
      const result = await router.handle({
        mode: 'barcode',
        scanId,
        barcode: body.barcode.trim(),
        category: barcodeCategory,
        strictnessTier,
      });
      if (!result) {
        return NextResponse.json(
          { error: 'Product not found in database. Capture the back label instead.' },
          { status: 404 }
        );
      }
      return NextResponse.json(result, { status: 200 });
    }

    if (body.mode === 'text-search') {
      if (!body.ingredientsText?.trim()) {
        return NextResponse.json({ error: 'Ingredients text is required.' }, { status: 400 });
      }
      const result = await router.handle({
        mode: 'text-search',
        scanId,
        category,
        strictnessTier,
        productName: {
          en: body.productNameEn?.trim() || 'Scanned Ingredients',
          ar: body.productNameAr?.trim() || 'مكونات ممسوحة',
        },
        ingredientsText: body.ingredientsText,
      });
      return NextResponse.json(result, { status: 200 });
    }

    return NextResponse.json({ error: 'Unsupported scan mode.' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Scan failed';
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
