// Keep lookup normalization browser-safe. Preserve original text for display.
export function normalizeToken(raw: string): string {
  return raw.normalize('NFKC').toLowerCase()
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[‐‑‒–—]/g, '-')
    .replace(/[()[\]{},;:،؛•·_/|]+/g, ' ')
    .replace(/(?<![\p{L}\p{N}])(?:ins|اي|e)\s*-?\s*(\d{3,4}[a-z]?)(?![\p{L}\p{N}])/gu, 'e$1')
    .replace(/\s+/g, ' ').trim();
}

export function cleanIngredients(values: string[]): string[] {
  return values.map(value => value.trim())
    .filter(value => /[\p{L}\p{N}]/u.test(normalizeToken(value)));
}
