#!/usr/bin/env python3
"""Phase 1 Automated Quality Gate for purescan-engine."""

import json
import pathlib
import sys
import jsonschema
from jsonschema import Draft202012Validator

ROOT = pathlib.Path(__file__).resolve().parent.parent

REQUIRED_FILES = [
    "README.md",
    "README.ar.md",
    "LICENSE",
    "CONTRIBUTING.md",
    ".gitignore",
    ".mcp.json",
    "purescan.config.example.ts",
    "scripts/setup-mcp.sh",
    "skills/purescan-engine/SKILL.md",
    "skills/purescan-engine/references/scoring-rubric.md",
    "skills/purescan-engine/references/api-contracts.md",
    "skills/purescan-engine/references/verification-layer.md",
    "skills/purescan-engine/references/arabic-rtl-guide.md",
    "skills/purescan-engine/assets/result-schema.json",
    "skills/purescan-engine/assets/sample-result.json",
]


def main() -> int:
    errors: list[str] = []

    # 1. Required files presence
    for rel in REQUIRED_FILES:
        if not (ROOT / rel).is_file():
            errors.append(f"Missing required file: {rel}")

    if errors:
        for err in errors:
            print(f"[FAIL] {err}")
        return 1

    # 2. Validate .mcp.json syntax
    try:
        mcp = json.loads((ROOT / ".mcp.json").read_text(encoding="utf-8"))
        assert "mcpServers" in mcp and len(mcp["mcpServers"]) >= 5
    except Exception as exc:
        errors.append(f"Invalid .mcp.json: {exc}")

    # 3. Validate JSON Schema Draft 2020-12 & sample fixture
    schema = json.loads(
        (ROOT / "skills/purescan-engine/assets/result-schema.json").read_text(
            encoding="utf-8"
        )
    )
    sample = json.loads(
        (ROOT / "skills/purescan-engine/assets/sample-result.json").read_text(
            encoding="utf-8"
        )
    )
    try:
        Draft202012Validator.check_schema(schema)
        Draft202012Validator(schema).validate(sample)
    except jsonschema.ValidationError as exc:
        errors.append(f"Sample fixture failed schema validation: {exc.message}")
    except jsonschema.SchemaError as exc:
        errors.append(f"Schema itself is invalid: {exc.message}")

    # 4. Validate SKILL.md compliance
    skill_text = (ROOT / "skills/purescan-engine/SKILL.md").read_text(encoding="utf-8")
    lines = skill_text.splitlines()
    if not skill_text.startswith("---\nname: purescan-engine\n"):
        errors.append("SKILL.md missing valid frontmatter with name: purescan-engine")
    if len(lines) > 500:
        errors.append(f"SKILL.md exceeds 500-line limit ({len(lines)} lines)")
    if "\u2014" in skill_text or "\u2013" in skill_text:
        errors.append("SKILL.md contains em-dash or en-dash (use hyphens/periods)")

    # 5. Arithmetic sanity check on sample fixture deductions
    deduction_sum = sum(d["points"] for d in sample["toxicity"]["deductions"])
    expected_score = max(0, min(100, 100 + deduction_sum))
    if sample["toxicity"]["score"] != expected_score:
        errors.append(
            f"Sample score mismatch: got {sample['toxicity']['score']}, expected {expected_score}"
        )

    if errors:
        for err in errors:
            print(f"[FAIL] {err}")
        return 1

    print(
        f"[PASS] Phase 1 validation succeeded! ({len(REQUIRED_FILES)} files verified, "
        f"SKILL.md={len(lines)} lines, JSON Schema Draft 2020-12 valid, sample score={expected_score}/100)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
