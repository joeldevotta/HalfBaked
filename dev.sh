#!/usr/bin/env bash
# Dev entrypoint for the preview: start the FastAPI sidecar, then Vite on $PORT.
#
# The Python environment lives outside the project tree on purpose: a venv is
# thousands of files and would blow past the workspace file budget.
set -uo pipefail
cd "$(dirname "$0")"

VENV="${HALFBAKED_VENV:-/tmp/hb-runtime/venv}"
API_PORT="${HALFBAKED_API_PORT:-8000}"
# The host exports PORT=80 for its own proxy; only trust it if it is a usable
# unprivileged dev port. Otherwise bind 3000, which the preview expects.
PORT="${PORT:-3000}"
if [ "$PORT" -lt 1024 ] 2>/dev/null; then
  echo "[halfbaked] note: PORT=$PORT is privileged, using 3000 instead"
  PORT=3000
fi

export PATH="$VENV/bin:$PATH"
export XDG_CACHE_HOME="${XDG_CACHE_HOME:-/tmp/hb-cache}"
export XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-/tmp/hb-config}"
export XDG_DATA_HOME="${XDG_DATA_HOME:-/tmp/hb-data}"
export HALFBAKED_DATA_DIR="${HALFBAKED_DATA_DIR:-$PWD/backend/data}"
export HALFBAKED_API_URL="http://127.0.0.1:$API_PORT"
mkdir -p "$XDG_CACHE_HOME" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$HALFBAKED_DATA_DIR"

if [ ! -x "$VENV/bin/python" ]; then
  echo "[halfbaked] ERROR: no Python env at $VENV" >&2
  echo "[halfbaked] bootstrap: uv venv $VENV --python 3.12 && VIRTUAL_ENV=$VENV uv pip install -r backend/requirements.txt" >&2
  exit 1
fi

# Reuse a healthy API; otherwise reclaim the port from a stale process and
# start a fresh one. Stale sidecars from earlier runs are the main cause of
# "preview won't load" here, so we never block indefinitely on a dead port.
if curl -sf --max-time 1 "http://127.0.0.1:$API_PORT/api/health" >/dev/null 2>&1; then
  echo "[halfbaked] API already healthy on :$API_PORT"
else
  # Kill whatever is squatting on the API port (only uvicorn for this app).
  for pid in $(ps -eo pid=,args= | grep -E "uvicorn backend\.app\.main" | grep -v grep | awk '{print $1}'); do
    kill -9 "$pid" 2>/dev/null && echo "[halfbaked] reclaimed :$API_PORT from stale pid $pid"
  done
  sleep 1

  echo "[halfbaked] starting API on :$API_PORT"
  "$VENV/bin/python" -m uvicorn backend.app.main:app \
    --host 127.0.0.1 --port "$API_PORT" > /tmp/halfbaked-api.log 2>&1 &
  API_PID=$!
  trap 'kill "$API_PID" 2>/dev/null' EXIT INT TERM
  for _ in $(seq 1 60); do
    curl -sf --max-time 1 "http://127.0.0.1:$API_PORT/api/health" >/dev/null 2>&1 && break
    sleep 0.5
  done
  if ! curl -sf --max-time 1 "http://127.0.0.1:$API_PORT/api/health" >/dev/null 2>&1; then
    echo "[halfbaked] ERROR: API failed to start — see /tmp/halfbaked-api.log" >&2
    tail -20 /tmp/halfbaked-api.log >&2
    exit 1
  fi
  echo "[halfbaked] API ready"
fi

# Same for the Vite port: clear any orphaned dev server before binding.
for pid in $(ps -eo pid=,args= | grep -E "vp dev|vite --port" | grep -v grep | awk '{print $1}'); do
  kill -9 "$pid" 2>/dev/null && echo "[halfbaked] reclaimed :$PORT from stale pid $pid"
done
sleep 1

# The app is served from a production build by a small static+proxy server.
# (The local Vite dev server mis-detects ports as occupied and walks up from the
# requested one, so it never binds $PORT in this environment.)
#
# Rebuild automatically when any source file is newer than the build, so edits
# show up without needing a manual flag. Set HALFBAKED_REBUILD=1 to force it.
needs_build=0
if [ ! -f dist/index.html ]; then
  needs_build=1
elif [ -n "${HALFBAKED_REBUILD:-}" ]; then
  needs_build=1
elif [ -n "$(find src public index.html vite.config.ts -newer dist/index.html -print -quit 2>/dev/null)" ]; then
  needs_build=1
fi

if [ "$needs_build" = "1" ]; then
  echo "[halfbaked] building frontend (source changed)"
  bun run build > /tmp/halfbaked-build.log 2>&1 || {
    echo "[halfbaked] ERROR: build failed — see /tmp/halfbaked-build.log" >&2
    tail -20 /tmp/halfbaked-build.log >&2
    exit 1
  }
fi

echo "[halfbaked] serving on :$PORT"
exec "$VENV/bin/python" serve.py
