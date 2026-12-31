#!/usr/bin/env bash
set -euo pipefail

echo "=== PureScan Engine — Phase 0 Toolchain & Skills Setup ==="

# 1. Install external Agent Skills via skills CLI (works for Claude Code, Codex, Cursor, Gemini CLI)
if command -v npx >/dev/null 2>&1; then
  echo "[1/3] Installing Vercel React & React Native Agent Skills..."
  npx -y skills add vercel-labs/agent-skills@react-best-practices -y || true
  npx -y skills add vercel-labs/agent-skills@react-native-skills -y || true
else
  echo "[WARN] npx not found; install Node.js 20+ to use npx skills add."
fi

# 2. Verify Python ETL dependencies for EFSA OpenFoodTox 3.0 & Schema validation
if command -v python3 >/dev/null 2>&1; then
  echo "[2/3] Checking Python dependencies (openpyxl, requests, jsonschema)..."
  python3 -c "import openpyxl, requests, jsonschema; print('Python ETL deps OK')" 2>/dev/null \
    || pip install --user openpyxl requests jsonschema
else
  echo "[WARN] python3 not found; install Python 3.11+ for EFSA OpenFoodTox ETL scripts."
fi

# 3. Verify GitHub CLI authentication
if command -v gh >/dev/null 2>&1; then
  echo "[3/3] Checking GitHub CLI status..."
  gh auth status || echo "[INFO] Run 'gh auth login' to connect your GitHub account."
else
  echo "[INFO] Install GitHub CLI (gh) or connect .mcp.json in your AI IDE."
fi

echo "=== Phase 0 Setup Complete ==="
