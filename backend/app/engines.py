"""Scan engines.

Real integrations
-----------------
* Semgrep  — static analysis, JSON output parsed into findings.
* Gitleaks — secret detection, JSON output parsed into findings.

Both are invoked as subprocesses with:

  * ``shell=False`` and an argv list (no shell injection surface)
  * a hard wall-clock timeout
  * a scrubbed environment (no inherited API tokens)
  * output written to a temp file, never echoing matched secrets into logs

Fallback
--------
If a binary is missing, or the ruleset cannot be fetched, the engine reports
``mode="fallback"`` and runs a small, deterministic *heuristic* pass over the
same files. Findings produced that way are tagged ``engine="heuristic"`` (never
``semgrep``/``gitleaks``) and the scan is marked degraded so the UI can say so.
The fallback never claims to be a real Semgrep or Gitleaks result.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .config import settings

SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}


@dataclass
class EngineResult:
    name: str
    mode: str  # "real" | "fallback" | "unavailable"
    findings: list[dict[str, Any]] = field(default_factory=list)
    version: str | None = None
    detail: str = ""
    duration_ms: int = 0


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #

IS_WINDOWS = os.name == "nt"
EXE_SUFFIXES = (".exe", ".cmd", ".bat", "") if IS_WINDOWS else ("",)


def _search_dirs() -> list[str]:
    """Directories to search for engine binaries, in priority order.

    Cross-platform notes:

    * The interpreter's own scripts directory is first, so a Semgrep installed
      into the running virtualenv is found even when the process was started
      without activating it (common under service managers). On Windows that is
      ``venv/Scripts``, not ``venv/bin``, so both are considered.
    * ``HALFBAKED_ENGINE_DIR`` lets an operator point at a vendored binary
      directory (used by ``backend/scripts/install_engines.py``).
    * ``%LOCALAPPDATA%\\Halfbaked\\bin`` covers the Windows per-user install,
      human-installed ``%USERPROFILE%\\go\\bin`` (``go install gitleaks``), and
      the usual package-manager locations.
    """
    dirs: list[str] = []

    explicit = os.environ.get("HALFBAKED_ENGINE_DIR", "").strip()
    if explicit:
        dirs.append(explicit)

    if sys.executable:
        # Do NOT resolve(): a venv's python is a symlink to the base interpreter,
        # and resolving it would point at the base install and lose the venv's
        # own scripts directory (where pip installs semgrep).
        exe_dir = Path(sys.executable).parent
        dirs.extend([str(exe_dir), str(exe_dir / "Scripts")])
        if sys.prefix and sys.prefix != getattr(sys, "base_prefix", sys.prefix):
            prefix = Path(sys.prefix)
            dirs.extend([str(prefix / "bin"), str(prefix / "Scripts")])
        dirs.append(str(exe_dir.parent / "bin"))

    dirs.append(str(Path(__file__).resolve().parents[2] / ".engines" / "bin"))

    if IS_WINDOWS:
        local = os.environ.get("LOCALAPPDATA")
        profile = os.environ.get("USERPROFILE")
        if local:
            dirs.append(str(Path(local) / "Halfbaked" / "bin"))
        if profile:
            dirs.append(str(Path(profile) / "go" / "bin"))
            dirs.append(str(Path(profile) / ".local" / "bin"))
    else:
        home = Path.home()
        dirs.extend([str(home / ".local" / "bin"), str(home / ".local" / "share" / "halfbaked" / "bin")])
        dirs.extend(["/usr/local/bin", "/usr/bin", "/bin", "/opt/homebrew/bin", "/snap/bin"])

    for entry in os.environ.get("PATH", "").split(os.pathsep):
        if entry.strip():
            dirs.append(entry.strip())

    seen: set[str] = set()
    ordered: list[str] = []
    for d in dirs:
        key = os.path.normcase(os.path.normpath(d))
        if key not in seen:
            seen.add(key)
            ordered.append(d)
    return ordered


def _search_path() -> str:
    """PATH used both for finding engines and for running them."""
    return os.pathsep.join(_search_dirs())


def find_binary(name: str) -> str | None:
    """Locate an engine binary using the same PATH the subprocess will see.

    Checks explicit names first (``gitleaks.exe`` on Windows) because
    ``shutil.which`` needs ``PATHEXT`` to do that itself, and we deliberately do
    not inherit the parent's environment.
    """
    path = _search_path()
    for suffix in EXE_SUFFIXES:
        found = shutil.which(f"{name}{suffix}", path=path)
        if found:
            return found
    return None


def _clean_env() -> dict[str, str]:
    """Minimal environment: no inherited secrets, writable caches only.

    Windows needs ``SYSTEMROOT`` for the loader to resolve DLLs and ``TEMP`` for
    anything that calls ``GetTempPath``; omitting them makes child processes
    fail in ways that look like a missing binary. API tokens are never copied.
    """
    cache = Path(tempfile.gettempdir()) / "halfbaked-engine-cache"
    cache.mkdir(parents=True, exist_ok=True)
    for key in ("cache", "config", "data", "tmp"):
        (cache / key).mkdir(parents=True, exist_ok=True)

    env = {
        "PATH": _search_path(),
        "SEMGREP_SEND_METRICS": "off",
        "SEMGREP_ENABLE_VERSION_CHECK": "0",
        "PYTHONIOENCODING": "utf-8",
        "PYTHONDONTWRITEBYTECODE": "1",
        "NO_COLOR": "1",
        "TERM": "dumb",
    }

    if IS_WINDOWS:
        # Required by the Windows loader / CRT; without these a child process can
        # abort before printing anything.
        for key in ("SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "PATHEXT", "COMSPEC",
                    "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE"):
            value = os.environ.get(key)
            if value:
                env[key] = value
        env.update({
            "HOME": str(cache),
            "USERPROFILE": str(cache),
            "APPDATA": str(cache / "config"),
            "LOCALAPPDATA": str(cache / "data"),
            "TEMP": str(cache / "tmp"),
            "TMP": str(cache / "tmp"),
        })
    else:
        env.update({
            "HOME": str(cache),
            "XDG_CACHE_HOME": str(cache / "cache"),
            "XDG_CONFIG_HOME": str(cache / "config"),
            "XDG_DATA_HOME": str(cache / "data"),
            "TMPDIR": str(cache / "tmp"),
            "LANG": "C.UTF-8",
        })
    return env


def _run(argv: list[str], timeout: int, cwd: Path) -> tuple[int, str, str]:
    try:
        proc = subprocess.run(
            argv,
            cwd=str(cwd),
            env=_clean_env(),
            capture_output=True,
            text=True,
            timeout=timeout,
            shell=False,
            check=False,
        )
        return proc.returncode, proc.stdout, proc.stderr
    except subprocess.TimeoutExpired:
        return -9, "", f"timed out after {timeout}s"
    except FileNotFoundError:
        return -2, "", "binary not found"
    except OSError as exc:
        return -3, "", f"could not start process: {exc.__class__.__name__}"


def _severity(raw: str | None) -> str:
    """Map a Semgrep severity onto our scale.

    Semgrep reports ERROR/WARNING/INFO (not HIGH/MEDIUM). Treating ERROR as high
    (rather than defaulting everything to medium) is what makes the severity
    filter and the score behave like the rule authors intended.
    """
    value = (raw or "").strip().upper()
    return {
        "CRITICAL": "critical",
        "ERROR": "high",
        "HIGH": "high",
        "WARNING": "medium",
        "MEDIUM": "medium",
        "LOW": "low",
        "INFO": "info",
    }.get(value, "medium")


_SECRET_VALUE = re.compile(r"([\"'])([^\"'\s]{12,})([\"'])")
# `\b` cannot match before TOKEN in API_TOKEN (underscore is a word char), which
# let prefixed names like GITHUB_TOKEN=... through unredacted. Match the keyword
# as an identifier suffix instead, and cover connection strings/DSNs.
_SECRET_ASSIGN = re.compile(
    r"(?i)([A-Za-z0-9_.\-]*(?:api[_-]?key|apikey|secret|token|passwd|password|pwd|"
    r"access[_-]?key|private[_-]?key|authorization|bearer|[_-]key|"
    r"url|dsn|conn(?:ection)?[_-]?string))"
    r"(\s*[:=]\s*)(\S.*)$"
)


def redact_secret_text(line: str) -> str:
    """Mask credential-looking values before a line is shown to a user.

    Users need to see *which* line and variable leaked; they do not need the
    secret echoed back into a web page, a report download, or a log.
    """
    line = _SECRET_VALUE.sub(lambda m: f"{m.group(1)}{m.group(2)[:4]}…REDACTED…{m.group(3)}", line)
    line = _SECRET_ASSIGN.sub(lambda m: f"{m.group(1)}{m.group(2)}REDACTED", line)
    return line


def _read_snippet(root: Path, rel: str, line: int, radius: int = 2, redact: bool = False) -> str | None:
    """Read a few lines of context. Secret values are masked when redact=True."""
    try:
        target = (root / rel).resolve()
        target.relative_to(root.resolve())
        with open(target, "r", encoding="utf-8", errors="replace") as fh:
            lines = fh.readlines()
    except (OSError, ValueError):
        return None
    start = max(0, line - 1 - radius)
    end = min(len(lines), line + radius)
    out = []
    for i in range(start, end):
        text = lines[i].rstrip("\n")[:240]
        if redact:
            text = redact_secret_text(text)
        out.append(f"{i + 1:>4} │ {text}")
    return "\n".join(out)


def _rel(path: str | Path, root: Path) -> str:
    """Normalise an engine-reported path to be relative to ``root``.

    Engines are inconsistent: Gitleaks emits absolute paths, Semgrep emits paths
    relative to its cwd. A relative path must be resolved against ``root`` (not
    the server's working directory) or the project directory gets lost.
    Absolute temp paths must never reach the client, so fall back to the
    basename rather than leaking the server filesystem layout.
    """
    root = root.resolve()
    p = Path(path)
    candidates = [p] if p.is_absolute() else [root / p, p]
    for candidate in candidates:
        try:
            return candidate.resolve().relative_to(root).as_posix()
        except (ValueError, OSError):
            continue
    return p.name


# --------------------------------------------------------------------------- #
# Gitleaks
# --------------------------------------------------------------------------- #

_GITLEAKS_EXPLAIN = {
    "generic-api-key": (
        "A credential-looking string is committed in source. Anyone with read access to the "
        "repository or build artifact can reuse it to call the upstream service.",
        "Move the value to an environment variable or secret manager, rotate the exposed key, "
        "and purge it from git history.",
    ),
    "private-key": (
        "A private key is stored in the repository. This grants direct authentication as the "
        "key's owner.",
        "Revoke the key, generate a replacement stored outside the repo, and remove the file "
        "from version control.",
    ),
    "aws-access-token": (
        "Long-lived AWS credentials are embedded in source, giving anyone who finds them the "
        "same access as the token.",
        "Deactivate the key in IAM, issue short-lived credentials, and load them from the "
        "environment or an instance role.",
    ),
}

_GITLEAKS_DEFAULT = (
    "Gitleaks matched a high-entropy string or a known credential format in this file. "
    "Secrets in source are readable by anyone with repository access and often persist in "
    "git history after deletion.",
    "Treat the value as compromised: rotate it, load it from an environment variable or "
    "secret manager, add the file to .gitignore, and rewrite history if it was pushed.",
)


SEMGREP_RULES_DIR = Path(__file__).resolve().parents[1] / "rules" / "semgrep"


def semgrep_configs() -> tuple[list[str], bool]:
    """Resolve the ``--config`` list Semgrep should run.

    Semgrep OSS bundles no rules: ``p/default`` and ``auto`` both download from
    semgrep.dev at scan time. On a machine without egress that download stalls
    until the timeout and returns nothing, which is why scans used to fall back
    even though Semgrep itself was installed and working.

    So the repo's own rules always run first (they are real Semgrep patterns and
    need no network), and the hosted ruleset is only added when the operator has
    explicitly allowed network rules. Returns ``(configs, used_registry)``.
    """
    configs: list[str] = []
    if SEMGREP_RULES_DIR.is_dir():
        for path in sorted(SEMGREP_RULES_DIR.glob("*.yml")):
            configs.append(str(path))

    used_registry = False
    if settings.allow_network_rules:
        registry = settings.semgrep_config.strip()
        if registry and registry not in {"auto", "p/default"}:
            configs.append(registry)
        elif registry:
            configs.append(registry)
        used_registry = True

    if not configs:
        # Last resort: let Semgrep try its registry so a custom deployment with
        # no bundled rules still has a path.
        configs.append(settings.semgrep_config)
        used_registry = True
    return configs, used_registry


def _gitleaks_argv(binary: str, command: str, source: Path, report: Path) -> list[str]:
    """Build a Gitleaks argv for either the ``dir`` or legacy ``detect`` command.

    Gitleaks 8.19 renamed the filesystem scan from ``detect`` (which now only
    walks git history) to ``dir``. Both are supported here so an older binary
    installed on a user's machine keeps working.
    """
    argv = [binary, command]
    if command == "detect":
        argv += ["--source", str(source), "--no-git"]
    else:
        argv += [str(source)]
    argv += [
        "--report-format", "json",
        "--report-path", str(report),
        "--exit-code", "0",
        "--log-level", "error",
        "--redact",          # keep secrets out of the report and logs
        "--max-target-megabytes", "5",
        "--no-banner",
    ]
    return argv


def run_gitleaks(root: Path, targets: list[Path]) -> EngineResult:
    binary = find_binary("gitleaks")
    if not binary:
        return EngineResult("gitleaks", "unavailable", detail="gitleaks binary not found on PATH")

    # Always hand child processes absolute paths. Gitleaks resolves --source and
    # the positional path against its own cwd, so a relative root combined with
    # cwd=root made it look for root/root and fail with
    # "FTL stat <dir>: no such file or directory".
    binary = str(Path(binary).absolute())
    source = Path(root).absolute()

    try:
        version = subprocess.run(
            [binary, "version"], capture_output=True, text=True, timeout=15, env=_clean_env(), check=False
        ).stdout.strip().splitlines()
        version_str = next((v for v in version if v.strip()), None)
    except (subprocess.SubprocessError, OSError):
        version_str = None

    workdir = Path(tempfile.mkdtemp(prefix="hb-gitleaks-"))
    report = workdir / "report.json"
    code, _, stderr = _run(_gitleaks_argv(binary, "dir", source, report), settings.gitleaks_timeout_seconds, source)

    # Older Gitleaks builds have no `dir` command; retry with `detect`.
    if not report.exists() and code not in (-9, -2, -3) and "unknown command" in stderr.lower():
        code, _, stderr = _run(
            _gitleaks_argv(binary, "detect", source, report), settings.gitleaks_timeout_seconds, source
        )

    if code == -9:
        shutil.rmtree(workdir, ignore_errors=True)
        return EngineResult("gitleaks", "unavailable", version=version_str, detail="gitleaks timed out")
    if not report.exists():
        shutil.rmtree(workdir, ignore_errors=True)
        return EngineResult(
            "gitleaks", "unavailable", version=version_str,
            detail=f"gitleaks produced no report ({stderr.strip()[:160] or 'unknown error'})",
        )

    try:
        raw = json.loads(report.read_text(encoding="utf-8") or "[]")
    except (OSError, json.JSONDecodeError):
        shutil.rmtree(workdir, ignore_errors=True)
        return EngineResult("gitleaks", "unavailable", version=version_str, detail="gitleaks report was unreadable")

    findings: list[dict[str, Any]] = []
    for item in raw:
        raw_path = str(item.get("File", ""))
        if not raw_path:
            continue
        rel = _rel(raw_path, root)
        if not rel or rel.startswith("/"):
            continue
        rule = str(item.get("RuleID") or "secret")
        explain, fix = _GITLEAKS_EXPLAIN.get(rule, _GITLEAKS_DEFAULT)
        findings.append(
            {
                "rule": f"gitleaks.{rule}",
                "title": (item.get("Description") or f"Exposed secret: {rule}").split(".")[0][:120],
                "severity": "critical",
                "category": "Secrets",
                "path": rel,
                "line": int(item.get("StartLine") or 1),
                "end_line": int(item.get("EndLine") or item.get("StartLine") or 1),
                "explanation": explain,
                "fix": fix,
                "snippet": _read_snippet(root, rel, int(item.get("StartLine") or 1), redact=True),
                "engine": "gitleaks",
                "cwe": "CWE-798",
                "confidence": "high",
            }
        )

    shutil.rmtree(workdir, ignore_errors=True)
    return EngineResult("gitleaks", "real", findings=findings, version=version_str, detail=f"{len(findings)} findings")


# --------------------------------------------------------------------------- #
# Semgrep
# --------------------------------------------------------------------------- #

_CATEGORY_HINTS = [
    (r"inject|sqli|sql|command|xss|\.innerhtml|eval|deserial|xxe|ssrf|traversal", "Injection"),
    (r"secret|key|token|password|credential|entropy", "Secrets"),
    (r"auth|csrf|session|jwt|permission|access-control|idor", "Auth"),
    (r"crypto|tls|ssl|hash|random", "Crypto"),
    (r"requirement|package|dependency|lockfile|outdated|vulnerab", "Dependencies"),
    (r"config|docker|k8s|terraform|network", "Configuration"),
]

_SEMGREP_TITLES = {
    "sql": ("SQL injection via string concatenation",
            "User-controlled input is concatenated into a SQL statement. An attacker can alter "
            "the query to read or modify rows they should not reach.",
            "Use parameterised queries (`cursor.execute(sql, params)`) or an ORM that binds values."),
    "innerhtml": ("Unsafe HTML injection",
                  "Untrusted content is written into the DOM as HTML, allowing script injection.",
                  "Use textContent, or sanitise with a maintained library such as DOMPurify before assignment."),
    "eval": ("Dynamic code execution",
             "Code is executed from a string. If any part is attacker-influenced this is remote code execution.",
             "Remove eval; parse data with JSON or dispatch on an explicit allowlist of operations."),
    "os.system": ("Shell command injection",
                  "A command string is built with untrusted input and passed to a shell.",
                  "Use subprocess with an argv list and shell=False; validate every argument."),
    "command": ("Shell command construction",
                "A shell command is assembled from dynamic input, which allows argument injection.",
                "Pass an argv list instead of a shell string and reject unexpected arguments."),
    "hardcoded": ("Hardcoded credential",
                  "A credential literal is embedded in source, so it ships with the code.",
                  "Load the value from an environment variable or secret manager and rotate the exposed one."),
    "tls": ("Disabled transport verification",
            "Certificate or hostname verification is turned off, enabling interception.",
            "Re-enable verification (for example `verify=True`) and pin a CA bundle if needed."),
    "ssrf": ("Server-side request forgery",
             "A URL derived from user input is fetched by the server, which can reach internal services.",
             "Allowlist destination hosts and block link-local and private address ranges."),
    "traversal": ("Path traversal",
                  "A filesystem path is built from user input without confinement to a safe root.",
                  "Resolve the path and verify it stays inside the intended directory."),
    "random": ("Insecure randomness",
               "A non-cryptographic random source is used where unpredictability matters.",
               "Use the platform CSPRNG (`secrets` in Python, `crypto.randomBytes` in Node)."),
}


def _semgrep_category(check_id: str, metadata: dict[str, Any]) -> str:
    text = f"{check_id} {metadata.get('category', '')} {metadata.get('owasp', '')}".lower()
    for pattern, category in _CATEGORY_HINTS:
        if re.search(pattern, text):
            return category
    return "Quality"




def _normalise_rule_id(check_id: str) -> str:
    """Turn a config-file-derived check id into a stable, readable rule name.

    Running ``--config=/abs/path/backend/rules/semgrep/halfbaked-core.yml`` makes
    Semgrep report ids whose prefix is the config path with separators turned
    into dots, e.g.::

        /home/me/app/backend/rules/semgrep/halfbaked.python-weak-hash
        home.me.app.backend.rules.semgrep.halfbaked.python-weak-hash
        C:\\Users\\me\\app\\backend\\rules\\semgrep.halfbaked.js-eval

    That leaks the server's filesystem layout into the UI and the API, so keep
    only the rule id itself. Registry ids (``python.sqlalchemy...``) are left
    untouched.
    """
    if not check_id:
        return "unknown"

    # Find the last occurrence of a "rules/semgrep/" or "rules.semgrep." marker
    # and keep whatever follows it.
    for marker in ("rules/semgrep/", "rules\\semgrep\\", "rules.semgrep."):
        idx = check_id.rfind(marker)
        if idx != -1:
            tail = check_id[idx + len(marker):]
            # Drop a leading "<namespace>/" segment such as "halfbaked" for the
            # file form, or "halfbaked." for the dotted form.
            tail = tail.lstrip("/\\")
            if tail.startswith("halfbaked."):
                return tail[len("halfbaked."):]
            if "." in tail and not tail.startswith("halfbaked"):
                return tail.split(".", 1)[-1]
            return tail
    return check_id


def _semgrep_copy(check_id: str, message: str) -> tuple[str, str, str]:
    key = check_id.lower()
    for token, (title, explain, fix) in _SEMGREP_TITLES.items():
        if token in key:
            return title, explain, fix
    title = (message.split(".")[0].strip() or check_id.rsplit(".", 1)[-1].replace("-", " "))[:110]
    return (
        title[:1].upper() + title[1:],
        message.strip()[:400] or "The rule matched this location.",
        "Review the flagged expression and apply the rule's recommended pattern.",
    )


def run_semgrep(root: Path, targets: list[Path]) -> EngineResult:
    binary = find_binary("semgrep")
    if not binary:
        return EngineResult("semgrep", "unavailable", detail="semgrep binary not found on PATH")

    version_str: str | None = None
    try:
        version_str = subprocess.run(
            [binary, "--version"], capture_output=True, text=True, timeout=20, env=_clean_env(), check=False
        ).stdout.strip().splitlines()[-1].strip()
    except (subprocess.SubprocessError, OSError, IndexError):
        pass

    rel_targets = [str(t.relative_to(root)) for t in targets if t.is_file()]
    if not rel_targets:
        return EngineResult("semgrep", "unavailable", version=version_str, detail="no scannable files")

    configs, used_registry = semgrep_configs()

    # Pass targets explicitly so ignored/binary files are never traversed.
    # --x-ignore-semgrepignore-files keeps user .semgrepignore control, but we
    # still restrict the scan to the file list we validated ourselves.
    argv = [
        binary, "scan",
        *[f"--config={c}" for c in configs],
        "--json",
        "--metrics=off",
        "--disable-version-check",
        "--quiet",
        "--timeout", str(max(5, settings.semgrep_timeout_seconds - 10)),
        "--max-target-bytes", "2000000",
        "--x-ignore-semgrepignore-files",
        "--", *rel_targets[:1500],
    ]
    code, stdout, stderr = _run(argv, settings.semgrep_timeout_seconds, root)

    if code == -9:
        return EngineResult("semgrep", "unavailable", version=version_str, detail="semgrep timed out")
    try:
        payload = json.loads(stdout)
    except json.JSONDecodeError:
        detail = (stderr.strip().splitlines() or ["semgrep returned no parseable output"])[-1][:160]
        return EngineResult("semgrep", "unavailable", version=version_str, detail=detail)

    if payload.get("errors"):
        network_error = any("Could not resolve" in str(e) or "network" in str(e).lower() for e in payload["errors"])
        if network_error and not payload.get("results"):
            return EngineResult(
                "semgrep", "unavailable", version=version_str,
                detail="ruleset could not be fetched (no network access to the Semgrep registry)",
            )

    findings: list[dict[str, Any]] = []
    for item in payload.get("results", []):
        check_id = _normalise_rule_id(str(item.get("check_id", "unknown")))
        extra = item.get("extra", {}) or {}
        metadata = extra.get("metadata", {}) or {}
        message = str(extra.get("message", "") or "")
        rel = _rel(item.get("path", ""), root)
        line = int((item.get("start") or {}).get("line") or 1)
        end_line = int((item.get("end") or {}).get("line") or line)
        title, explain, fix = _semgrep_copy(check_id, message)
        cwe = metadata.get("cwe")
        findings.append(
            {
                "rule": check_id,
                "title": title,
                "severity": _severity(extra.get("severity")),
                "category": _semgrep_category(check_id, metadata),
                "path": rel,
                "line": line,
                "end_line": end_line,
                "explanation": explain,
                "fix": fix,
                "snippet": _read_snippet(
                    root, rel, line,
                    redact=_semgrep_category(check_id, metadata) == "Secrets",
                ),
                "engine": "semgrep",
                "cwe": (cwe[0] if isinstance(cwe, list) and cwe else cwe) if cwe else None,
                "confidence": str(metadata.get("confidence", "")).lower() or None,
            }
        )

    detail = f"{len(findings)} findings"
    if payload.get("errors"):
        detail += f", {len(payload['errors'])} rule errors"
    return EngineResult("semgrep", "real", findings=findings, version=version_str, detail=detail)


# --------------------------------------------------------------------------- #
# Heuristic fallback (clearly labelled, never claims to be Semgrep/Gitleaks)
# --------------------------------------------------------------------------- #

_HEURISTIC_RULES: list[tuple[str, str, str, str, str, str, re.Pattern[str]]] = [
    (
        "heuristic.hardcoded-secret",
        "Possible hardcoded credential",
        "critical",
        "Secrets",
        "A variable named like a credential is assigned a long literal string. If this is a real "
        "value, it ships with the code and should be treated as compromised.",
        "Move the value to an environment variable or secret manager and rotate it if it was real.",
        re.compile(
            r"""(?i)\b(api[_-]?key|secret|token|passwd|password|access[_-]?key|private[_-]?key)\b\s*[:=]\s*["'][^"'\s]{12,}["']"""
        ),
    ),
    (
        "heuristic.sql-concatenation",
        "SQL built by string concatenation",
        "critical",
        "Injection",
        "A SQL keyword appears inside a concatenated or interpolated string, which is the classic "
        "shape of SQL injection.",
        "Use parameterised queries so values are bound, not interpolated.",
        re.compile(r"""(?i)(select|insert|update|delete)\b[^;\n]{0,80}(\+|%|\$\{|\.format\(|f["'])"""),
    ),
    (
        "heuristic.eval-usage",
        "Dynamic code execution",
        "high",
        "Injection",
        "eval/exec-style calls execute strings as code. Untrusted input here means remote code execution.",
        "Remove dynamic evaluation and parse the input instead.",
        re.compile(r"(?<![\w.])(eval|exec)\s*\("),
    ),
    (
        "heuristic.shell-injection",
        "Shell command with interpolation",
        "high",
        "Injection",
        "A shell command is assembled from dynamic values, allowing argument or command injection.",
        "Use an argv list with shell disabled and validate inputs.",
        re.compile(r"""(?i)(os\.system|subprocess\.[a-z_]+\([^)]*shell\s*=\s*True|exec(Sync)?\s*\(\s*[`"'][^`"']*\$?\{?)"""),
    ),
    (
        "heuristic.debug-enabled",
        "Debug mode enabled in source",
        "medium",
        "Configuration",
        "Debug mode left on can expose stack traces, internal paths and, in some frameworks, an interactive console.",
        "Drive debug from an environment flag and default it to false.",
        re.compile(r"""(?i)debug\s*[:=]\s*True|\bDEBUG\s*=\s*1\b"""),
    ),
    (
        "heuristic.weak-hash",
        "Weak hash algorithm",
        "medium",
        "Crypto",
        "MD5/SHA-1 are not collision resistant and are unsuitable for passwords or integrity checks.",
        "Use SHA-256+ or, for passwords, bcrypt/argon2.",
        re.compile(r"""(?i)(md5|sha1)\s*\("""),
    ),
    (
        "heuristic.http-url",
        "Plaintext HTTP endpoint",
        "low",
        "Configuration",
        "An http:// URL sends traffic unencrypted.",
        "Switch to https:// and redirect plaintext traffic.",
        re.compile(r"""["']http://(?!localhost|127\.0\.0\.1)[^"'\s]+["']"""),
    ),
]

_FALLBACK_EXT = {".py", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".go", ".rb", ".php", ".java", ".sh", ".env"}


def run_heuristic(root: Path, targets: list[Path], reason: str) -> EngineResult:
    findings: list[dict[str, Any]] = []
    for path in targets:
        if path.suffix.lower() not in _FALLBACK_EXT and path.name != ".env":
            continue
        try:
            if path.stat().st_size > 1_000_000:
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        rel = _rel(path, root)
        for rule, title, severity, category, explain, fix, pattern in _HEURISTIC_RULES:
            for idx, line_text in enumerate(text.splitlines(), start=1):
                if len(line_text) > 400:
                    continue
                if not pattern.search(line_text):
                    continue
                # Avoid re-reporting the same rule per line explosion.
                findings.append(
                    {
                        "rule": rule,
                        "title": title,
                        "severity": severity,
                        "category": category,
                        "path": rel,
                        "line": idx,
                        "end_line": idx,
                        "explanation": explain,
                        "fix": fix,
                        "snippet": _read_snippet(root, rel, idx, redact=category == "Secrets"),
                        "engine": "heuristic",
                        "cwe": "CWE-798" if category == "Secrets" else None,
                        "confidence": "low",
                    }
                )
                break  # one hit per rule per file keeps the fallback signal honest
    return EngineResult("heuristic", "fallback", findings=findings, detail=reason)


# --------------------------------------------------------------------------- #
# Orchestration
# --------------------------------------------------------------------------- #

def dedupe(findings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Collapse duplicate reports of the same underlying issue.

    Two cases matter in practice:

    * One engine flags the same line with several overlapping rules (Semgrep
      often has 3 rules for a single SQL injection). Keep the most severe.
    * Two engines flag the same secret on the same line (Gitleaks + Semgrep's
      secret rules). Prefer the dedicated secret scanner.

    Different categories on the same line are kept: a hardcoded key next to an
    injection is two distinct problems.
    """
    engine_rank = {"gitleaks": 0, "semgrep": 1, "heuristic": 2}
    best: dict[tuple[str, int, str], dict[str, Any]] = {}

    for f in findings:
        key = (f["path"], int(f["line"]), f["category"])
        current = best.get(key)
        if current is None:
            best[key] = f
            continue
        challenger = (
            SEVERITY_ORDER.get(f["severity"], 9),
            engine_rank.get(f["engine"], 9),
        )
        incumbent = (
            SEVERITY_ORDER.get(current["severity"], 9),
            engine_rank.get(current["engine"], 9),
        )
        if challenger < incumbent:
            best[key] = f

    merged = list(best.values())
    merged.sort(key=lambda f: (SEVERITY_ORDER.get(f["severity"], 9), f["path"], f["line"]))
    return merged


def compute_score(findings: list[dict[str, Any]]) -> int:
    """100 = clean. Weighted penalty with diminishing returns so one noisy rule
    cannot zero the score, and volume still matters."""
    weights = {"critical": 18, "high": 9, "medium": 4, "low": 1, "info": 0}
    penalty = 0.0
    for severity, weight in weights.items():
        count = sum(1 for f in findings if f["severity"] == severity)
        if count:
            penalty += weight * (count ** 0.72)
    return max(0, min(100, round(100 - penalty)))


def scan_directory(root: Path, targets: list[Path]) -> dict[str, Any]:
    """Run available engines, merge results, and report honesty metadata."""
    results: list[EngineResult] = []
    warnings: list[str] = []

    gl = run_gitleaks(root, targets)
    results.append(gl)

    semgrep_available = find_binary("semgrep") is not None
    sg = run_semgrep(root, targets) if semgrep_available else EngineResult(
        "semgrep", "unavailable", detail="semgrep binary not found on PATH"
    )
    results.append(sg)

    merged: list[dict[str, Any]] = []
    for r in results:
        merged.extend(r.findings)

    # Work out what actually ran.
    gitleaks_ok = gl.mode == "real"
    semgrep_ok = sg.mode == "real"
    real_count = sum(1 for r in results if r.mode == "real")

    # Fallback covers only the gap left by a missing engine: static heuristics
    # when Semgrep failed, secret heuristics when Gitleaks failed. It is always
    # tagged engine="heuristic" so it can never be mistaken for a real result.
    if not (gitleaks_ok and semgrep_ok):
        reason = "; ".join(f"{r.name}: {r.detail}" for r in results if r.mode != "real")
        fallback = run_heuristic(root, targets, reason)
        if semgrep_ok and not gitleaks_ok:
            keep = [f for f in fallback.findings if f["category"] == "Secrets"]
        elif gitleaks_ok and not semgrep_ok:
            keep = [f for f in fallback.findings if f["category"] != "Secrets"]
        else:
            keep = fallback.findings
        fallback.findings = keep
        merged.extend(keep)
        results.append(fallback)
        missing = [r.name for r in results if r.mode == "unavailable"]
        for name in missing:
            warnings.append(
                f"{name} was unavailable in this environment; "
                "the affected checks used a labelled heuristic fallback."
            )

    merged = dedupe(merged)
    merged.sort(key=lambda f: (SEVERITY_ORDER.get(f["severity"], 9), f["path"], f["line"]))
    if len(merged) > settings.max_findings:
        merged = merged[: settings.max_findings]
        warnings.append(f"finding list truncated to {settings.max_findings} entries")

    if real_count == 0:
        mode = "fallback"
    elif gitleaks_ok and semgrep_ok:
        mode = "real"
    else:
        mode = "partial"

    counts = {s: sum(1 for f in merged if f["severity"] == s) for s in ("critical", "high", "medium", "low", "info")}

    return {
        "findings": merged,
        "score": compute_score(merged),
        "counts": counts,
        "engine_mode": mode,
        "engines": {
            r.name: {
                "mode": r.mode,
                "version": r.version,
                "detail": r.detail,
                "findings": len(r.findings),
            }
            for r in results
        },
        "warnings": warnings,
    }


# --------------------------------------------------------------------------- #
# Version probes (cached)
# --------------------------------------------------------------------------- #

_VERSION_CACHE: dict[str, str | None] = {}


def probe_version(name: str) -> str | None:
    """Resolve an engine's version once and memoise it.

    Spawning Semgrep takes ~2s because it imports the full Python rule engine.
    Health checks and the UI poll frequently, so the result is cached for the
    process lifetime. A missing binary is cached as ``None``.
    """
    if name in _VERSION_CACHE:
        return _VERSION_CACHE[name]
    path = find_binary(name)
    version: str | None = None
    if path:
        argv = [path, "--version"] if name == "semgrep" else [path, "version"]
        try:
            proc = subprocess.run(
                argv, capture_output=True, text=True, timeout=30,
                env=_clean_env(), check=False,
            )
            lines = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()]
            # Gitleaks prints a banner before the version; Semgrep doesn't.
            version = lines[-1] if lines else None
        except (OSError, subprocess.SubprocessError, IndexError):
            version = None
    _VERSION_CACHE[name] = version
    return version
