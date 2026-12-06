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

## Scan engines (Semgrep + Gitleaks)

- **Install/verify:** `python backend/scripts/install_engines.py`. Use
  `--check` to print exactly what `/api/health` will report without changing
  anything. Gitleaks has no pip package, so this script is the *only* supported
  way to get it; it is not a `requirements.txt` dependency.
- Gitleaks is pinned to 8.24.3 per OS/arch (linux x64/arm64, darwin x64/arm64,
  windows x64) and verified against the release's published SHA-256. It installs
  to `.engines/bin/` in the project, which `find_binary` searches first.
- **Semgrep rules are bundled.** Semgrep OSS ships no rules; `p/default` and
  `auto` download them from semgrep.dev at scan time. With no egress that
  download hangs until the timeout and returns nothing, which previously looked
  like "Semgrep unavailable". `backend/rules/semgrep/halfbaked-core.yml` holds
  real Semgrep patterns that run offline, and hosted rules are only added when
  `HALFBAKED_ALLOW_NETWORK_RULES=1`.
- **Windows specifics:** engine discovery adds `.exe`/`.cmd` explicitly,
  `venv\Scripts`, `%LOCALAPPDATA%\Halfbaked\bin`, and `%USERPROFILE%\go\bin`.
  `_clean_env()` passes `SYSTEMROOT`/`SYSTEMDRIVE`/`WINDIR`/`PATHEXT`/`COMSPEC`
  and sets `TEMP`/`TMP` — without them child processes abort before printing
  anything, which is easily mistaken for a missing binary.
- Never trust a green `/api/health`: it reports presence + version only. The
  scan's own `engines` map (`mode: real|fallback|unavailable`) plus the labelled
  `engine="heuristic"` findings are the source of truth.
- If a scan reports `gitleaks: gitleaks produced no report (FTL stat ...)`, the
  cause is a relative path being resolved against a different cwd. Both engines
  are now invoked with absolute binary and source paths.

## Testing

- `backend/scripts/test_api.py` — 19 end-to-end API checks (happy path, every
  hostile archive, filters, redaction, delete). Writes `test-results/junit.xml`.
  Needs a running server: `python backend/scripts/test_api.py http://127.0.0.1:3000`.
- `backend/scripts/test_engines.py` — 42 offline checks for the engine layer:
  discovery (incl. simulated Windows suffix/Scripts logic), child environment,
  secret redaction, the Gitleaks absolute-path/dir-subcommand fix, the bundled
  Semgrep ruleset, and that fallback is always labelled. No server or network.
- `backend/scripts/install_engines.py --check` prints exactly what `/api/health`
  reports; the Settings page shows the same live data.
- `backend/scripts/make_fixtures.py` — regenerates `backend/fixtures/*.zip`,
  including the deliberately vulnerable `vuln.zip` and hostile archives.

## Security invariants

- Uploaded code is never executed; scanners receive paths, not shells.
- Extraction rejects traversal, absolute/backslash paths, symlinks, nested
  archives, zip bombs, oversize entries; temp dirs always removed.
- Secret values are redacted in snippets and in Gitleaks output.
