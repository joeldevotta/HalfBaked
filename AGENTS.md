# Project notes

## Repository

- GitHub remote: `https://github.com/joeldevotta/HalfBaked.git` (origin)
- Local branch: `main` (renamed from `master`, history preserved)
- The unrelated upstream history ("Initial commit" + "Delete README.md", empty
  tree) was merged in with `--allow-unrelated-histories`; merge commit `c920a74`
  is now the shared head. `main` tracks `origin/main` and no force push was ever
  needed. Never force push casually.
- This sandbox has **no** stored GitHub credentials: no `gh` CLI, no token env
  vars, no SSH keys, no credential helper. Pushes must be authenticated by the
  user per session, and tokens must never be written into `.git/config` or any
  project file.
- Push protection: the deliberately fake Stripe key in the fixtures (see
  `backend/scripts/make_fixtures.py:29`, `backend/scripts/test_api.py:132`,
  `backend/fixtures/src-projects/vuln-app/src/api.py:8`) triggers GitHub secret
  scanning. It was cleared via a one-off unblock waiver for repo `HalfBaked`. If
  a fresh history ever needs pushing, rotate the literal to a runtime-generated
  dummy instead of requesting another waiver.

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
