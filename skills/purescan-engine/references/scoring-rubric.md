# PureScan Engine — Scoring Rubric (0–100) & Strictness Tiers

Every scan starts at **100 points** and applies transparent, deterministic deductions tied to canonical chemical/material identifiers and the user's selected strictness tier (`standard`, `moderate`, or `strict`).

## 1. Strictness Tiers

| Tier | Target Audience | What Gets Penalized |
| :--- | :--- | :--- |
| **`standard`** | Everyday consumers avoiding proven hazards | Regulatory bans (EU/FDA/SCCS), IARC Group 1 / 2A, REACH SVHC, trans fats, heavy metals, PFAS in food contact/cosmetics, high-risk endocrine disruptors. |
| **`moderate`** *(Default)* | Health-conscious families & athletes | All `standard` items + NOVA 4 ultra-processed markers, artificial dyes/sweeteners, undisclosed `fragrance`/`parfum`, harsh sulfates, refined seed oils in snack matrices, plastic + heat/acid leaching risks. |
| **`strict`** | Clean-living / zero-compromise buyers | All `moderate` items + any non-essential synthetic additive, natural-flavor loopholes, synthetic textiles (polyester/nylon microplastic shedding), single-use plastic packaging even at ambient temps. |

## 2. Deduction Matrix & Hard Score Caps

Each matched hazard produces an itemized `DeductionItem` in `result-schema.json`. Deductions are capped per sub-category to prevent nonsensical negative scores, then clamped to `[0, 100]`.

| Severity Class | Examples & Regulatory Anchors | `standard` | `moderate` | `strict` | Hard Score Cap |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Critical (Banned / Proven Toxic)** | IARC Group 1, REACH SVHC, EU/FDA banned colorants/preservatives (e.g., E171 in food, BVO, Red 3, PFAS in cosmetics/packaging, partially hydrogenated trans fats) | `-45` | `-50` | `-55` | Max `35` |
| **High (Probable Hazard / Endocrine)** | IARC Group 2A, EU SCCS restricted endocrine disruptors (certain parabens, oxybenzone, triclosan, BHT/BHA above thresholds), formaldehyde releasers, azo dyes | `-25` | `-30` | `-35` | Max `55` |
| **Moderate (Controversial / UPF)** | IARC Group 2B, artificial sweeteners (aspartame, acesulfame-K, sucralose), synthetic food dyes, undisclosed `Parfum/Fragrance`, SLS, emulsifiers (polysorbate 80, CMC) | `-8` | `-15` | `-22` | None |
| **Low / Tier-Specific** | Refined seed oils in UPF snacks, natural flavorings (undisclosed), carrageenan, non-organic conventional cotton, PET/PP packaging (ambient) | `0` | `-5` | `-12` | None |
| **Processing Penalty (NOVA)** | NOVA 3 (`0 / -3 / -6`), NOVA 4 Ultra-Processed (`-5 / -12 / -18`) | `-5` | `-12` | `-18` | None |

### Hard Cap Rule
If **any** detected substance falls in **Critical**, the final score **cannot exceed 35**, even if the rest of the ingredient list is clean. If **any** substance falls in **High**, the final score **cannot exceed 55**.

## 3. Category-Specific Rules

### A. Food & Beverages
- Combine additive/contaminant deductions (EFSA OpenFoodTox 3.0 ADI/TDI flags, IARC, EU/FDA bans) with **NOVA 1–4** processing class and **nutritional red flags** (excess added sugar `> 15g/100g`, trans fat `> 0.1g`, sodium `> 600mg/100g`).
- Keep **Toxicity Score (0–100)** distinct from **Nutrition Facts**, while allowing an optional composite badge in UI.

### B. Personal Care & Household Cleaners
- Parse full **INCI** lists via Open Beauty Facts v2 + PubChem + EPA CompTox CTX + EU SCCS rulepack.
- Apply higher weight to **leave-on** products (lotions, deodorants, lip balms, sunscreens) vs. **rinse-off** products (shampoos, hand soaps) using a `1.2x` multiplier for leave-on dermal absorption risk.

### C. Packaging & Kitchenware
- Apply the **Heat + Acid + Fat Leaching Multiplier (`1.5x`)** whenever plastic, epoxy-lined cans (BPA/BPS), or PFAS-coated paperboard contacts hot, acidic, or fatty foods.
- Reward inert materials (`glass`, `304/316 stainless steel`, `lead-free ceramic`, `cast iron`) with `0` packaging deductions.

### D. Textiles & Fabrics
- Check fiber composition (`polyester`, `nylon`, `acrylic` microplastic shedding) and chemical finishes (`stain-resistant` / `water-repellent` PFAS, `wrinkle-free` formaldehyde resins, disperse/azo dyes).
- Recognize verified certifications (**OEKO-TEX Standard 100**, **GOTS**, **bluesign**) as positive trust signals that clear unverified-dye warnings (never overriding a confirmed banned substance).

## 4. Greenwashing Detection Rules

Compare front-of-pack claims against the verified ingredient/material list:

| Marketing Claim | Trigger Condition for `greenwashing_flags[]` |
| :--- | :--- |
| `"Natural"` / `"100% Natural"` | Contains synthetic preservatives, artificial sweeteners, synthetic dyes, or NOVA 4 industrial emulsifiers. |
| `"No Artificial Colors"` | Contains Titanium Dioxide (`E171`), synthetic caramel (`E150c/d`), or undeclared color lakes. |
| `"Sulfate-Free"` | Substitutes SLS with equally irritating ethoxylated surfactants (e.g., `Sodium C14-16 Olefin Sulfonate`) without disclosure. |
| `"BPA-Free"` | Uses unverified bisphenol analogs (`BPS`, `BPF`) or unspecified polycarbonate/tritan-like plastics for hot food contact. |
| `"Wrinkle-Free"` / `"Stain-Resistant"` | Textiles lacking OEKO-TEX/GOTS certification with suspected formaldehyde resin or PFAS finish. |

## 5. Verdict Bands (EN / AR)

| Score Range | Code | English Label | Arabic Label | UI Color Token |
| :--- | :--- | :--- | :--- | :--- |
| `80 – 100` | `clean` | Clean | نظيف / آمن | `emerald` |
| `60 – 79` | `acceptable` | Acceptable with Caveats | مقبول مع ملاحظات | `lime` |
| `40 – 59` | `caution` | Caution | يُنصح بالحذر | `amber` |
| `0 – 39` | `avoid` | Avoid | يُنصح بتجنّبه | `rose` |
