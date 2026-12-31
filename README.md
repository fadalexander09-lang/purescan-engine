# PureScan Engine (`purescan-engine`)

> **Open-source Developer Skill + Modular Starter Architecture** for building **Web (PWA)** and **Mobile (Android/iOS)** apps that combine **0–100 Toxicity & Ingredient Safety Auditing** with **Full Calorie & Nutrition Facts** — verified against live labels, not blindly copied from stale databases.

[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](LICENSE)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-SKILL.md%20Standard-blue.svg)](skills/purescan-engine/SKILL.md)
[![Languages](https://img.shields.io/badge/i18n-English%20%7C%20%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A%D8%A9%20(RTL)-orange.svg)](README.ar.md)
[![Phase](https://img.shields.io/badge/Phase-1%20Foundation%20%26%20Skill-blueviolet.svg)](#roadmap)

**[اقرأ التوثيق بالعربية (Arabic README) →](README.ar.md)**

---

## Why PureScan Engine?

Most consumer scanner apps either:
- **Rate ingredients without real nutrition tracking** (or use opaque, one-size-fits-all scores), **or**
- **Track calories without auditing chemical hazards, packaging, or ultra-processing**, **or**
- **Blindly trust crowd-sourced databases** that miss recent product reformulations and regional labels (especially Arabic/MENA labels).

**PureScan Engine** solves all three in a single modular architecture:
1. **Dual Engine (Yuka + Calz, Re-Engineered):** Transparent **0–100 Toxicity & Material Safety Score** across 3 customizable strictness tiers (`standard`, `moderate`, `strict`) + full **Nutrition Facts & Calorie Table** (`kcal`, macros, micros, `%DV`, `NOVA 1–4`).
2. **Internal Verification Layer:** Triangulates database records against live label photos (OCR/Vision) or live search, runs macro-to-calorie arithmetic checks, flags reformulations/conflicts, and outputs a **Confidence Score (0–100%)** with source provenance.
3. **Developer-First Modularity:** Choose your inputs (`barcode`, `label-vision`, `meal-vision`, `text-search`), screens, and platform (`PWA / Next.js` or `Mobile / Expo`), or point your AI coding agent at `skills/purescan-engine/SKILL.md` to scaffold a tailored app.
4. **First-Class English + Arabic (RTL) Support:** Bilingual ingredient normalization, E-number dictionaries, and RTL-native nutrition tables.

---

## System Architecture

```mermaid
flowchart TD
    A["Modular Inputs\n(Barcode / Label Vision / Meal Vision / Text)"] --> B["Entity Normalizer\n(CAS / INCI / E-Number / EN-AR)"]
    B --> C1["Live API Connectors\nOFF v2 · OBF v2 · USDA FDC\nEPA CompTox CTX · PubChem"]
    B --> C2["Local Regulatory Rulepacks\nEFSA OpenFoodTox 3.0 (ETL)\nIARC · REACH · EU SCCS · OEKO-TEX/GOTS"]
    C1 --> D["Internal Verification Layer\nDB vs OCR/Vision Diff · Macro Math Check\nReformulation & Conflict Detector · Confidence 0-100%"]
    C2 --> D
    D --> E1["Toxicity & Safety Engine\n0-100 Score (Standard / Moderate / Strict)\nFood · Cosmetics · Packaging · Textiles"]
    D --> E2["Nutrition & Calorie Engine\nCalories · Macros · Micros · %DV · NOVA 1-4"]
    E1 --> F["Unified Scan Result JSON\n(result-schema.json + EN/AR i18n)"]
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
| **PubChem PUG REST API** | 110M+ chemical compounds, CAS/CID, synonyms | Live REST Connector | No key required; max 5 req/s |
| **EFSA OpenFoodTox 3.0 (2026)** | 7,880 substances, 45,682 study results, 19,452 ref values | Local ETL Rulepack | Zenodo dataset (`.xlsx` -> indexed JSON/SQLite) |
| **EU SCCS / REACH / IARC / OEKO-TEX & GOTS** | Regulatory bans, SVHC, carcinogens, textile standards | Versioned Rulepacks | Updated via GitHub Actions in `data/rulepacks/` |

---

## Repository Structure

```text
purescan-engine/
├── README.md                          # English documentation
├── README.ar.md                       # Arabic documentation (RTL)
├── LICENSE                            # MIT License
├── CONTRIBUTING.md                    # Contribution guidelines
├── purescan.config.example.ts         # Modular developer configuration
├── .mcp.json                          # Optional MCP dev plugins (Context7, GitHub, OFF, PubChem, USDA)
├── skills/
│   └── purescan-engine/               # Open Agent Skill (agentskills.io standard)
│       ├── SKILL.md                   # Core workflow for AI coding agents
│       ├── references/
│       │   ├── scoring-rubric.md      # 0-100 math, 3 strictness tiers, greenwashing rules
│       │   ├── api-contracts.md       # Exact 2026 endpoints, rate limits, fallback chain
│       │   ├── verification-layer.md  # DB vs OCR diffing, conflict detection, confidence score
│       │   └── arabic-rtl-guide.md    # Arabic/RTL UI, ingredient & E-number conventions
│       └── assets/
│           └── result-schema.json     # Draft 2020-12 Unified Scan Result JSON Schema
├── packages/                          # Modular TypeScript packages (Phases 2-4)
│   ├── core/                          # Toxicity + Nutrition scoring engine
│   ├── connectors/                    # OFF, OBF, USDA, CompTox, PubChem adapters
│   ├── verifier/                      # Internal Verification Layer
│   ├── inputs/                        # Barcode, Label Vision, Meal Vision, Text adapters
│   └── i18n/                          # English & Arabic dictionaries
├── data/rulepacks/                    # Versioned local regulatory rulepacks
├── scripts/                           # Setup, validation, and EFSA ETL scripts
└── templates/                         # Optional starter apps (Phase 5)
    ├── pwa-nextjs/
    └── mobile-expo/
```

---

## Quick Start (For AI Coding Agents & Developers)

### Option A: Use as an Agent Skill (Claude Code, Codex, Cursor, Gemini CLI)
Point your agent to `skills/purescan-engine/SKILL.md` or install it via the Agent Skills CLI:
```bash
npx skills add fadalexander09-lang/purescan-engine@purescan-engine
```

### Option B: Developer Local Setup
```bash
git clone https://github.com/fadalexander09-lang/purescan-engine.git
cd purescan-engine
cp purescan.config.example.ts purescan.config.ts
./scripts/setup-mcp.sh
python3 scripts/validate-phase1.py
```

---

## Roadmap

- [x] **Phase 0:** Dev toolchain, Vercel React/RN skills, `.mcp.json` dev plugins, and live 2026 API smoke tests.
- [x] **Phase 1:** Repository foundation, bilingual docs, Unified JSON Schema (`result-schema.json`), and complete `purescan-engine` Developer Skill (`SKILL.md` + 4 technical references).
- [ ] **Phase 2:** `packages/core` (0–100 Toxicity + Nutrition engines), `data/rulepacks/`, EFSA OpenFoodTox 3.0 ETL script (`scripts/sync_efsa_oft3.py`), and deterministic unit tests.
- [ ] **Phase 3:** `packages/connectors` (OFF v2, OBF v2, USDA FDC, EPA CompTox CTX, PubChem) with caching and rate-limit guards.
- [ ] **Phase 4:** `packages/verifier` (Internal Verification Layer), `packages/inputs` (Barcode / Label Vision / Meal Vision), and `packages/i18n` (EN/AR).
- [ ] **Phase 5:** Platform Starter Templates (`templates/pwa-nextjs` & `templates/mobile-expo`).
- [ ] **Phase 6:** GitHub Actions CI/CD, interactive demo, and `v1.0.0` release.

---

## Disclaimer

PureScan Engine is an open-source technical framework for informational ingredient and nutrition transparency. It does not provide medical, clinical, or legal advice. Always verify critical allergen or medical dietary decisions against the physical product label and qualified healthcare professionals.
