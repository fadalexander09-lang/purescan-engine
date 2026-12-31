# PureScan Engine — Internal Verification Layer Specification

Crowd-sourced databases (like Open Food Facts) can be stale, incomplete, or mismatched to regional formulations (for example, a GCC/MENA recipe vs. an EU recipe sharing the same barcode). The **Internal Verification Layer** (`packages/verifier/`) eliminates blind trust by cross-checking database records against live label evidence and mathematical invariants.

## 1. Four-Stage Verification Pipeline

### Stage A: Bilingual Entity Normalization
1. Clean OCR noise (broken hyphens, stray punctuation, Arabic diacritics/tashkeel, `أ/إ/آ -> ا`, `ة -> ه` for fuzzy matching while preserving original display text).
2. Split ingredient lists respecting nested parentheses (e.g., `Chocolate (Sugar, Cocoa Butter, Soy Lecithin [E322])`).
3. Resolve every token through `packages/i18n/` + local rulepacks + PubChem to a canonical key (`E-number`, `CAS RN`, or `INCI`).

### Stage B: Database vs. Live Label (OCR/Vision) Diffing
When both a database record (`db_record`) and a live label read (`live_label`) exist:

- **Ingredient Jaccard Overlap:** Compute overlap between normalized canonical ingredient sets:
  $$\text{Overlap} = \frac{|I_{\text{db}} \cap I_{\text{live}}|}{|I_{\text{db}} \cup I_{\text{live}}|}$$
- **Reformulation Trigger:** Flag `REFORMULATION_DETECTED` (`severity: "high"`) if:
  - Overlap `< 0.75`, **or**
  - Any Critical/High hazard additive appears on the live label but is absent from the database (or vice versa).
- **Serving Size Mismatch:** Flag `SERVING_SIZE_MISMATCH` (`severity: "medium"`) if `db_serving_g` differs from `live_serving_g` by `> 10%`.

### Stage C: Macro-to-Calorie Arithmetic Audit
Validate nutritional numbers against Atwater energy factors:
$$\text{Expected kcal} = (4 \times \text{Protein}_g) + (4 \times \text{NetCarbs}_g) + (2 \times \text{Fiber}_g) + (9 \times \text{Fat}_g) + (7 \times \text{Alcohol}_g)$$

- If `NetCarbs` is unavailable, fall back to `4 * TotalCarbs_g + 4 * Protein_g + 9 * Fat_g`.
- **Tolerance Band:** `±15%` (or `±20 kcal` for low-calorie foods `< 100 kcal`) to accommodate FDA/EU label rounding rules.
- If the deviation exceeds tolerance, emit `MACRO_CALORIE_MISMATCH` (`severity: "medium"`) and lower confidence.

### Stage D: Confidence Score Formula (`0 – 100`)

Start from `base_score = 50`, then apply bounded adjustments and clamp to `[0, 100]`:

| Signal | Adjustment | Rationale |
| :--- | :---: | :--- |
| Live label OCR/Vision agrees with DB (`Overlap >= 0.85`) | `+35` | Strong dual-source confirmation |
| Live label OCR/Vision alone with high OCR legibility (`>= 0.90`) | `+25` | Fresh physical evidence, single source |
| DB record updated within last 12 months (`last_modified_t`) | `+10` | Lower risk of silent reformulation |
| Macro-to-calorie arithmetic passes within tolerance | `+10` | Internal numerical consistency |
| Official regulatory ID (`CAS`/`E-number`/`FDC ID`) resolved for `>= 90%` of ingredients | `+10` | High chemical resolution |
| Database-only record older than 24 months (no live label) | `-15` | High staleness risk |
| `REFORMULATION_DETECTED` conflict between DB and live label | `-25` | Sources disagree; user must be notified |
| `MACRO_CALORIE_MISMATCH` detected | `-15` | Label or DB typo likely |
| Missing ingredients list or missing nutrition facts | `-20` | Incomplete audit |
| Meal photo estimation (`meal-vision` without barcode/label) | `-25` | Portion weights are visual estimates |

### Confidence Tiers
- `80 – 100`: **High Confidence** (`high`) — Verified across sources or crisp live label + math pass.
- `50 – 79`: **Medium Confidence** (`medium`) — Single source, stale DB record, or minor discrepancy.
- `0 – 49`: **Low Confidence** (`low`) — Major conflict, blurry OCR, missing fields, or rough meal estimate. Prompt user to photograph the back label.

## 2. Source-of-Truth Conflict Policy

1. **Clear Live Label Wins Over Stale DB:** When `REFORMULATION_DETECTED` occurs and OCR legibility is `>= 0.85`, compute the **Toxicity Score** and **Nutrition Table** from the **live label**, set `conflict_detected: true`, include the exact diff in `verification.conflicts[]`, and offer an optional "Contribute updated label to Open Food Facts" action.
2. **Blurry Live Label Defers to Recent DB:** When OCR legibility is `< 0.70`, keep the DB record as primary, flag `LOW_OCR_QUALITY`, and ask for a clearer photo.
3. **Never Silently Merge Conflicting Numbers:** Every nutrition field and ingredient list must declare its winning `source` in `verification.provenance[]`.
