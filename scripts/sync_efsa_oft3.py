#!/usr/bin/env python3
"""
EFSA OpenFoodTox 3.0 ETL Pipeline for PureScan Engine.

Downloads the official OpenFoodTox 3.0 export repository (.xlsx) from Zenodo
(DOI: 10.5281/zenodo.19388272, published April 2026) and converts it into a
compact, CAS-indexed JSON rulepack at `data/rulepacks/efsa-oft3-index.json`.

Usage:
  python3 scripts/sync_efsa_oft3.py                 # Download & build full index
  python3 scripts/sync_efsa_oft3.py --dry-run       # Check Zenodo metadata only
  python3 scripts/sync_efsa_oft3.py --local-xlsx path/to/OFT3.0.xlsx
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import sys
import urllib.request
from typing import Any

import openpyxl

ZENODO_RECORD_ID = "19388272"
ZENODO_API_URL = f"https://zenodo.org/api/records/{ZENODO_RECORD_ID}"
USER_AGENT = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
OUT_FILE = ROOT / "data" / "rulepacks" / "efsa-oft3-index.json"


def fetch_zenodo_metadata() -> dict[str, Any]:
    req = urllib.request.Request(ZENODO_API_URL, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def find_xlsx_file(metadata: dict[str, Any]) -> tuple[str, str, int]:
    for f in metadata.get("files", []):
        key = str(f.get("key", ""))
        if key.lower().endswith(".xlsx"):
            return key, f["links"]["self"], int(f.get("size", 0))
    raise RuntimeError("No .xlsx export found in Zenodo record 19388272")


def download_file(url: str, dest: pathlib.Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as resp, dest.open("wb") as out:
        while True:
            chunk = resp.read(1024 * 256)
            if not chunk:
                break
            out.write(chunk)


def _normalize_header(h: Any) -> str:
    return str(h or "").strip().lower().replace(" ", "_")


def parse_oft3_xlsx(xlsx_path: pathlib.Path) -> dict[str, dict[str, Any]]:
    wb = openpyxl.load_workbook(xlsx_path, read_only=True, data_only=True)
    by_cas: dict[str, dict[str, Any]] = {}

    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        rows = ws.iter_rows(values_only=True)
        try:
            headers = [_normalize_header(c) for c in next(rows)]
        except StopIteration:
            continue

        cas_idx = next((i for i, h in enumerate(headers) if "cas" in h), None)
        if cas_idx is None:
            continue

        name_idx = next((i for i, h in enumerate(headers) if "substance" in h or "name" in h), None)
        ec_idx = next((i for i, h in enumerate(headers) if h in ("ec_number", "ecnumber", "ec_no")), None)
        val_idx = next((i for i, h in enumerate(headers) if "value" in h and "unit" not in h), None)
        type_idx = next((i for i, h in enumerate(headers) if "assessment" in h or "type" in h), None)

        for row in rows:
            if cas_idx >= len(row):
                continue
            cas = str(row[cas_idx] or "").strip()
            if not cas or cas.lower() in ("none", "n/a", "not applicable"):
                continue

            entry = by_cas.setdefault(
                cas,
                {
                    "substance_name": str(row[name_idx]).strip() if name_idx is not None and name_idx < len(row) and row[name_idx] else cas,
                    "cas_rn": cas,
                    "ec_number": str(row[ec_idx]).strip() if ec_idx is not None and ec_idx < len(row) and row[ec_idx] else None,
                    "ref_value_type": None,
                    "ref_value_mg_kg_bw_day": None,
                    "sheets_seen": [],
                },
            )
            if sheet_name not in entry["sheets_seen"]:
                entry["sheets_seen"].append(sheet_name)
            if type_idx is not None and type_idx < len(row) and row[type_idx] and not entry["ref_value_type"]:
                entry["ref_value_type"] = str(row[type_idx]).strip()
            if val_idx is not None and val_idx < len(row) and isinstance(row[val_idx], (int, float)):
                if entry["ref_value_mg_kg_bw_day"] is None:
                    entry["ref_value_mg_kg_bw_day"] = float(row[val_idx])

    wb.close()
    return by_cas


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync EFSA OpenFoodTox 3.0 to local JSON rulepack")
    parser.add_argument("--dry-run", action="store_true", help="Inspect Zenodo metadata without downloading")
    parser.add_argument("--local-xlsx", type=pathlib.Path, help="Parse an already-downloaded OFT 3.0 .xlsx file")
    args = parser.parse_args()

    if args.local_xlsx:
        xlsx_path = args.local_xlsx
        if not xlsx_path.is_file():
            print(f"[ERROR] Local file not found: {xlsx_path}", file=sys.stderr)
            return 1
    else:
        meta = fetch_zenodo_metadata()
        filename, url, size = find_xlsx_file(meta)
        print(f"[INFO] Zenodo Record {ZENODO_RECORD_ID}: {meta.get('metadata', {}).get('title')}")
        print(f"[INFO] Export file: {filename} ({size / 1e6:.2f} MB)")
        if args.dry_run:
            print("[PASS] Dry-run succeeded.")
            return 0
        xlsx_path = RAW_DIR / filename
        if not xlsx_path.is_file():
            print(f"[INFO] Downloading {filename} ...")
            download_file(url, xlsx_path)

    print(f"[INFO] Parsing {xlsx_path} ...")
    by_cas = parse_oft3_xlsx(xlsx_path)
    payload = {
        "schema_version": "1.0.0",
        "source": f"EFSA OpenFoodTox 3.0 (Zenodo 10.5281/zenodo.{ZENODO_RECORD_ID})",
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "is_sample_subset": False,
        "substance_count": len(by_cas),
        "by_cas": by_cas,
    }
    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUT_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[PASS] Wrote {len(by_cas)} CAS substances to {OUT_FILE}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
