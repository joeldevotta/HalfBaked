"""SQLite persistence. One file, WAL mode, created on demand.

The database stores scan metadata and findings only. Uploaded source is never
persisted: archives are written to a temp directory, scanned, and deleted.
"""

from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Iterable

from .config import settings

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS scans (
    id            TEXT PRIMARY KEY,
    project       TEXT NOT NULL,
    status        TEXT NOT NULL,            -- queued | running | complete | failed
    stage         TEXT NOT NULL DEFAULT '', -- human readable progress
    created_at    TEXT NOT NULL,
    finished_at   TEXT,
    file_count    INTEGER NOT NULL DEFAULT 0,
    total_bytes   INTEGER NOT NULL DEFAULT 0,
    score         INTEGER,
    findings      INTEGER NOT NULL DEFAULT 0,
    critical      INTEGER NOT NULL DEFAULT 0,
    high          INTEGER NOT NULL DEFAULT 0,
    medium        INTEGER NOT NULL DEFAULT 0,
    low           INTEGER NOT NULL DEFAULT 0,
    info          INTEGER NOT NULL DEFAULT 0,
    engine_mode   TEXT NOT NULL DEFAULT 'unknown',
    engines       TEXT NOT NULL DEFAULT '{}',
    warnings      TEXT NOT NULL DEFAULT '[]',
    error         TEXT
);

CREATE TABLE IF NOT EXISTS findings (
    id          TEXT PRIMARY KEY,
    scan_id     TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    rule        TEXT NOT NULL,
    title       TEXT NOT NULL,
    severity    TEXT NOT NULL,
    category    TEXT NOT NULL,
    path        TEXT NOT NULL,
    line        INTEGER NOT NULL,
    end_line    INTEGER,
    explanation TEXT NOT NULL,
    fix         TEXT NOT NULL,
    snippet     TEXT,
    engine      TEXT NOT NULL,
    cwe         TEXT,
    confidence  TEXT
);

CREATE INDEX IF NOT EXISTS idx_findings_scan ON findings(scan_id);
CREATE INDEX IF NOT EXISTS idx_scans_created ON scans(created_at DESC);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connect() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        settings.data_dir.mkdir(parents=True, exist_ok=True)
        _conn = sqlite3.connect(settings.db_path, check_same_thread=False)
        _conn.row_factory = sqlite3.Row
        _conn.execute("PRAGMA journal_mode=WAL")
        _conn.execute("PRAGMA foreign_keys=ON")
        _conn.executescript(SCHEMA)
        _conn.commit()
    return _conn


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:10]}"


def create_scan(project: str, file_count: int, total_bytes: int) -> str:
    scan_id = new_id("scn")
    with _lock:
        db = connect()
        db.execute(
            """INSERT INTO scans (id, project, status, stage, created_at, file_count, total_bytes)
               VALUES (?, ?, 'queued', 'queued', ?, ?, ?)""",
            (scan_id, project, now_iso(), file_count, total_bytes),
        )
        db.commit()
    return scan_id


def update_scan(scan_id: str, **fields: Any) -> None:
    if not fields:
        return
    allowed = {
        "status", "stage", "finished_at", "score", "findings", "critical", "high",
        "medium", "low", "info", "engine_mode", "engines", "warnings", "error",
    }
    fields = {k: v for k, v in fields.items() if k in allowed}
    for key in ("engines", "warnings"):
        if key in fields and not isinstance(fields[key], str):
            fields[key] = json.dumps(fields[key])
    cols = ", ".join(f"{k} = ?" for k in fields)
    with _lock:
        db = connect()
        db.execute(f"UPDATE scans SET {cols} WHERE id = ?", (*fields.values(), scan_id))
        db.commit()


def save_findings(scan_id: str, findings: Iterable[dict[str, Any]]) -> int:
    rows = []
    for f in findings:
        rows.append(
            (
                new_id("fnd"),
                scan_id,
                f["rule"],
                f["title"],
                f["severity"],
                f["category"],
                f["path"],
                f["line"],
                f.get("end_line"),
                f["explanation"],
                f["fix"],
                f.get("snippet"),
                f["engine"],
                f.get("cwe"),
                f.get("confidence"),
            )
        )
    if not rows:
        return 0
    with _lock:
        db = connect()
        db.executemany(
            """INSERT INTO findings (id, scan_id, rule, title, severity, category, path, line,
                end_line, explanation, fix, snippet, engine, cwe, confidence)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            rows,
        )
        db.commit()
    return len(rows)


def list_scans(limit: int = 50, offset: int = 0) -> list[dict[str, Any]]:
    db = connect()
    rows = db.execute(
        "SELECT * FROM scans ORDER BY created_at DESC LIMIT ? OFFSET ?", (limit, offset)
    ).fetchall()
    return [_scan_row(r) for r in rows]


def stats() -> dict[str, Any]:
    db = connect()
    row = db.execute(
        """SELECT COUNT(*) AS scans,
                  COALESCE(SUM(findings),0) AS findings,
                  COALESCE(SUM(critical),0) AS critical,
                  COALESCE(SUM(high),0) AS high,
                  COALESCE(SUM(medium),0) AS medium,
                  COALESCE(SUM(low),0) AS low,
                  COALESCE(SUM(info),0) AS info
           FROM scans WHERE status = 'complete'"""
    ).fetchone()
    projects = db.execute("SELECT COUNT(DISTINCT project) AS p FROM scans").fetchone()["p"]
    return {
        "projects": projects,
        "scans": row["scans"],
        "findings": row["findings"],
        "critical": row["critical"],
        "high": row["high"],
        "medium": row["medium"],
        "low": row["low"],
        "info": row["info"],
    }


def get_scan(scan_id: str) -> dict[str, Any] | None:
    db = connect()
    row = db.execute("SELECT * FROM scans WHERE id = ?", (scan_id,)).fetchone()
    return _scan_row(row) if row else None


def get_findings(scan_id: str) -> list[dict[str, Any]]:
    db = connect()
    rows = db.execute(
        """SELECT * FROM findings WHERE scan_id = ?
           ORDER BY CASE severity
                WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2
                WHEN 'low' THEN 3 ELSE 4 END, path, line""",
        (scan_id,),
    ).fetchall()
    return [dict(r) for r in rows]


def delete_scan(scan_id: str) -> bool:
    with _lock:
        db = connect()
        cur = db.execute("DELETE FROM scans WHERE id = ?", (scan_id,))
        db.commit()
    return cur.rowcount > 0


def _scan_row(row: sqlite3.Row) -> dict[str, Any]:
    data = dict(row)
    data["engines"] = json.loads(data.get("engines") or "{}")
    data["warnings"] = json.loads(data.get("warnings") or "[]")
    return data
