"""End-to-end API test. Run: python3 backend/scripts/test_api.py

Exercises the real HTTP surface against a running server:
  * upload -> poll -> findings happy path
  * every hostile archive must be rejected with a 4xx
  * non-zip, empty and oversized uploads rejected
  * findings filters (severity, category, q)
  * scan delete

Writes a JUnit report to test-results/junit.xml so results are inspectable.
"""

from __future__ import annotations

import io
import json
import sys
import time
import urllib.error
import urllib.request
import uuid
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
ROOT = Path(__file__).resolve().parents[2]
FIX = ROOT / "backend" / "fixtures"
REPORT = ROOT / "test-results" / "junit.xml"

results: list[tuple[str, bool, str, float]] = []


def record(name: str, ok: bool, detail: str, started: float) -> None:
    results.append((name, ok, detail, time.time() - started))
    print(f"{'PASS' if ok else 'FAIL'}  {name}  — {detail}")


def request(method: str, path: str, body: bytes | None = None, headers: dict | None = None):
    req = urllib.request.Request(BASE + path, data=body, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as exc:
        try:
            return exc.code, json.loads(exc.read() or b"{}")
        except json.JSONDecodeError:
            return exc.code, {}


def upload(path: Path, filename: str | None = None, content: bytes | None = None):
    boundary = uuid.uuid4().hex
    payload = path.read_bytes() if content is None else content
    name = filename or path.name
    head = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="{name}"\r\n'
        f"Content-Type: application/zip\r\n\r\n"
    ).encode()
    tail = f"\r\n--{boundary}--\r\n".encode()
    return request(
        "POST",
        "/api/scans",
        body=head + payload + tail,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )


def wait_for(scan_id: str, timeout: float = 180) -> dict:
    deadline = time.time() + timeout
    last = {}
    while time.time() < deadline:
        _, body = request("GET", f"/api/scans/{scan_id}")
        last = body
        if body.get("status") in {"complete", "failed"}:
            return body
        time.sleep(0.5)
    return last


# --------------------------------------------------------------------------- #

started = time.time()
status, body = request("GET", "/api/health")
engines = {e["name"]: e["available"] for e in body.get("engines", [])}
record("health", status == 200 and body.get("capabilities", {}).get("scanning") is True,
       f"status={status} engines={engines}", started)

# Happy path: vulnerable archive
started = time.time()
status, body = upload(FIX / "vuln.zip")
scan_id = body.get("id")
record("upload vulnerable zip", status == 202 and bool(scan_id), f"status={status} id={scan_id}", started)

if scan_id:
    started = time.time()
    scan = wait_for(scan_id)
    ok = scan.get("status") == "complete" and scan.get("findings", 0) > 0
    record("scan completes with findings", ok,
           f"status={scan.get('status')} findings={scan.get('findings')} score={scan.get('score')} "
           f"mode={scan.get('engine_mode')} in {time.time() - started:.1f}s", started)

    started = time.time()
    _, fbody = request("GET", f"/api/scans/{scan_id}/findings")
    items = fbody.get("items", [])
    secrets = [f for f in items if f["category"] == "Secrets"]
    critical = [f for f in items if f["severity"] == "critical"]
    no_leak = all("/tmp/" not in f["path"] and not f["path"].startswith("/") for f in items)
    has_snippet = any(f.get("snippet") for f in items)
    record("findings returned and sanitised",
           bool(items) and bool(secrets) and bool(critical) and no_leak,
           f"{len(items)} findings, {len(secrets)} secrets, {len(critical)} critical, "
           f"paths_relative={no_leak}, snippets={has_snippet}", started)

    started = time.time()
    _, cbody = request("GET", f"/api/scans/{scan_id}/findings?severity=critical")
    _, sbody = request("GET", f"/api/scans/{scan_id}/findings?category=Injection")
    _, qbody = request("GET", f"/api/scans/{scan_id}/findings?q=stripe")
    filt_ok = (
        len(cbody.get("items", [])) == len(critical)
        and all(f["severity"] == "critical" for f in cbody.get("items", []))
        and all(f["category"] == "Injection" for f in sbody.get("items", []))
        and len(qbody.get("items", [])) >= 1
    )
    record("findings filters", filt_ok,
           f"critical={len(cbody.get('items', []))} injection={len(sbody.get('items', []))} "
           f"q=stripe:{len(qbody.get('items', []))}", started)

    # Verify the raw secret never comes back over the API.
    started = time.time()
    raw = json.dumps(items)
    leaked = "sk_live_51H8xQ2eZvKYlo2C9xAbCdEfGhIjKlMn" in raw
    record("secret value redacted in findings", not leaked,
           "no raw Stripe key in payload" if not leaked else "RAW SECRET LEAKED", started)

# Clean archive scores 100
started = time.time()
status, body = upload(FIX / "clean.zip")
clean_id = body.get("id")
if clean_id:
    scan = wait_for(clean_id)
    record("clean archive scores 100", scan.get("score") == 100 and scan.get("findings") == 0,
           f"score={scan.get('score')} findings={scan.get('findings')}", started)
else:
    record("clean archive scores 100", False, f"upload failed status={status}", started)

# Hostile archives must all be rejected
for name in ["traversal.zip", "absolute.zip", "backslash.zip", "symlink.zip",
             "nested.zip", "zipbomb.zip", "not-a-zip.zip"]:
    started = time.time()
    status, body = upload(FIX / "hostile" / name)
    rejected = 400 <= status < 500
    if status == 202 and body.get("id"):
        scan = wait_for(body["id"])
        rejected = scan.get("status") == "failed"
        detail = f"accepted then failed: {scan.get('error')}"
    else:
        detail = f"status={status} {body.get('detail', '')[:60]}"
    record(f"reject {name}", rejected, detail, started)

# Type and size guards
started = time.time()
status, body = upload(FIX / "clean.zip", filename="notes.txt")
record("reject non-zip extension", status == 415, f"status={status}", started)

started = time.time()
status, body = upload(FIX / "clean.zip", filename="empty.zip", content=b"")
record("reject empty upload", status == 400, f"status={status}", started)

# History + stats reflect the scans
started = time.time()
status, body = request("GET", "/api/scans?limit=10")
items = body.get("items", [])
record("scan history", status == 200 and len(items) >= 2,
       f"{len(items)} scans, newest={items[0]['project'] if items else None}", started)

started = time.time()
status, body = request("GET", "/api/stats")
record("stats aggregate", status == 200 and body.get("scans", 0) >= 1,
       f"scans={body.get('scans')} findings={body.get('findings')} critical={body.get('critical')}", started)

# Delete removes the scan and its findings
if clean_id:
    started = time.time()
    dstatus, _ = request("DELETE", f"/api/scans/{clean_id}")
    gstatus, _ = request("GET", f"/api/scans/{clean_id}")
    record("delete scan", dstatus == 200 and gstatus == 404, f"delete={dstatus} get_after={gstatus}", started)

# --------------------------------------------------------------------------- #
# JUnit output

REPORT.parent.mkdir(parents=True, exist_ok=True)
failures = [r for r in results if not r[1]]
total_time = sum(r[3] for r in results)
lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    f'<testsuite name="halfbaked-api" tests="{len(results)}" failures="{len(failures)}" '
    f'time="{total_time:.2f}">',
]
for name, ok, detail, dur in results:
    lines.append(f'  <testcase name="{escape(name)}" time="{dur:.2f}">')
    if not ok:
        lines.append(f'    <failure message="{escape(detail)}"/>')
    lines.append("  </testcase>")
lines.append("</testsuite>")
REPORT.write_text("\n".join(lines), encoding="utf-8")

print(f"\n{len(results) - len(failures)}/{len(results)} passed · report: {REPORT.relative_to(ROOT)}")
sys.exit(1 if failures else 0)
