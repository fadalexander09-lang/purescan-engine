# Contributing to PureScan Engine

Thank you for helping make ingredient safety and nutrition transparency open, auditable, and accurate worldwide.

## Ways to Contribute

1. **Regulatory Rulepacks (`data/rulepacks/`):** Submit updates from EFSA OpenFoodTox, EU SCCS, ECHA REACH SVHC, IARC Monographs, FDA bans, or OEKO-TEX / GOTS standards. Every regulatory entry **must** include an official citation URL, CAS/E-number/INCI identifier, and effective date.
2. **Bilingual Ingredient & E-Number Synonyms (`packages/i18n/`):** Help expand English-to-Arabic (and regional MENA/Gulf) ingredient names, aliases, and common OCR misspellings.
3. **API Connectors & Verifiers (`packages/connectors/`, `packages/verifier/`):** Improve normalization, rate-limit handling, caching, or conflict detection heuristics.
4. **Platform Starters (`templates/`):** Enhance accessibility, RTL layout polish, or camera barcode/OCR performance for PWA (Next.js) and Mobile (Expo).

## Standards & Verification

- Keep scoring deductions **transparent and deterministic** — never add opaque penalties without citing a source in `skills/purescan-engine/references/scoring-rubric.md`.
- Preserve full **English + Arabic (RTL)** parity in schemas, UI labels, and documentation.
- Run `python3 scripts/validate-phase1.py` (and `npm test` once Phase 2 packages are active) before opening a Pull Request.
- Never commit API keys, `.env` files, or proprietary databases.

## Pull Request Checklist

- [ ] Schema changes validated against `skills/purescan-engine/assets/result-schema.json`
- [ ] All regulatory claims backed by official source URLs
- [ ] Arabic and English strings kept in sync
- [ ] License header and MIT compatibility preserved
