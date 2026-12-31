# Changelog

All notable changes to `purescan-engine` are documented in this file.

## [1.0.1] - 2026-12-31

- [Run the workbench in your browser](https://fadalexander09-lang.github.io/purescan-engine/) with three sample audits, manual ingredient checks and optional Arabic RTL.
- Bundle four rulepacks through a browser-safe core entry point. Keep live barcode requests on the Next.js server.
- Publish the static demo through GitHub Actions and show the real workbench in the README.

## [1.0.0] - 2026-12-31

### Hardened
- Phase 2A preserves unknown ingredients and missing nutrients, protects verified hazards from unreadable labels, and bounds connector traffic. The 57 tests include Draft 2020-12 validation of serialized scan results.
- Phase 2B adds standalone local package installs, English-first risk badges, optional Arabic RTL, and request cancellation. CI checks the Next.js 15 production server and Expo SDK 53 Android and iOS bundle exports.

### Added
- **Developer Skill (`skills/purescan-engine/`):** Open Agent Skills standard `SKILL.md` + 4 technical references (`scoring-rubric.md`, `api-contracts.md`, `verification-layer.md`, `arabic-rtl-guide.md`) + Draft 2020-12 `result-schema.json`.
- **Core Engine (`@purescan/core`):** Deterministic 0-100 toxicity & safety engine across 3 strictness tiers (`standard`, `moderate`, `strict`), hard caps, leave-on cosmetics `1.2x` multiplier, packaging heat/acid/fat `1.5x` multiplier, greenwashing detector, and Atwater macro-calorie nutrition engine.
- **2026 Regulatory Rulepacks & EFSA ETL (`data/rulepacks/`, `scripts/sync_efsa_oft3.py`):** Offline-first rulepacks for food hazards, EU SCCS / REACH SVHC cosmetics, packaging & textiles (OEKO-TEX / GOTS / PFAS), and Zenodo ETL for EFSA OpenFoodTox 3.0.
- **Resilient API Connectors (`@purescan/connectors`):** Zero-dependency connectors for Open Food Facts API v2, Open Beauty Facts API v2, USDA FoodData Central, US EPA CompTox CTX APIs v1.2, and PubChem PUG REST with LRU TTL caching and token-bucket rate limiting.
- **Internal Verification Layer (`@purescan/verifier`):** DB vs. Live OCR/Vision diffing, Jaccard overlap, silent reformulation detection, serving-size & Atwater audits, 0-100% Confidence Score, and Source-of-Truth conflict resolution.
- **Modular Inputs & i18n (`@purescan/inputs`, `@purescan/i18n`):** Pluggable barcode (GTIN checksum), label-vision, meal-vision, and text-search router + English-first i18n with built-in Arabic (RTL) locale support.
- **Platform Starters (`templates/`):** Next.js 15 PWA starter (`templates/pwa-nextjs`) and Expo / React Native starter (`templates/mobile-expo`).
- **CI/CD & Showcase:** GitHub Actions workflows (`.github/workflows/ci.yml`, `sync-efsa.yml`) and `npm run demo`.
