# PureScan Engine — Official API & Data Contracts (2026 Baseline)

All connectors in `packages/connectors/` must implement these exact contracts, respect rate limits, cache responses aggressively, and degrade gracefully when any single upstream API is slow or unavailable.

## 1. Open Food Facts API v2 (Packaged Food)

- **Base URL:** `https://world.openfoodfacts.org/api/v2`
- **Primary Endpoint (Barcode):** `GET /product/{barcode}.json?fields=code,product_name,product_name_ar,brands,ingredients_text,ingredients_text_ar,ingredients,additives_tags,allergens_tags,nutriments,nova_group,nutriscore_grade,packaging_tags,rev,last_modified_t`
- **Required Header:** `User-Agent: <AppName>/<Version> (<ContactEmail>)` — mandatory per OFF policy.
- **Auth:** None for read operations; OFF credentials only for optional community write-back.
- **License:** Open Database License (ODbL) / DbCL / CC-BY-SA (images). Attribute Open Food Facts in app UI.
- **Notes:**
  - Always use `?fields=` projection to minimize payload size and latency.
  - Capture `rev` and `last_modified_t` for the Internal Verification Layer's freshness score.
  - For full-text search (not barcode), fall back to OFF search endpoints or USDA FDC.

## 2. Open Beauty Facts API v2 (Cosmetics & Personal Care)

- **Base URL:** `https://world.openbeautyfacts.org/api/v2`
- **Primary Endpoint (Barcode):** `GET /product/{barcode}.json?fields=code,product_name,product_name_ar,brands,ingredients_text,ingredients_text_ar,ingredients,categories_tags,packaging_tags,rev,last_modified_t`
- **Required Header:** Same custom `User-Agent` format as Open Food Facts.
- **Auth:** None for reads.
- **Fallback:** Because OBF barcode coverage is smaller than OFF (especially for regional/MENA cosmetics), a `404` or empty `ingredients_text` must automatically trigger `label-vision` OCR mode instead of failing.

## 3. USDA FoodData Central API (Calories & Nutrition Facts)

- **Base URL:** `https://api.nal.usda.gov/fdc/v1`
- **Endpoints:**
  - `GET /foods/search?query={query}&pageSize=5&api_key={USDA_FDC_API_KEY}`
  - `GET /food/{fdcId}?api_key={USDA_FDC_API_KEY}`
- **Auth & Rate Limits:**
  - Free registered `data.gov` API key: **1,000 requests/hour per IP** (monitor `X-RateLimit-Limit` and `X-RateLimit-Remaining` headers).
  - `DEMO_KEY` fallback (dev only): 30 requests/hour — never ship `DEMO_KEY` in production.
- **License:** CC0 1.0 Universal (Public Domain); cite USDA FoodData Central.
- **Critical Unit Normalization:**
  - USDA Foundation / SR Legacy values are **per 100g** by default.
  - Standard nutrient IDs: `1008` (Energy kcal), `1003` (Protein g), `1004` (Total lipid/fat g), `1005` (Carbohydrate g), `1079` (Fiber g), `2000` (Total Sugars g), `1235` (Added Sugars g), `1093` (Sodium mg), `1258` (Saturated Fat g), `1257` (Trans Fat g).

## 4. US EPA CompTox CTX APIs (v1.2 — 2026)

- **Documentation:** `https://api-ccte.epa.gov/docs/` (CTX APIs v1.2.0 powering CompTox Chemicals Dashboard v2.9; note v1.0 was decommissioned in Oct 2025).
- **Identifiers:** Query by `CAS RN`, chemical name, or `DTXSID` (DSSTox Substance Identifier).
- **Modules Used:** Chemical Search, Hazard API (including ToxRefDB v2.1), and Exposure API.
- **Auth:** Requires a free EPA CCTE API key passed via header (`x-api-key: ${EPA_CTX_API_KEY}`).
- **Caching:** Chemical hazard records change infrequently — cache by `DTXSID` / `CAS RN` for **30 days** locally or in Redis/Edge KV.

## 5. PubChem PUG REST API (Chemical Normalization & Safety)

- **Base URL:** `https://pubchem.ncbi.nlm.nih.gov/rest/pug`
- **Endpoints:**
  - Name to CID: `GET /compound/name/{name}/cids/JSON`
  - Synonyms (includes CAS RN): `GET /compound/cid/{cid}/synonyms/JSON`
  - Properties: `GET /compound/cid/{cid}/property/MolecularFormula,MolecularWeight,IUPACName/JSON`
- **Auth & Rate Limits:** No API key required. Hard ceiling: **5 requests/second** and **400 requests/minute**. Implement a token-bucket rate limiter and local CID cache.

## 6. EFSA OpenFoodTox 3.0 (2026 Local ETL Rulepack)

- **Official Source:** Zenodo Record `19388272` (published April 30, 2026 — 7,880 distinct substances, 45,682 study results, 19,452 toxicological reference values).
- **Important Architecture Rule:** EFSA OpenFoodTox 3.0 is published as downloadable `.xlsx` and IUCLID 6 `.zip` archives, **not** a live public REST API.
- **Integration Pattern:**
  1. Run `scripts/sync_efsa_oft3.py` (manually or via scheduled GitHub Action).
  2. Parse the official `.xlsx` tables (Substance Characterisation, Reference Values, Hazard Endpoints).
  3. Export a compact, versioned index `data/rulepacks/efsa-oft3-index.json` (keyed by `CAS RN`, `EC Number`, and `E-number`) so the runtime engine performs sub-millisecond offline lookups.

## 7. Regulatory Rulepacks (EU SCCS, REACH SVHC, IARC, OEKO-TEX & GOTS)

Stored in `data/rulepacks/` as versioned JSON files with `schema_version`, `updated_at`, and `source_url` metadata:

- `eu-sccs-cosmetics.json` — EU Cosmetics Regulation Annex II/III bans & SCCS 2025–2026 concentration limits.
- `echa-reach-svhc.json` — ECHA Candidate List of Substances of Very High Concern (keyed by CAS/EC).
- `iarc-monographs.json` — IARC Groups 1, 2A, and 2B classifications.
- `textile-standards.json` — OEKO-TEX Standard 100 restricted substance thresholds, GOTS organic fiber rules, and PFAS/formaldehyde finish flags.

## 8. Connector Fallback Chain

1. **Barcode Scan:** `OFF v2` (food) or `OBF v2` (cosmetics) -> if missing nutrition, enrich via `USDA FDC` -> if barcode missing or incomplete, prompt `label-vision` OCR.
2. **Ingredient Hazard Lookup:** Local `data/rulepacks/` (EFSA OFT 3.0, IARC, REACH, SCCS) first (0ms latency) -> `PubChem` (normalize unknown name to CAS/CID) -> `EPA CompTox CTX` (deep hazard lookup, cached 30d).
3. **Meal Photo (`meal-vision`):** Vision model extracts food items + estimated gram weights -> `USDA FDC` maps each item to per-100g macros -> scale by estimated grams -> tag result with `verification.data_origin = "meal_vision_estimate"`.
