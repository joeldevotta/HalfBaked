#!/usr/bin/env bash
# Start the API with a writable cache dir for Semgrep/Gitleaks.
#
# The Python env lives outside the project tree (a venv is thousands of files).
# Bootstrap once:
#   uv venv /tmp/hb-runtime/venv --python 3.12
#   VIRTUAL_ENV=/tmp/hb-runtime/venv uv pip install -r backend/requirements.txt
set -euo pipefail
cd "$(dirname "$0")/.."

VENV="${HALFBAKED_VENV:-/tmp/hb-runtime/venv}"
export PATH="$VENV/bin:$PATH"
export XDG_CACHE_HOME="${XDG_CACHE_HOME:-/tmp/hb-cache}"
export XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-/tmp/hb-config}"
export XDG_DATA_HOME="${XDG_DATA_HOME:-/tmp/hb-data}"
mkdir -p "$XDG_CACHE_HOME" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME"

if [ ! -x "$VENV/bin/python" ]; then
  echo "No Python environment at $VENV. Create one first:"
  echo "  uv venv $VENV --python 3.12"
  echo "  VIRTUAL_ENV=$VENV uv pip install -r backend/requirements.txt"
  exit 1
fi
[ -x "$VENV/bin/gitleaks" ] || echo "note: gitleaks missing — scans will use the labelled fallback."

exec "$VENV/bin/python" -m uvicorn backend.app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
