# PureScan PWA Starter (`templates/pwa-nextjs`)

English-first Next.js 15 App Router PWA template with one-tap Arabic (RTL) switching, built on `@purescan/core`, `@purescan/connectors`, `@purescan/verifier`, `@purescan/inputs`, and `@purescan/i18n`.

## Performance Patterns Applied
- **Hoisted Rulepack I/O:** `app/api/scan/route.ts` loads `data/rulepacks/` once at module level.
- **Lazy Camera Bundle:** `CameraScannerLazy.tsx` is dynamically imported (`ssr: false`) only when the user taps Camera.
- **Logical RTL Layout:** Uses `dir={getDirection(locale)}` and logical spacing so English (LTR) and Arabic (RTL) mirror cleanly.

## Run Locally
```bash
# From repo root first:
npm install && npm run build

# Then inside templates/pwa-nextjs:
cd templates/pwa-nextjs
npm install
npm run dev
```
