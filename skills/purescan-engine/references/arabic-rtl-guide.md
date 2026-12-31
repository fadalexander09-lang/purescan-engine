# PureScan Engine — Arabic (RTL) & Bilingual Engineering Guide

PureScan Engine treats Arabic (`ar`) as a first-class language alongside English (`en`), not an afterthought translation layer.

## 1. Layout & Direction Rules (Web PWA & Mobile Expo)

- **Web / Next.js (Tailwind CSS):**
  - Set `<html lang="ar" dir="rtl">` dynamically when `locale === 'ar'`.
  - Use **logical properties only**: `ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`, `text-end`, `rounded-s-*`, `rounded-e-*`. Never hardcode `ml-*`, `mr-*`, `left-*`, or `right-*` for directional layout.
  - Flip directional icons (arrows, chevrons, back buttons) in RTL, while keeping non-directional icons (barcodes, camera, shield, leaf, checkmarks) unflipped.
- **Mobile / React Native (Expo):**
  - Configure `I18nManager.allowRTL(true)` and use `marginStart`, `marginEnd`, `paddingStart`, `paddingEnd`, `flexDirection: 'row'` (which React Native mirrors automatically in RTL).

## 2. Numerals, Units & Nutrition Table Conventions

- **Numerals:** Use standard Western Arabic digits (`0–9`) for scientific clarity in scores (`84 / 100`), calories (`210 kcal` / `210 سعرة`), grams (`12.5 غ`), and E-numbers (`E322`) — optionally configurable to Eastern Arabic numerals (`٠–٩`) via `Intl.NumberFormat`.
- **Unit Abbreviations in Arabic:**
  - `kcal` -> `سعرة حرارية` (or `سعرة`)
  - `g` -> `غ`
  - `mg` -> `ملغ`
  - `mcg` / `µg` -> `مكغ`
  - `ml` -> `مل`
  - `Per 100g` -> `لكل 100 غ`
  - `Per Serving` -> `لكل حصة`
  - `% Daily Value` -> `% من الاحتياج اليومي`
- **Nutrition Facts Table Hierarchy:**
  - Right-align nutrient names (`text-start` in RTL) and left-align numeric values + `%DV` (`text-end` in RTL) with `tabular-nums` so columns stay crisp.
  - Always display both **Per Serving (`لكل حصة`)** and **Per 100g (`لكل 100 غ`)** toggle tabs so users can compare products fairly.

## 3. Arabic OCR & Ingredient Normalization Quirks

MENA / GCC and Iraqi product labels frequently mix Arabic and English on the same back panel (e.g., `"زيت نخيل مهدرج، مستحلب (ليسيثين الصويا E322)، نكهات صناعية"`). The normalizer in `packages/i18n/` must handle:

1. **Character Canonicalization:** Normalize `أ / إ / آ -> ا`, `ى -> ي`, `ة -> ه` during lookup keys while keeping proper Arabic spelling for UI display.
2. **Mixed-Script E-Numbers:** Detect both `E171` and `إي 171` / `مادة حافظة (211)` / `INS 211` and map them to canonical `E211` (Sodium Benzoate — `بنزوات الصوديوم`).
3. **Regional Synonyms:** Map regional Arabic terms to canonical English/INCI keys:
   - `دهون نباتية مهدرجة` / `زيت مهدرج جزئياً` -> `partially_hydrogenated_oil`
   - `محلي صناعي (أسبارتام)` -> `E951` / `aspartame`
   - `عطر` / `عطور` -> `fragrance` / `parfum`
   - `ثاني أكسيد التيتانيوم` -> `E171` / `titanium_dioxide`
   - `بوليستر` -> `polyester`
4. **Gulf / GSO Labeling Rules:** Many GCC/Iraqi imported items display `GSO` (Gulf Standardization Organization) nutrition blocks where sodium (`الصوديوم`) may be listed in `mg` while EU imports list `Salt` (`الملح`) in `g`. Apply automatic conversion (`Salt g = Sodium mg * 2.5 / 1000`) when normalizing across regions.

## 4. Tone & UX Copy in Arabic

- Keep audit verdicts clear, factual, and non-alarmist (e.g., `مقبول مع ملاحظات` instead of exaggerated fear language).
- Always pair every chemical term with a plain-language Arabic explanation (e.g., `بنزوات الصوديوم (E211) — مادة حافظة صناعية`).
