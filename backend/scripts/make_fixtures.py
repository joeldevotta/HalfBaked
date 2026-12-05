"""Build test archives. Run: python3 backend/scripts/make_fixtures.py

Fixtures are generated, not committed as binaries, so the repo stays small and
the "vulnerable" code is readable and reviewable.
"""

from __future__ import annotations

import shutil
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FIX = ROOT / "backend" / "fixtures"
BUILD = FIX / "src-projects"

VULN_APP = FIX / "src-projects" / "vuln-app" / "src" / "api.py"
CLEAN_APP = FIX / "src-projects" / "clean-app" / "main.py"

VULN_CODE = '''\
import hashlib
import os
import sqlite3

from flask import Flask, request

app = Flask(__name__)
STRIPE_KEY = "sk_live_51H8xQ2eZvKYlo2C9xAbCdEfGhIjKlMn"
DEBUG = True


@app.get("/user")
def get_user():
    uid = request.args.get("id")
    conn = sqlite3.connect("app.db")
    cur = conn.cursor()
    cur.execute("SELECT * FROM users WHERE id = '" + uid + "'")
    return str(cur.fetchall())


@app.get("/ping")
def ping():
    host = request.args.get("host")
    return os.popen("ping -c 1 " + host).read()


def weak(pw):
    return hashlib.md5(pw.encode()).hexdigest()
'''

CLEAN_CODE = '''\
import secrets
from sqlite3 import connect


def find_user(uid: int):
    conn = connect("app.db")
    cur = conn.cursor()
    cur.execute("SELECT * FROM users WHERE id = ?", (uid,))
    return cur.fetchone()


def token():
    return secrets.token_urlsafe(32)
'''

ENV_FILE = """\
DATABASE_URL=postgres://admin:s3cr3t@db.internal:5432/prod
API_TOKEN=ghp_1234567890abcdefghijklmnopqrstuvwx
"""


def write_sources() -> None:
    VULN_APP.parent.mkdir(parents=True, exist_ok=True)
    VULN_APP.write_text(VULN_CODE, encoding="utf-8")
    (BUILD / "vuln-app" / "package.json").write_text(
        '{"name":"vuln-app","version":"1.0.0","dependencies":{"express":"4.17.1"}}\n', encoding="utf-8"
    )
    (BUILD / "vuln-app" / ".env").write_text(ENV_FILE, encoding="utf-8")

    CLEAN_APP.parent.mkdir(parents=True, exist_ok=True)
    CLEAN_APP.write_text(CLEAN_CODE, encoding="utf-8")
    (BUILD / "clean-app" / "package.json").write_text(
        '{"name":"clean-app","version":"1.0.0"}\n', encoding="utf-8"
    )


def zip_dir(src: Path, out: Path) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in sorted(src.rglob("*")):
            if path.is_file():
                zf.write(path, path.relative_to(src).as_posix())


def build_archives() -> None:
    zip_dir(BUILD / "vuln-app", FIX / "vuln.zip")
    zip_dir(BUILD / "clean-app", FIX / "clean.zip")


def build_hostile() -> None:
    """Archives that must be rejected. Each isolates one attack."""
    d = FIX / "hostile"
    d.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(d / "traversal.zip", "w") as zf:
        zf.writestr("../../etc/evil.py", "print('pwned')\n")
        zf.writestr("ok.py", "print('hi')\n")

    with zipfile.ZipFile(d / "absolute.zip", "w") as zf:
        zf.writestr("/tmp/evil.py", "print('pwned')\n")

    with zipfile.ZipFile(d / "backslash.zip", "w") as zf:
        zf.writestr("..\\..\\evil.py", "print('pwned')\n")

    with zipfile.ZipFile(d / "symlink.zip", "w") as zf:
        info = zipfile.ZipInfo("link.py")
        info.external_attr = (0o120777 << 16)
        zf.writestr(info, "/etc/passwd")
        zf.writestr("ok.py", "print('hi')\n")

    with zipfile.ZipFile(d / "nested.zip", "w") as zf:
        inner = d / "_inner.zip"
        with zipfile.ZipFile(inner, "w") as iz:
            iz.writestr("a.py", "print('a')\n")
        zf.write(inner, "bundle.zip")
        zf.writestr("ok.py", "print('hi')\n")
        inner.unlink()

    with zipfile.ZipFile(d / "zipbomb.zip", "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("bomb.py", "x = 1\n" * 20_000_000)  # ~120 MB expanded, tiny on disk

    with zipfile.ZipFile(d / "nocode.zip", "w") as zf:
        zf.writestr("README.md", "# nothing\n")
        zf.writestr("photo.png", b"\x89PNG\r\n\x1a\n" + b"0" * 100)

    # Not a zip at all.
    (d / "not-a-zip.zip").write_bytes(b"this is definitely not a zip archive")


def main() -> int:
    if not VULN_APP.exists():
        write_sources()
    build_archives()
    build_hostile()
    print(f"fixtures written under {FIX}")
    for p in sorted(FIX.rglob("*.zip")):
        print(f"  {p.relative_to(FIX)}  ({p.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
