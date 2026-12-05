#!/usr/bin/env python3
"""Static + API dev server for the built app.

Why not `vite dev`: the Vite+ dev server in this environment mis-detects ports
as occupied and walks up from the requested one, so it never lands on $PORT.
This tiny server does exactly two things, both needed by the preview:

  * serve ``dist/`` (SPA fallback to index.html)
  * proxy ``/api/*`` to the FastAPI sidecar

No dependencies beyond the standard library.
"""

from __future__ import annotations

import http.client
import mimetypes
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
API_HOST = "127.0.0.1"
API_PORT = int(os.environ.get("HALFBAKED_API_PORT", "8000"))
PORT = int(os.environ.get("PORT", "3000"))


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:  # quieter logs
        if "/api/" not in (args[0] if args else ""):
            sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    # ---- API proxy -------------------------------------------------------
    def _proxy(self, method: str) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None

        headers = {k: v for k, v in self.headers.items()
                   if k.lower() not in {"host", "connection", "accept-encoding"}}
        headers["Host"] = f"{API_HOST}:{API_PORT}"

        try:
            conn = http.client.HTTPConnection(API_HOST, API_PORT, timeout=300)
            conn.request(method, self.path, body=body, headers=headers)
            resp = conn.getresponse()
            payload = resp.read()
        except OSError as exc:
            message = f'{{"detail":"API unavailable: {type(exc).__name__}"}}'.encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(message)))
            self.end_headers()
            self.wfile.write(message)
            return

        self.send_response(resp.status)
        for key, value in resp.getheaders():
            if key.lower() in {"transfer-encoding", "connection", "content-length"}:
                continue
            self.send_header(key, value)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    # ---- static ----------------------------------------------------------
    def _static(self, head_only: bool = False) -> None:
        raw = self.path.split("?", 1)[0]
        rel = raw.lstrip("/") or "index.html"
        candidate = (DIST / rel).resolve()

        if not str(candidate).startswith(str(DIST.resolve())) or not candidate.is_file():
            candidate = DIST / "index.html"  # SPA fallback

        if not candidate.is_file():
            self.send_error(404, "Build not found — run `bun run build` first.")
            return

        data = candidate.read_bytes()
        ctype, _ = mimetypes.guess_type(str(candidate))
        self.send_response(200)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        if not head_only:
            self.wfile.write(data)

    def do_GET(self) -> None:  # noqa: N802
        if self.path.startswith("/api/"):
            self._proxy("GET")
        else:
            self._static()

    def do_HEAD(self) -> None:  # noqa: N802
        if self.path.startswith("/api/"):
            self._proxy("HEAD")
        else:
            self._static(head_only=True)

    def do_POST(self) -> None:  # noqa: N802
        self._proxy("POST")

    def do_DELETE(self) -> None:  # noqa: N802
        self._proxy("DELETE")


def main() -> int:
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    if not (DIST / "index.html").is_file():
        print("[serve] dist/index.html missing — run: bun run build", file=sys.stderr)
        return 1
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"[serve] http://0.0.0.0:{PORT}  →  dist/  (proxy /api → :{API_PORT})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
