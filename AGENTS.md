# PureScan Engine engineering contract

Read `skills/purescan-engine/SKILL.md` and the relevant files in its `references/`
before changing behavior. Edit the canonical skill there. Keep
`.agents/skills/purescan-engine` as a relative link to that directory.

## Architecture

Use strict TypeScript, ESM and NodeNext in the npm workspaces. Keep business
logic out of Next.js and Expo. Dependencies point from consumer to provider.

- `core` owns result types, rulepack matching, safety scores and nutrition math.
- `i18n -> core` uses shared types for dictionaries, units and direction.
- `connectors -> core` normalizes upstream records, handles HTTP and caching.
- `verifier -> core` reconciles evidence, computes confidence and records conflicts.
- `inputs -> core + connectors + verifier` validates and routes enabled modes.
- Keep core and connectors free of third-party runtime dependencies. Core has
  zero runtime dependencies. Connectors currently imports workspace core.
  Target zero runtime dependencies for both. Do not add new runtime imports.
- Keep Node filesystem access server-side and native dependencies in Expo.
  Both templates are outside the root workspace gates.

## Verification from repository root

Use Node >=18.18, npm and Python 3 with jsonschema and openpyxl.

```sh
npm install
npm run build
npm run typecheck
npm test
npm run demo
npm run validate:phase1
npm run sync:efsa -- --dry-run
```

Build in order `core -> i18n -> connectors -> verifier -> inputs`.
Typecheck, test and demo rebuild first. Check lockfile changes before committing.
The EFSA dry run reads Zenodo metadata only and requires network access.
Keep tests offline with injected fetch and fixed clocks. Add regression cases
for scoring thresholds, malformed inputs and source conflicts. Verify changed
templates separately with their own dependencies and scripts.

## Result and evidence rules

- Preserve Draft 2020-12 compatibility with
  `skills/purescan-engine/assets/result-schema.json`. Validate generated results
  as well as the sample. Keep required bilingual fields and nonempty provenance.
- Keep safety and confidence deterministic integers in [0, 100]. Start safety
  at 100, itemize deductions with their sources, deduplicate by canonical ID
  and enforce the lowest applicable ceiling (critical 35, high 55).
  Follow the rubric for tiers, leave-on cosmetics (1.2x) and exposed packaging (1.5x).
- Never fabricate toxicology, ingredients, nutrients, serving sizes or sources.
  Preserve unknowns as null where allowed, lower confidence and request evidence.
  Unknown risk is not proof of safety. Distinguish estimates from verified data.
- Verify DB and live evidence before scoring. Preserve conflicts and attribution.
  Keep per-100g and per-serving units distinct. Audit calories against macros.
  Use versioned local EFSA data from Zenodo and disclose sample coverage.
- Use English for README.md, code, comments, CLI and default UI
  (`defaultLocale: 'en'`). Keep Arabic (`ar`) an optional reference locale.
  Use locale dictionaries, logical spacing and RTL-aware direction. Preserve
  original display text when normalizing lookup keys.

## Trust boundaries

- Enforce enabled inputs and categories. Validate GTIN length and checksum,
  enums, finite numeric ranges, string lengths and upstream response shapes.
- Next.js routes must bound request bytes before JSON parsing, validate by mode,
  rate-limit expensive calls and return sanitized errors. Keep secrets server-only.
- Use trusted HTTPS origins, encode path segments and query values, and reject
  unsafe redirects. Never accept a request-supplied upstream URL or file path.
- Bound response sizes, deadlines, retries, concurrency and cache memory.
  Honor upstream quotas and Retry-After. Send an identifying OFF/OBF User-Agent.
  Disable unavailable keyed services gracefully. Never log keys or raw labels.
