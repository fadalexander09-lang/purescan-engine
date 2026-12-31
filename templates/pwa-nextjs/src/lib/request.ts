import type { DemoRequest } from './samples';
import { validateGtinChecksum } from '@purescan/connectors';
import type { ScanInputPayload } from '@purescan/inputs';

const maxBytes = 64 * 1024;

export class InvalidScan extends Error {
  constructor(readonly status: 400 | 413 | 422, message: string) {
    super(message);
  }
}

async function readBody(request: Request): Promise<unknown> {
  const tooLarge = new InvalidScan(413, 'Request exceeds 64 KiB.');
  if (Number(request.headers.get('content-length')) > maxBytes) throw tooLarge;
  const reader = request.body?.getReader();
  if (!reader) throw new InvalidScan(400, 'Missing request body.');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        throw tooLarge;
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    if (error instanceof InvalidScan) throw error;
    throw new InvalidScan(400, 'Invalid JSON body.');
  } finally {
    reader.releaseLock();
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function fields(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some(k => !allowed.includes(k))) {
    throw new InvalidScan(422, 'Unexpected field for this scan mode.');
  }
}

function requiredText(value: unknown, limit: number): string {
  if (typeof value !== 'string' || value.length > limit || !value.trim() || value.includes('\0')) {
    throw new InvalidScan(422, 'Invalid or missing text field.');
  }
  return value.trim();
}

export async function parseScan(request: Request): Promise<ScanInputPayload | DemoRequest> {
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    throw new InvalidScan(400, 'Expected application/json.');
  }
  const body = await readBody(request);
  if (!object(body)) throw new InvalidScan(400, 'Expected a JSON object.');
  const { mode, strictnessTier = 'moderate', category = 'food' } = body;
  if (strictnessTier !== 'standard' && strictnessTier !== 'moderate' && strictnessTier !== 'strict') {
    throw new InvalidScan(422, 'Invalid strictness tier.');
  }
  const common = ['mode', 'category', 'strictnessTier'];
  const scanId = crypto.randomUUID();
  if (mode === 'demo') {
    fields(body, ['mode', 'sample', 'strictnessTier']);
    const { sample } = body;
    if (sample !== 'wafer' && sample !== 'spread' && sample !== 'oil') throw new InvalidScan(422, 'Invalid sample.');
    return { mode, sample, scanId, strictnessTier };
  }
  if (mode === 'barcode') {
    fields(body, [...common, 'barcode']);
    if (category !== 'food' && category !== 'cosmetics') throw new InvalidScan(422, 'Invalid barcode category.');
    if (typeof body.barcode !== 'string' || !validateGtinChecksum(body.barcode)) {
      throw new InvalidScan(422, 'Invalid GTIN length or checksum.');
    }
    return { mode, scanId, strictnessTier, category, barcode: body.barcode };
  }
  if (mode !== 'text-search') throw new InvalidScan(400, 'Unsupported scan mode.');
  if (category !== 'food' && category !== 'cosmetics' && category !== 'packaging' && category !== 'textiles') {
    throw new InvalidScan(422, 'Invalid product category.');
  }

  // Accept structured fields or the original text-search fields without ambiguous overrides.
  fields(body, [...common, 'ingredients', 'ingredientsText', 'productName', 'productNameEn', 'productNameAr']);
  let ingredientsText: string;
  if ('ingredients' in body) {
    if ('ingredientsText' in body || !Array.isArray(body.ingredients) ||
        !body.ingredients.length || body.ingredients.length > 256) {
      throw new InvalidScan(422, 'Invalid ingredient list.');
    }
    ingredientsText = body.ingredients.map(i => requiredText(i, 256)).join(', ');
  } else {
    ingredientsText = requiredText(body.ingredientsText, 16000);
  }
  if (!/[\p{L}\p{N}]/u.test(ingredientsText) || ingredientsText.split(/[,;،؛]/).length > 256) {
    throw new InvalidScan(422, 'Invalid ingredient list.');
  }
  let productName;
  if ('productName' in body) {
    if (!object(body.productName) || 'productNameEn' in body || 'productNameAr' in body) {
      throw new InvalidScan(422, 'Invalid product name.');
    }
    fields(body.productName, ['en', 'ar']);
    productName = { en: requiredText(body.productName.en, 160), ar: requiredText(body.productName.ar, 160) };
  } else {
    productName = {
      en: 'productNameEn' in body ? requiredText(body.productNameEn, 160) : 'Scanned Ingredients',
      ar: 'productNameAr' in body ? requiredText(body.productNameAr, 160) : 'مكونات ممسوحة',
    };
  }
  return { mode, scanId, strictnessTier, category, ingredientsText, productName };
}
