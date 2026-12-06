#!/usr/bin/env python3
"""Install or verify the scan engines (Semgrep, Gitleaks).

Why this exists
---------------
Gitleaks is a Go binary with no pip package, so ``pip install -r
requirements.txt`` can never install it. Before this script the project simply
assumed Gitleaks was on PATH, which meant a fresh checkout silently ran in
heuristic fallback mode.

What it does
------------
* Semgrep  — verifies it is importable; installs it with pip into the active
  environment when missing (same version pin as ``requirements.txt``).
* Gitleaks — downloads the pinned release for the current OS/arch (Linux,
  macOS, Windows), checks it against the published SHA-256, and installs the
  binary into ``.engines/bin`` inside the project (or the directory named by
  ``HALFBAKED_ENGINE_DIR``).

Usage
-----
    python backend/scripts/install_engines.py            # install what's missing
    python backend/scripts/install_engines.py --check     # report only, exit 1 if missing
    python backend/scripts/install_engines.py --force     # reinstall Gitleaks

The output of ``--check`` is exactly what ``/api/health`` reports, so if this
says both engines are available the UI will too.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import platform
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import zipfile
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT))

GITLEAKS_VERSION = "8.24.3"

# Official release assets and their published checksums. Pinning the checksum
# means a compromised or corrupted download cannot be installed silently.
_GITLEAKS_ASSETS = {
    ("linux", "x86_64"): ("gitleaks_8.24.3_linux_x64.tar.gz",
                          "9991e0b2903da4c8f6122b5c3186448b927a5da4deef1fe45271c3793f4ee29c"),
    ("linux", "aarch64"): ("gitleaks_8.24.3_linux_arm64.tar.gz",
                           "5f2edbe1f49f7b920f9e06e90759947d3c5dfc16f752fb93aaafc17e9d14cf07"),
    ("darwin", "x86_64"): ("gitleaks_8.24.3_darwin_x64.tar.gz",
                           "41c44ae8ad1d6eef57d4526ad0fd67d8129eee9a856f55c2b3b9395fd3d9ec0f"),
    ("darwin", "arm64"): ("gitleaks_8.24.3_darwin_arm64.tar.gz",
                          "b90f13bb8c90ab72083d9b0c842e39dafb82c0e5c3f872f407366b7a58909013"),
    ("windows", "x86_64"): ("gitleaks_8.24.3_windows_x64.zip",
                            "3f1a35578631dbfe633cc5b49e6c906e55ff14a4bfd7336a10fb27fe33b6dcd2"),
}

BASE_URL = f"https://github.com/gitleaks/gitleaks/releases/download/v{GITLEAKS_VERSION}"


def _norm_arch() -> str:
    machine = platform.machine().lower()
    return {
        "x86_64": "x86_64", "amd64": "x86_64",
        "aarch64": "aarch64", "arm64": "arm64",
    }.get(machine, machine)


def _norm_os() -> str:
    name = platform.system().lower()
    return {"darwin": "darwin", "linux": "linux", "windows": "windows"}.get(name, name)


def _target_dir() -> Path:
    explicit = os.environ.get("HALFBAKED_ENGINE_DIR", "").strip()
    return Path(explicit) if explicit else PROJECT_ROOT / ".engines" / "bin"


def _binary_name() -> str:
    return "gitleaks.exe" if os.name == "nt" else "gitleaks"


def _report(name: str, path: str | None, version: str | None) -> bool:
    ok = bool(path)
    print(f"  {name:<9} {'available' if ok else 'MISSING':<10} {version or '-':<10} {path or ''}")
    return ok


def check_engines() -> bool:
    """Print actual availability using the app's own discovery logic."""
    from backend.app import engines

    print("Engine availability (what /api/health will report):")
    semgrep = engines.find_binary("semgrep")
    gitleaks = engines.find_binary("gitleaks")
    semgrep_ok = _report("semgrep", semgrep, engines.probe_version("semgrep"))
    gitleaks_ok = _report("gitleaks", gitleaks, engines.probe_version("gitleaks"))
    if not (semgrep_ok and gitleaks_ok):
        print("\nScans will use the labelled heuristic fallback for the missing engine.")
    return semgrep_ok and gitleaks_ok


def install_semgrep(force: bool = False) -> bool:
    from backend.app import engines

    if engines.find_binary("semgrep") and not force:
        print("Semgrep already installed.")
        return True
    print("Installing Semgrep with pip...")
    result = subprocess.run(
        [sys.executable, "-m", "pip", "install", "semgrep==1.188.0"],
        check=False,
    )
    return result.returncode == 0


def install_gitleaks(force: bool = False) -> bool:
    from backend.app import engines

    if engines.find_binary("gitleaks") and not force:
        print("Gitleaks already installed.")
        return True

    key = (_norm_os(), _norm_arch())
    if key not in _GITLEAKS_ASSETS:
        print(f"No pinned Gitleaks build for {key[0]}/{key[1]}.", file=sys.stderr)
        return False

    filename, expected_sha = _GITLEAKS_ASSETS[key]
    url = f"{BASE_URL}/{filename}"
    target_dir = _target_dir()
    target_dir.mkdir(parents=True, exist_ok=True)
    destination = target_dir / _binary_name()

    print(f"Downloading {url}")
    with tempfile.TemporaryDirectory(prefix="hb-gitleaks-dl-") as tmp:
        archive = Path(tmp) / filename
        try:
            with urllib.request.urlopen(url, timeout=120) as response, open(archive, "wb") as fh:
                shutil.copyfileobj(response, fh)
        except OSError as exc:
            print(f"Download failed: {exc}", file=sys.stderr)
            return False

        if expected_sha:
            digest = hashlib.sha256(archive.read_bytes()).hexdigest()
            if digest != expected_sha:
                print(
                    f"Checksum mismatch for {filename}.\n  expected {expected_sha}\n  got      {digest}",
                    file=sys.stderr,
                )
                return False

        if filename.endswith(".zip"):
            with zipfile.ZipFile(archive) as zf:
                member = next((n for n in zf.namelist() if n.endswith(_binary_name())), None)
                if not member:
                    print("Archive did not contain gitleaks.exe", file=sys.stderr)
                    return False
                with zf.open(member) as src, open(destination, "wb") as dst:
                    shutil.copyfileobj(src, dst)
        else:
            with tarfile.open(archive) as tf:
                member = next((m for m in tf.getmembers() if m.name.endswith("/gitleaks") or m.name == "gitleaks"), None)
                if not member:
                    print("Archive did not contain a gitleaks binary", file=sys.stderr)
                    return False
                extracted = tf.extractfile(member)
                if extracted is None:
                    return False
                with extracted as src, open(destination, "wb") as dst:
                    shutil.copyfileobj(src, dst)

    destination.chmod(destination.stat().st_mode | stat.S_IEXEC | stat.S_IXGRP | stat.S_IXOTH)
    print(f"Installed {destination}")
    return engines.find_binary("gitleaks") is not None


def main() -> int:
    parser = argparse.ArgumentParser(description="Install or verify Semgrep and Gitleaks.")
    parser.add_argument("--check", action="store_true", help="report availability only")
    parser.add_argument("--force", action="store_true", help="reinstall Gitleaks even if present")
    parser.add_argument("--skip-semgrep", action="store_true")
    parser.add_argument("--skip-gitleaks", action="store_true")
    args = parser.parse_args()

    if args.check:
        return 0 if check_engines() else 1

    ok = True
    if not args.skip_semgrep:
        ok &= install_semgrep(force=False)
    if not args.skip_gitleaks:
        ok &= install_gitleaks(force=args.force)

    print()
    healthy = check_engines()
    return 0 if ok and healthy else 1


if __name__ == "__main__":
    sys.exit(main())
