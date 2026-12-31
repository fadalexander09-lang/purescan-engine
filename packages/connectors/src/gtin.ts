/**
 * Validates EAN-8, UPC-A (12), EAN-13, or GTIN-14 barcode check digits.
 */
export function normalizeGtin(barcode: string): string {
  if (typeof barcode !== 'string' || barcode.length > 64 || !/^[0-9 ]+$/.test(barcode)) {
    throw new Error('Invalid GTIN format');
  }
  const digits = barcode.replace(/\s+/g, '');
  if (!/^\d{8}$|^\d{12,14}$/.test(digits)) throw new Error('Invalid GTIN length');

  const body = digits.slice(0, -1);
  const expectedCheck = Number(digits.slice(-1));
  let sum = 0;

  for (let i = 0; i < body.length; i++) {
    const val = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? val * 3 : val;
  }
  const computedCheck = (10 - (sum % 10)) % 10;
  if (computedCheck !== expectedCheck) throw new Error('Invalid GTIN checksum');
  return digits;
}

export function validateGtinChecksum(barcode: string): boolean {
  try { normalizeGtin(barcode); return true; } catch { return false; }
}
