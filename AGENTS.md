# Project notes

## Repository

- GitHub remote: `https://github.com/joeldevotta/HalfBaked.git` (origin)
- Local branch: `main` (renamed from `master`, history preserved)
- Upstream `main` contains only "Initial commit" + "Delete README.md" and an
  **empty tree**. It has no shared history with our 2 commits, so the first push
  needs `git pull --allow-unrelated-histories` (or a `--force-with-lease` if you
  deliberately want to replace the empty upstream). Never force push casually.
- This sandbox has **no** GitHub credentials: no `gh` CLI, no token env vars, no
  SSH keys, no credential helper. Pushes must be authenticated by the user.

## Running

- `./dev.sh` starts the FastAPI sidecar then serves the built SPA via `serve.py`
  on `$PORT` (3000), proxying `/api` to :8000.
- The Vite+ dev server in this sandbox mis-detects ports as occupied, so we
  serve a production build instead. `dev.sh` rebuilds when source is newer.
- Python env lives outside the tree at `/tmp/hb-runtime/venv` (a venv exceeds the
  workspace file budget and is wiped between sessions — recreate it if missing).

## Testing

- `backend/scripts/test_api.py` — 19 end-to-end API checks (happy path, every
  hostile archive, filters, redaction, delete). Writes `test-results/junit.xml`.
- `backend/scripts/make_fixtures.py` — regenerates `backend/fixtures/*.zip`,
  including the deliberately vulnerable `vuln.zip` and hostile archives.

## Security invariants

- Uploaded code is never executed; scanners receive paths, not shells.
- Extraction rejects traversal, absolute/backslash paths, symlinks, nested
  archives, zip bombs, oversize entries; temp dirs always removed.
- Secret values are redacted in snippets and in Gitleaks output.
