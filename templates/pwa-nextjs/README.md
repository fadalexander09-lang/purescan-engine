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

## Production

Run `npm run typecheck`, `npm run build` and `npm run test:production` from this directory.
The smoke test starts a temporary loopback server and checks sample audits, traced rulepacks and local text scans.
Deploy the entire `.next/standalone` directory, including the traced rulepacks.
Start it with `node templates/pwa-nextjs/server.js` from the deployment root.
For a local production run, use `npm start` in this template.

Set `PURESCAN_USER_AGENT` to your app identifier and contact information on the server.
The default identifies PureScan Engine and links to the project. Keep API keys server-side.
The scan endpoint accepts JSON up to 64 KiB for `barcode` and `text-search`.
Configure per-client quotas at the ingress. The server also limits barcode lookups to
60 per minute per process. Camera capture loads on demand.

## Deploy on Vercel

Import the full repository and choose `templates/pwa-nextjs` as the Root Directory.
Keep Vercel’s default access to files outside that directory enabled. The checked-in
`vercel.json` builds the five local packages before installing the PWA. Next traces
the four JSON rulepacks into the scan function. No API keys are needed for samples.

The workbench posts `{ "mode": "demo", "sample": "wafer", "strictnessTier": "moderate" }`
to the scan endpoint. The wafer uses the CLI database and OCR example. The spread uses
the sample result’s nutrition and NOVA group. The oil uses generic olive oil nutrition
from USDA SR Legacy 04053. These examples exercise the verifier with local inputs.
Scores cover matched rules only. Camera scanning requires HTTPS or localhost, camera
permission and a browser with BarcodeDetector support.

## GitHub Pages

After the root build and template install, run `npm run build:pages` from this
directory. It sets `NEXT_PUBLIC_STATIC_DEMO=true`, exports to `out/` and restores
the API routes and standalone build. Run the builds sequentially.

To test the repository subpath locally, serve a temporary parent directory.

```sh
site=$(mktemp -d)
ln -s "$PWD/out" "$site/purescan-engine"
python3 -m http.server 8080 --bind 127.0.0.1 --directory "$site"
```

Open <http://127.0.0.1:8080/purescan-engine/>. The three samples and manual
ingredient audits run locally with bundled reference data. Use the default
Node build for live barcode lookup.
