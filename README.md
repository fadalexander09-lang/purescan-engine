# PureScan Engine

[![Live Demo](https://img.shields.io/badge/Live_Demo-Open-0C7A5B)](https://fadalexander09-lang.github.io/purescan-engine/)
[![CI](https://img.shields.io/github/actions/workflow/status/fadalexander09-lang/purescan-engine/ci.yml?branch=main&label=CI)](https://github.com/fadalexander09-lang/purescan-engine/actions/workflows/ci.yml)
[![License MIT](https://img.shields.io/badge/License-MIT-blue)](LICENSE)
[![Tests](https://img.shields.io/badge/Tests-57_passing-0C7A5B)](.github/workflows/ci.yml)
[![JSON Schema](https://img.shields.io/badge/JSON_Schema-Draft_2020--12-475569)](skills/purescan-engine/assets/result-schema.json)

[![PureScan flags E171, compares three scoring tiers and switches to Arabic](docs/demo.gif)](https://fadalexander09-lang.github.io/purescan-engine/)

**[Try the Live Demo (runs in your browser, zero install)](https://fadalexander09-lang.github.io/purescan-engine/)**

Compare a food label with a database record, inspect each deduction and see how confidence differs from the safety score. Try three sample audits or paste ingredients locally. Live barcode lookup requires the server build.

Build your own scanner with the [developer skill](skills/purescan-engine/SKILL.md), modular TypeScript packages, Next.js PWA and Expo starter.

[Desktop screenshot](docs/screenshot-desktop.png) | [RTL screenshot](docs/screenshot-rtl.png) | [العربية](README.ar.md)

## Why PureScan Engine?

Most consumer product scanners either:
- **Rate ingredients without real nutrition tracking** (or use opaque, one-size-fits-all scores), **or**
- **Track calories without auditing chemical hazards, packaging, or ultra-processing**, **or**
- **Blindly trust crowd-sourced databases** that miss recent product reformulations and regional labels.

**PureScan Engine** solves all three in a zero-bloat, modular TypeScript architecture:
1. **Dual Engine (Toxicity + Nutrition):** Transparent **0–100 Toxicity & Material Safety Score** across 3 customizable strictness tiers (`standard`, `moderate`, `strict`) + full **Nutrition Facts & Calorie Table** (`kcal`, macros, micros, `%DV`, `NOVA 1–4`).
2. **Internal Verification Layer (`@purescan/verifier`):** Triangulates database records against live label photos (OCR/Vision), runs Atwater macro-to-calorie arithmetic checks, flags silent reformulations and serving-size conflicts, and outputs a **Confidence Score (0–100%)** with full provenance.
3. **Developer-First Modularity (`@purescan/inputs`):** Enable only the inputs you want (`barcode`, `label-vision`, `meal-vision`, `text-search`), choose your platform (`templates/pwa-nextjs` or `templates/mobile-expo`), or point your AI coding agent at `skills/purescan-engine/SKILL.md` to scaffold a custom app.
4. **Global i18n & RTL Ready (`@purescan/i18n`):** English-first by default (`defaultLocale: 'en'`), with plug-and-play locale dictionaries and built-in RTL layout support (shipping with Arabic `ar` as the reference RTL locale, cleanly extensible to any language).

---

## System Architecture

```mermaid
flowchart TD
    A["Modular Inputs\n(Barcode / Label Vision / Meal Vision / Text)"] --> B["Entity Normalizer\n(CAS / INCI / E-Number / i18n)"]
    B --> C1["Live API Connectors\nOFF v2 · OBF v2 · USDA FDC\nEPA CompTox CTX · PubChem"]
    B --> C2["Local Regulatory Rulepacks\nEFSA OpenFoodTox 3.0 (ETL)\nIARC · REACH · EU SCCS · OEKO-TEX/GOTS"]
    C1 --> D["Internal Verification Layer\nDB vs OCR/Vision Diff · Macro Math Check\nReformulation & Conflict Detector · Confidence 0-100%"]
    C2 --> D
    D --> E1["Toxicity & Safety Engine\n0-100 Score (Standard / Moderate / Strict)\nFood · Cosmetics · Packaging · Textiles"]
    D --> E2["Nutrition & Calorie Engine\nCalories · Macros · Micros · %DV · NOVA 1-4"]
    E1 --> F["Unified Scan Result JSON\n(Draft 2020-12 result-schema.json)"]
    E2 --> F
    F --> G1["PWA Starter (Next.js)"]
    F --> G2["Mobile Starter (Expo / RN)"]
```

---

## Official Data Sources & APIs (2026 Baseline)

| Source | Domain | Integration Mode | Notes |
| :--- | :--- | :--- | :--- |
| **Open Food Facts API v2** | Packaged food barcodes, ingredients, NOVA 1–4, Nutri-Score | Live REST Connector | Custom `User-Agent` required; ODbL / DbCL |
| **Open Beauty Facts API v2** | Cosmetics & personal care barcodes, INCI lists | Live REST Connector | Custom `User-Agent` required; ODbL |
| **USDA FoodData Central API** | Calories, macros, micronutrients (1M+ foods) | Live REST Connector | Free `data.gov` key (1,000 req/hr); CC0 1.0 |
| **US EPA CompTox CTX APIs (v1.2)** | Chemical hazard, exposure, ToxRefDB v2.1 | Live REST Connector | Free EPA API key; `DTXSID` / `CAS RN` |
| **PubChem PUG REST API** | 110M+ chemical compounds, CAS/CID, synonyms | Live REST Connector | No key required; max 5 req/s (built-in limiter) |
| **EFSA OpenFoodTox 3.0 (2026)** | 7,880 substances, 45,682 study results, 19,452 ref values | Local ETL Rulepack | Zenodo dataset (`.xlsx` -> indexed local JSON) |
| **EU SCCS / REACH / IARC / OEKO-TEX & GOTS** | Regulatory bans, SVHC, carcinogens, textile standards | Versioned Rulepacks | Maintained in `data/rulepacks/` |

---

## Quick Start

### 1. Run the Zero-Setup Demo & Test Suite (26 Tests)
```bash
git clone https://github.com/fadalexander09-lang/purescan-engine.git
cd purescan-engine
npm install
npm test
npm run demo
```

### 2. Use as an AI Developer Skill (Claude Code, Codex, Cursor, Gemini CLI)
```bash
npx skills add fadalexander09-lang/purescan-engine@purescan-engine
```

### 3. Start a Platform Template
- **Web / PWA:** `cd templates/pwa-nextjs && npm install && npm run dev`
- **Mobile (Android & iOS):** `cd templates/mobile-expo && npm install && npm start`

---

## Monorepo Packages

| Package | Purpose | Runtime Deps |
| :--- | :--- | :---: |
| `@purescan/core` | 0–100 Toxicity Engine, Nutrition Engine, Atwater Audit, Rulepack Index | `0` |
| `@purescan/connectors` | OFF v2, OBF v2, USDA FDC, EPA CompTox CTX v1.2, PubChem + LRU Cache & Rate Limiter | `@purescan/core` |
| `@purescan/verifier` | Internal Verification Layer (DB vs. OCR diff, reformulation & conflict detector, Confidence 0–100%) | `@purescan/core` |
| `@purescan/inputs` | Modular Input Router (`barcode`, `label-vision`, `meal-vision`, `text-search`) + GTIN checksum | core + connectors + verifier |
| `@purescan/i18n` | English-first UI dictionaries, E-number glossary, unit formatters, and pluggable RTL support | `@purescan/core` |

---

## Release Roadmap

- [x] **Phase 0:** Dev toolchain, Vercel React/RN skills, `.mcp.json` dev plugins, and live 2026 API smoke tests.
- [x] **Phase 1:** Repository foundation, Unified JSON Schema (`result-schema.json`), and `purescan-engine` Developer Skill.
- [x] **Phase 2:** `@purescan/core`, versioned 2026 regulatory rulepacks, and EFSA OpenFoodTox 3.0 Zenodo ETL (`scripts/sync_efsa_oft3.py`).
- [x] **Phase 3:** `@purescan/connectors` with LRU TTL caching, token-bucket rate limiting, and fallback orchestration.
- [x] **Phase 4:** `@purescan/verifier` (Internal Verification Layer), `@purescan/inputs`, and `@purescan/i18n`.
- [x] **Phase 5:** Platform Starters (`templates/pwa-nextjs` & `templates/mobile-expo`).
- [x] **Phase 6:** GitHub Actions CI/CD, CLI demo (`npm run demo`), and `v1.0.0` release.

---

## Disclaimer

PureScan Engine is an open-source technical framework for informational ingredient and nutrition transparency. It does not provide medical, clinical, or legal advice. Always verify critical allergen or medical dietary decisions against the physical product label and qualified healthcare professionals.
