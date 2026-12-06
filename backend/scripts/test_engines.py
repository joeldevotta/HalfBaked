#!/usr/bin/env python3
"""Unit tests for the scan-engine layer (no server, no network required).

Run: python3 backend/scripts/test_engines.py

Covers the things that actually broke in production:
  * binary discovery, including Windows suffix/Scripts handling (run here on
    Linux by driving the platform switch directly)
  * the child environment keeps the variables Windows needs and never inherits
    a token
  * absolute-path handling for Gitleaks (the "FTL stat" bug)
  * Semgrep's local ruleset loads and detects known-bad patterns offline
  * secret redaction covers prefixed and unquoted assignments
  * fallback is labelled, never passed off as a real engine result
"""

from __future__ import annotations

import importlib
import os
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.app import engines  # noqa: E402

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  — {detail}" if detail else ""))


# fixtures ------------------------------------------------------------------ #

VULN_SRC = '''
import hashlib, subprocess, os
API_TOKEN = "ghp_1234567890abcdefghijklmnopqrstuvwx"
DB_CONNECTION_STRING = "postgres://admin:s3cr3tpass@db.internal:5432/prod"
def run(user):
    subprocess.call("ls " + user, shell=True)
    hashlib.md5(b"x").hexdigest()
    return eval(user)
'''

CLEAN_SRC = '''
def add(a, b):
    return a + b
'''


def write_tree(base: Path, files: dict[str, str]) -> None:
    for rel, content in files.items():
        path = base / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")


# 1. discovery -------------------------------------------------------------- #

def test_discovery() -> None:
    found = engines.find_binary("definitely-not-an-engine-xyz")
    check("unknown binary returns None", found is None, "no false positive from which()")

    search = engines._search_path()
    parts = search.split(os.pathsep)
    venv_bin = str(Path(sys.executable).parent)
    check("venv bin dir is first on PATH", bool(parts) and parts[0] == venv_bin, parts[0] if parts else "empty")
    check("project .engines/bin is searched", any(".engines" in p for p in parts),
          next((p for p in parts if ".engines" in p), "absent"))

    # Windows discovery logic, exercised on any host.
    original = engines.IS_WINDOWS
    try:
        engines.IS_WINDOWS = True
        engines.EXE_SUFFIXES = (".exe", ".cmd", ".bat", "")
        dirs = engines._search_dirs()
        joined = os.pathsep.join(dirs).lower()
        check("windows: venv Scripts dir included", "scripts" in joined, "")
        check("windows: LOCALAPPDATA fallback included",
              "localappdata" in joined or os.environ.get("LOCALAPPDATA") is None,
              "env unset, skipped as designed")
    finally:
        engines.IS_WINDOWS = original
        engines.EXE_SUFFIXES = ("",) if os.name != "nt" else (".exe", ".cmd", ".bat", "")


# 2. environment ------------------------------------------------------------ #

def test_environment() -> None:
    os.environ["HALFBAKED_TEST_LEAK"] = "super-secret-token"
    try:
        env = engines._clean_env()
    finally:
        os.environ.pop("HALFBAKED_TEST_LEAK", None)

    check("env: does not inherit arbitrary variables", "HALFBAKED_TEST_LEAK" not in env)
    check("env: metrics disabled", env.get("SEMGREP_SEND_METRICS") == "off")
    check("env: UTF-8 forced", env.get("PYTHONIOENCODING") == "utf-8")

    if os.name == "nt":
        check("env: windows SYSTEMROOT kept", "SYSTEMROOT" in env)
        check("env: windows PATHEXT kept", "PATHEXT" in env)
        check("env: windows TEMP kept", "TEMP" in env)
    else:
        check("env: unix TMPDIR set", "TMPDIR" in env)
        check("env: HOME is writable cache", Path(env["HOME"]).is_dir())

    # The env builder must produce the same layout on Windows; simulate it.
    original = engines.IS_WINDOWS
    try:
        engines.IS_WINDOWS = True
        sim = engines._clean_env()
        check("env(sim windows): SYSTEMROOT passthrough", "SYSTEMROOT" in sim or os.environ.get("SYSTEMROOT") is None)
        check("env(sim windows): TEMP points at cache", "TEMP" in sim and str(sim["TEMP"]).endswith("tmp"))
        check("env(sim windows): no USERPROFILE leak to real home",
              "USERPROFILE" not in sim or Path(sim["USERPROFILE"]).name == "halfbaked-engine-cache")
    finally:
        engines.IS_WINDOWS = original


# 3. redaction ------------------------------------------------------------- #

def test_redaction() -> None:
    cases = {
        "API_TOKEN=ghp_1234567890abcdefghijklmnopqrstuvwx": "API_TOKEN=REDACTED",
        "DATABASE_URL=postgres://admin:s3cr3t@db:5432/prod": "DATABASE_URL=REDACTED",
        "aws_secret_access_key = wJalrXUtnFEMI/K7MDENG": "aws_secret_access_key = REDACTED",
        'password = "hunter2hunter2"': "password = REDACTED",
    }
    for line, expected in cases.items():
        got = engines.redact_secret_text(line)
        check(f"redact: {line.split('=')[0].split(':')[0][:24]}", got == expected, got)

    untouched = "normal_variable = 42"
    check("redact: ordinary code untouched", engines.redact_secret_text(untouched) == untouched)


# 4. gitleaks -------------------------------------------------------------- #

def test_gitleaks() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp).resolve()
        # A realistic high-entropy token. Plain repeated characters would (correctly)
        # be skipped by Gitleaks' entropy check and give a false negative.
        token = "ghp_1234567890abcdefghijklmnopqrstuvwx"
        write_tree(root, {".env": f"API_TOKEN={token}\n", "app.py": CLEAN_SRC})

        targets = [p for p in root.rglob("*") if p.is_file()]

        # Relative path form: this is what previously failed with
        # "FTL stat <dir>: no such file or directory".
        relative = Path(os.path.relpath(root, Path.cwd()))
        result_rel = engines.run_gitleaks(relative, targets)

        binary = engines.find_binary("gitleaks")
        if not binary:
            check("gitleaks: labelled unavailable when missing",
                  result_rel.mode == "unavailable" and "not found" in result_rel.detail)
            return

        check("gitleaks: runs with a relative root", result_rel.mode == "real", result_rel.detail)
        check("gitleaks: finds the planted token", len(result_rel.findings) >= 1, f"{len(result_rel.findings)} findings")
        if result_rel.findings:
            finding = result_rel.findings[0]
            check("gitleaks: finding attributed to gitleaks", finding["engine"] == "gitleaks")
            check("gitleaks: path is relative", not finding["path"].startswith("/"), finding["path"])
            check("gitleaks: snippet redacted", token not in (finding["snippet"] or ""))


        absolute = engines.run_gitleaks(root, targets)
        check("gitleaks: runs with an absolute root", absolute.mode == "real", absolute.detail)

        argv = engines._gitleaks_argv(binary, "dir", root, root / "r.json")
        check("gitleaks: uses the dir subcommand", "dir" in argv and "detect" not in argv)
        check("gitleaks: source passed absolutely", str(root) in argv)


# 5. semgrep --------------------------------------------------------------- #

def test_semgrep_rules() -> None:
    configs, used_registry = engines.semgrep_configs()
    local_rules = [c for c in configs if c.endswith("halfbaked-core.yml")]
    check("semgrep: bundled ruleset is used", bool(local_rules), local_rules[0] if local_rules else "missing")
    check("semgrep: bundled ruleset exists", all(Path(c).is_file() for c in local_rules))

    if not engines.find_binary("semgrep"):
        check("semgrep: labelled unavailable when missing",
              engines.run_semgrep(Path("."), []).mode == "unavailable")
        return

    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp).resolve()
        write_tree(root, {"vuln.py": VULN_SRC, "clean.py": CLEAN_SRC})
        targets = [p for p in root.rglob("*") if p.is_file()]
        result = engines.run_semgrep(root, targets)

        check("semgrep: runs for real", result.mode == "real", result.detail)
        rules = {f["rule"] for f in result.findings}
        check("semgrep: detects command injection",
              any("command-injection" in r for r in rules), ", ".join(sorted(rules))[:90])
        check("semgrep: detects weak hash", any("weak-hash" in r for r in rules))
        check("semgrep: detects eval", any("eval" in r for r in rules))
        check("semgrep: detects hardcoded credential", any("credential" in r for r in rules))
        check("semgrep: clean file produces no findings",
              not any(f["path"] == "clean.py" for f in result.findings))
        check("semgrep: rule names carry no filesystem path",
              not any("/" in r or ".home." in r for r in rules), ", ".join(sorted(rules))[:90])
        severities = {f["severity"] for f in result.findings}
        check("semgrep: ERROR maps to high", "high" in severities, str(sorted(severities)))
        if result.findings:
            check("semgrep: finding attributed to semgrep", result.findings[0]["engine"] == "semgrep")


# 6. fallback labelling ---------------------------------------------------- #

def test_fallback_labelling() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp).resolve()
        write_tree(root, {"app.py": VULN_SRC})
        targets = [p for p in root.rglob("*") if p.is_file()]

        original = engines.find_binary
        try:
            engines.find_binary = lambda name: None  # simulate nothing installed
            scan = engines.scan_directory(root, targets)
        finally:
            engines.find_binary = original

        check("fallback: mode is 'fallback' when no engine runs", scan["engine_mode"] == "fallback", scan["engine_mode"])
        check("fallback: both engines reported unavailable",
              all(v["mode"] == "unavailable" for k, v in scan["engines"].items() if k in {"semgrep", "gitleaks"}))
        check("fallback: findings are tagged heuristic",
              all(f["engine"] == "heuristic" for f in scan["findings"]) and bool(scan["findings"]),
              f"{len(scan['findings'])} findings")
        check("fallback: warning explains the degradation", bool(scan["warnings"]), "; ".join(scan["warnings"])[:80])


# 7. archive safety (regression guard for the fixtures) --------------------- #

def test_fixture_zip() -> None:
    fixture = ROOT / "backend" / "fixtures" / "vuln.zip"
    if not fixture.is_file():
        check("fixtures: vuln.zip present", False, "missing")
        return
    with zipfile.ZipFile(fixture) as zf:
        names = zf.namelist()
    check("fixtures: vuln.zip is a valid archive", len(names) > 0, f"{len(names)} entries")


def main() -> int:
    print("Engine layer tests\n" + "-" * 60)
    for test in (
        test_discovery,
        test_environment,
        test_redaction,
        test_gitleaks,
        test_semgrep_rules,
        test_fallback_labelling,
        test_fixture_zip,
    ):
        try:
            test()
        except Exception as exc:  # a crashing test is a failing test
            check(f"{test.__name__} raised", False, f"{type(exc).__name__}: {exc}")

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print("-" * 60)
    print(f"{passed}/{total} passed")
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
