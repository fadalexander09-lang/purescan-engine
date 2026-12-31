---
name: purescan-engine
description: Build modular Web (PWA) and Mobile (Android/iOS) apps that combine 0-100 toxicity and ingredient safety auditing with full calorie and nutrition facts tables, backed by 2026 official APIs (Open Food Facts v2, Open Beauty Facts v2, USDA FoodData Central, US EPA CompTox CTX, PubChem, EFSA OpenFoodTox 3.0) and an Internal Verification Layer. Use when scaffolding, extending, or auditing a product scanner, barcode reader, label OCR verifier, meal calorie tracker, or bilingual English/Arabic (RTL) ingredient safety app.
license: MIT
metadata:
  author: fadalexander09-lang
  version: "1.0.0"
---

# purescan-engine

Build transparent, source-verified ingredient safety and nutrition apps for Web (PWA) and Mobile (Android/iOS) with first-class English and Arabic (RTL) support.

## When to Use

- Building a barcode, label-photo, or meal-photo scanner app combining toxicity scoring (0-100) and calorie/nutrition tracking.
- Integrating Open Food Facts v2, Open Beauty Facts v2, USDA FoodData Central, US EPA CompTox CTX, PubChem, or EFSA OpenFoodTox 3.0.
- Adding an Internal Verification Layer to compare database records against live OCR/Vision label reads and detect reformulations or data conflicts.
- Scaffolding bilingual English/Arabic (RTL) nutrition tables, ingredient glossaries, and modular input adapters.

## Core Architecture Rules

1. **Keep the Core Platform-Agnostic:** Put all scoring, nutrition math, normalization, and verification logic in pure TypeScript (`packages/core`, `packages/connectors`, `packages/verifier`, `packages/i18n`). Never lock business logic inside Next.js or Expo UI components.
2. **Never Trust a Single Database Blindly:** Always route database results through the Internal Verification Layer when live label text, OCR/Vision output, or multi-source data is available. Emit a `confidence_score` (0-100) and explicit `conflicts[]` array.
3. **Transparent, Deterministic Scoring:** Start toxicity scoring at `100` and attach an itemized deduction record (ingredient/material, canonical ID, points deducted, active tier, and regulatory source) for every penalty.
4. **Respect Modular Developer Choices:** Read `purescan.config.ts` to activate only requested input adapters (`barcode`, `label-vision`, `meal-vision`, `text-search`), categories (`food`, `cosmetics`, `packaging`, `textiles`), and strictness tiers (`standard`, `moderate`, `strict`).
5. **Enforce Bilingual Parity (EN + AR/RTL):** Every user-facing string, deduction reason, and nutrition label must support `en` (LTR) and `ar` (RTL) using logical layout properties.

## Step-by-Step Build Workflow

### Step 1: Load Configuration and Lock the Data Contract

Read `purescan.config.ts` (or copy from `purescan.config.example.ts`). Validate all engine outputs strictly against `assets/result-schema.json` (JSON Schema Draft 2020-12). Never return ad-hoc JSON shapes to UI layers.

### Step 2: Wire Official 2026 Data Connectors and Local Rulepacks

Consult `references/api-contracts.md` before writing any HTTP client or ETL script:

- **Live REST Connectors:** Open Food Facts API v2, Open Beauty Facts API v2 (custom `User-Agent` required), USDA FoodData Central API (free `data.gov` key, 1,000 req/hr), US EPA CompTox CTX APIs v1.2 (free EPA key), and PubChem PUG REST API (no key, max 5 req/s).
- **Local Regulatory Rulepacks:** EFSA OpenFoodTox 3.0 (distributed via Zenodo as `.xlsx`/IUCLID 6, NOT a live REST API; ingest via `scripts/sync_efsa_oft3.py` into an indexed local JSON/SQLite rulepack), alongside versioned rulepacks for EU SCCS, ECHA REACH SVHC, IARC, NOVA 1-4, and OEKO-TEX / GOTS.

### Step 3: Implement the Internal Verification Layer

Follow `references/verification-layer.md` to execute four checks before final scoring:

1. **Normalize entities** to canonical IDs (`CAS RN`, `INCI`, `E-number`, `DTXSID`, `PubChem CID`) across English and Arabic text.
2. **Diff database vs. live label (OCR/Vision)** to detect product reformulations, missing additives, or serving-size mismatches.
3. **Run macro-to-calorie arithmetic validation** (`4 * protein_g + 4 * carbs_g + 9 * fat_g` vs. reported `kcal`, accounting for fiber/alcohol tolerances).
4. **Compute `confidence_score` (0-100)** and apply the Source-of-Truth policy (prefer clear live label text on conflict, set `conflict_detected: true`, and preserve full source provenance).

### Step 4: Execute Dual Scoring (Toxicity 0-100 + Nutrition Table)

Follow `references/scoring-rubric.md`:

- **Toxicity & Safety Engine:** Compute the 0-100 score for the active tier (`standard`, `moderate`, or `strict`), apply hard caps for banned or IARC Group 1 substances, classify packaging/textile risks, and run the greenwashing detector against front-of-pack claims.
- **Nutrition & Calorie Engine:** Output normalized values `per_100g` and `per_serving` (calories, protein, carbs, added sugar, total/saturated/trans fat, fiber, sodium, key micronutrients, `%DV`, and `NOVA 1-4`).

### Step 5: Build Platform UI with Bilingual RTL Support

Consult `references/arabic-rtl-guide.md` and the matching platform skill:

- For **Web / PWA (Next.js / React)**: Apply React/Next.js performance patterns (avoid request waterfalls, use logical CSS properties `ms-*`/`me-*`/`ps-*`/`pe-*`, lazy-load camera barcode/OCR bundles).
- For **Mobile (Android & iOS via Expo / React Native)**: Apply React Native performance patterns (virtualized lists, GPU-only animations, `I18nManager` RTL support, native camera barcode scanning).

## Reference Files

- `references/scoring-rubric.md` - Deterministic 0-100 toxicity math, 3 strictness tiers, category rules, and greenwashing checks.
- `references/api-contracts.md` - Verified 2026 endpoints, headers, rate limits, fallback chains, and EFSA OpenFoodTox 3.0 ETL architecture.
- `references/verification-layer.md` - Entity normalization, DB vs. OCR/Vision diffing, macro math audit, confidence scoring, and conflict resolution.
- `references/arabic-rtl-guide.md` - Arabic/RTL nutrition table design, E-number/ingredient normalization, and MENA label rules.
- `assets/result-schema.json` - Unified Scan Result JSON Schema (Draft 2020-12).

## Gotchas

- **EFSA OpenFoodTox 3.0 is not a live REST API:** Never invent an EFSA REST URL. Build and query the local indexed rulepack generated from Zenodo record `19388272`.
- **USDA returns per-100g by default:** Always scale to `serving_size_g` explicitly before rendering per-serving nutrition facts.
- **Open Food Facts requires a custom `User-Agent`:** Requests using default fetch/curl user agents risk throttling or rejection.
- **Never fabricate missing ingredients or nutrition values:** Mark unknown fields as `null`, reduce `confidence_score`, and prompt the user to capture the back label.
