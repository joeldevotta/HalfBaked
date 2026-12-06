"""HTTP API.

Endpoints
---------
GET    /api/health                 engine availability + capability report
POST   /api/scans                  upload a ZIP (streamed, size-capped) and start a scan
GET    /api/scans                  history, newest first (``total`` = all scans)
GET    /api/scans/{id}             one scan with progress and engine metadata
GET    /api/scans/{id}/findings    findings with severity/category filters
DELETE /api/scans/{id}             remove a scan and its findings
GET    /api/stats?days=30          dashboard aggregates computed from the database

Safety posture
--------------
* Uploads are streamed to a temp file with a hard byte budget.
* Extraction validates every entry (see ``archive.py``); nothing is executed.
* Scans run in a background thread with subprocess timeouts.
* Temp directories are removed in a ``finally`` block.
* Secrets are redacted by Gitleaks before any report is written, and snippets
  are never logged.
"""

from __future__ import annotations

import shutil
import tempfile
import threading
import traceback
from pathlib import Path
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import db, engines
from .archive import ArchiveError, preflight_archive, safe_project_name, validate_and_extract
from .config import settings

app = FastAPI(
    title="Halfbaked API",
    version="0.2.0",
    description="Pre-deploy code audits: safe ZIP upload, static analysis, secret detection.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)

api = APIRouter(prefix="/api")
_CHUNK = 512 * 1024


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #

def _run_scan(scan_id: str, archive_path: Path, project: str) -> None:
    """Background worker. Always cleans up its temp directory."""
    tmp_root: Path | None = None
    try:
        db.update_scan(scan_id, status="running", stage="validating archive")
        tmp_root = Path(tempfile.mkdtemp(prefix="halfbaked-scan-"))
        extract_dir = tmp_root / "src"
        extract_dir.mkdir()

        report = validate_and_extract(archive_path, extract_dir, project)
        db.update_scan(
            scan_id,
            stage=f"analysing {len(report.scan_targets)} files",
            file_count=report.file_count,
            total_bytes=report.total_bytes,
        )

        outcome = engines.scan_directory(extract_dir, report.scan_targets)

        db.save_findings(scan_id, outcome["findings"])
        counts = outcome["counts"]
        db.update_scan(
            scan_id,
            status="complete",
            stage="complete",
            finished_at=db.now_iso(),
            score=outcome["score"],
            findings=len(outcome["findings"]),
            critical=counts["critical"],
            high=counts["high"],
            medium=counts["medium"],
            low=counts["low"],
            info=counts["info"],
            engine_mode=outcome["engine_mode"],
            engines=outcome["engines"],
            warnings=outcome["warnings"] + report.warnings[:8],
        )
    except ArchiveError as exc:
        db.update_scan(scan_id, status="failed", stage="rejected", finished_at=db.now_iso(), error=str(exc))
    except Exception:  # noqa: BLE001 - never surface internals to the client
        traceback.print_exc()
        db.update_scan(
            scan_id, status="failed", stage="error", finished_at=db.now_iso(),
            error="Scan failed due to an internal error. The archive was removed.",
        )
    finally:
        if tmp_root is not None:
            shutil.rmtree(tmp_root, ignore_errors=True)
        archive_path.unlink(missing_ok=True)


def _not_found() -> HTTPException:
    return HTTPException(status_code=404, detail="Scan not found.")


# --------------------------------------------------------------------------- #
# routes
# --------------------------------------------------------------------------- #

@api.get("/health")
def health() -> dict[str, Any]:
    """Liveness + capability probe.

    Must be fast: it is polled by the dev runner and the UI. Engine versions are
    resolved once via ``probe_version`` (cached), never by spawning Semgrep on
    every request.
    """
    engine_list = [
        {"name": name, "available": engines.find_binary(name) is not None,
         "version": engines.probe_version(name)}
        for name in ("semgrep", "gitleaks")
    ]
    return {
        "status": "ok",
        "version": app.version,
        "capabilities": {"scanning": True, "uploads": True, "persistence": True},
        "engines": engine_list,
        "limits": {
            "max_upload_mb": round(settings.max_upload_bytes / (1024 * 1024), 1),
            "max_files": settings.max_files,
            "scan_timeout_s": settings.scan_timeout_seconds,
        },
        "notice": (
            "Scans run Semgrep and Gitleaks when available. Missing engines fall back to a "
            "labelled heuristic pass; scans are marked degraded."
        ),
    }


@api.post("/scans", status_code=202)
def upload_scan(file: UploadFile = File(...)) -> dict[str, Any]:
    filename = file.filename or "upload.zip"
    if not filename.lower().endswith(".zip"):
        raise HTTPException(status_code=415, detail="Only .zip archives are accepted.")

    project = safe_project_name(filename)
    fd, tmp_name = tempfile.mkstemp(prefix="halfbaked-upload-", suffix=".zip")
    tmp_path = Path(tmp_name)
    total = 0
    try:
        with open(fd, "wb", closefd=True) as out:
            while True:
                chunk = file.file.read(_CHUNK)
                if not chunk:
                    break
                total += len(chunk)
                if total > settings.max_upload_bytes:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Archive exceeds the {settings.max_upload_bytes // (1024 * 1024)} MB limit.",
                    )
                out.write(chunk)
        if total == 0:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    except HTTPException:
        tmp_path.unlink(missing_ok=True)
        raise
    except OSError:
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Upload could not be stored.")
    finally:
        file.file.close()

    # Pre-flight: validate structure *and* safety before queueing any work, so
    # a traversal or zip-bomb archive gets a clear 400 instead of a scan that
    # is accepted and then quietly fails.
    import zipfile

    try:
        with zipfile.ZipFile(tmp_path) as zf:
            entries = zf.infolist()
            declared = sum(max(i.file_size, 0) for i in entries)
    except zipfile.BadZipFile:
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="File is not a valid ZIP archive.") from None

    if not entries:
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="Archive is empty.")
    if declared > settings.max_extracted_bytes:
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=413, detail="Archive expands beyond the extraction limit.")

    try:
        preflight = preflight_archive(tmp_path)
    except ArchiveError as exc:
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=str(exc)) from None

    scan_id = db.create_scan(project, len(preflight), declared)
    threading.Thread(target=_run_scan, args=(scan_id, tmp_path, project), daemon=True).start()

    return {
        "id": scan_id,
        "project": project,
        "status": "queued",
        "uploaded_bytes": total,
        "entries": len(preflight),
        "message": "Archive accepted. Scan queued.",
    }


@api.get("/scans")
def scans_list(limit: int = Query(30, ge=1, le=200), offset: int = Query(0, ge=0)) -> dict[str, Any]:
    items = db.list_scans(limit=limit, offset=offset)
    return {"items": items, "total": db.count_scans(), "source": "database"}


@api.get("/scans/{scan_id}")
def scan_detail(scan_id: str) -> dict[str, Any]:
    scan = db.get_scan(scan_id)
    if not scan:
        raise _not_found()
    return scan


@api.get("/scans/{scan_id}/findings")
def scan_findings(
    scan_id: str,
    severity: str | None = Query(None),
    category: str | None = Query(None),
    q: str | None = Query(None),
) -> dict[str, Any]:
    scan = db.get_scan(scan_id)
    if not scan:
        raise _not_found()

    items = db.get_findings(scan_id)
    severities = {s.strip().lower() for s in severity.split(",")} if severity else None
    categories = {c.strip().lower() for c in category.split(",")} if category else None

    if severities:
        items = [f for f in items if f["severity"] in severities]
    if categories:
        items = [f for f in items if f["category"].lower() in categories]
    if q:
        needle = q.lower()
        items = [
            f for f in items
            if needle in f["title"].lower() or needle in f["path"].lower() or needle in f["rule"].lower()
        ]

    return {
        "scan_id": scan_id,
        "scan_status": scan["status"],
        "total": len(items),
        "items": items,
    }


@api.delete("/scans/{scan_id}")
def delete_scan(scan_id: str) -> JSONResponse:
    if not db.delete_scan(scan_id):
        raise _not_found()
    return JSONResponse({"deleted": scan_id})


@api.get("/stats")
def stats(days: int = Query(30, ge=1, le=365)) -> dict[str, Any]:
    """Dashboard aggregates. ``days`` sets the activity window only."""
    return db.stats(days)


@app.exception_handler(ArchiveError)
def archive_error_handler(_, exc: ArchiveError) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.get("/api/scans/{scan_id}/download")
def download_report(scan_id: str) -> JSONResponse:
    """JSON report suitable for saving from the results page."""
    scan = db.get_scan(scan_id)
    if not scan:
        raise _not_found()
    findings = db.get_findings(scan_id)
    filename = f"halfbaked-{scan['project']}-{scan_id}.json"
    return JSONResponse(
        {"scan": scan, "findings": findings},
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"},
    )


app.include_router(api)
