# PureScan Engine

[![Live Demo](https://img.shields.io/badge/Live_Demo-Open-0C7A5B)](https://fadalexander09-lang.github.io/purescan-engine/)
[![CI](https://img.shields.io/github/actions/workflow/status/fadalexander09-lang/purescan-engine/ci.yml?branch=main&label=CI)](https://github.com/fadalexander09-lang/purescan-engine/actions/workflows/ci.yml)
[![License MIT](https://img.shields.io/badge/License-MIT-blue)](LICENSE)
[![Tests](https://img.shields.io/badge/Tests-57_passing-0C7A5B)](.github/workflows/ci.yml)
[![JSON Schema](https://img.shields.io/badge/JSON_Schema-Draft_2020--12-475569)](skills/purescan-engine/assets/result-schema.json)

[![PureScan flags E171, compares three scoring tiers and switches to Arabic](docs/demo.gif)](https://fadalexander09-lang.github.io/purescan-engine/)

**[Try the live demo in your browser](https://fadalexander09-lang.github.io/purescan-engine/)**

Compare a food label against a database record, inspect each deduction, and see how data confidence differs from the safety score. Run the three sample audits or paste an ingredient list locally. Live barcode lookup requires the server build.

Build your own scanner with the [developer skill](skills/purescan-engine/SKILL.md), five TypeScript packages, a Next.js 15 PWA starter, and an Expo starter.

[Desktop screenshot](docs/screenshot-desktop.png) | [RTL screenshot](docs/screenshot-rtl.png) | [العربية](README.ar.md)

## Why PureScan Engine

Most consumer scanner apps either rate ingredients without tracking nutrition, track calories without checking chemical hazards or packaging, or copy crowdsourced databases verbatim even when a product has been reformulated.

PureScan Engine splits scoring, verification, and data fetching into five modular TypeScript packages:

1. **Toxicity and nutrition scoring (`@purescan/core`):** Deterministic 0–100 toxicity and material safety scoring across three strictness tiers (`standard`, `moderate`, `strict`), paired with full nutrition facts (`kcal`, macros, micros, `%DV`, and `NOVA 1–4`).
2. **Verification layer (`@purescan/verifier`):** Compares database records against live label OCR, runs Atwater macro-to-calorie math checks, flags silent reformulations and serving-size conflicts, and returns a 0–100% confidence score with source provenance.
3. **Configurable inputs (`@purescan/inputs`):** Enable only the input modes your app needs (`barcode`, `label-vision`, `meal-vision`, `text-search`), start from `templates/pwa-nextjs` or `templates/mobile-expo`, or point an AI coding agent at `skills/purescan-engine/SKILL.md`.
4. **Localization and RTL (`@purescan/i18n`):** Defaults to English (`defaultLocale: 'en'`), with modular locale dictionaries and built-in RTL layout support (shipping with Arabic `ar` as the reference RTL locale).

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