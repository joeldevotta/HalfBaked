"""SQLite persistence. One file, WAL mode, created on demand.

The database stores scan metadata and findings only. Uploaded source is never
persisted: archives are written to a temp directory, scanned, and deleted.
"""

from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Iterable

from .config import settings

_lock = threading.Lock()
_init_lock = threading.Lock()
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
"""

# Indexes are created after migration: idx_scans_created references created_at,
# which an older database may not have yet.
INDEXES = """
CREATE INDEX IF NOT EXISTS idx_findings_scan ON findings(scan_id);
CREATE INDEX IF NOT EXISTS idx_scans_created ON scans(created_at DESC);
"""

# Columns added after the first release. ``CREATE TABLE IF NOT EXISTS`` never
# alters a table that already exists, so a database created by an older build
# would be missing the newer columns and every query naming them would fail.
# ``_migrate`` adds just these, in place.
_ADDED_COLUMNS: dict[str, dict[str, str]] = {
    "scans": {
        "stage": "TEXT NOT NULL DEFAULT ''",
        "created_at": "TEXT NOT NULL DEFAULT ''",
        "finished_at": "TEXT",
        "file_count": "INTEGER NOT NULL DEFAULT 0",
        "total_bytes": "INTEGER NOT NULL DEFAULT 0",
        "score": "INTEGER",
        "findings": "INTEGER NOT NULL DEFAULT 0",
        "critical": "INTEGER NOT NULL DEFAULT 0",
        "high": "INTEGER NOT NULL DEFAULT 0",
        "medium": "INTEGER NOT NULL DEFAULT 0",
        "low": "INTEGER NOT NULL DEFAULT 0",
        "info": "INTEGER NOT NULL DEFAULT 0",
        "engine_mode": "TEXT NOT NULL DEFAULT 'unknown'",
        "engines": "TEXT NOT NULL DEFAULT '{}'",
        "warnings": "TEXT NOT NULL DEFAULT '[]'",
        "error": "TEXT",
    },
    "findings": {
        "end_line": "INTEGER",
        "explanation": "TEXT NOT NULL DEFAULT ''",
        "fix": "TEXT NOT NULL DEFAULT ''",
        "snippet": "TEXT",
        "engine": "TEXT NOT NULL DEFAULT 'unknown'",
        "cwe": "TEXT",
        "confidence": "TEXT",
    },
}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _migrate(conn: sqlite3.Connection) -> None:
    """Add missing columns to existing tables.

    Additive only: no rows, tables or columns are ever dropped or rewritten, and
    it is a no-op on a current schema. Each column is added only when absent,
    because ``ALTER TABLE ADD COLUMN`` fails if the column already exists.
    """
    for table, columns in _ADDED_COLUMNS.items():
        have = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}
        if not have:  # table does not exist yet; SCHEMA will create it
            continue
        for name, ddl in columns.items():
            if name not in have:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}")
    # Rows written before created_at existed would otherwise have an empty date,
    # which breaks the activity chart and the newest-first ordering.
    if "created_at" in {row["name"] for row in conn.execute("PRAGMA table_info(scans)")}:
        conn.execute("UPDATE scans SET created_at = COALESCE(finished_at, ?) WHERE created_at = ''", (now_iso(),))

    # Older builds never stored per-scan counters, so legacy scans would report
    # zero findings even though their findings rows are intact. Recompute the
    # counters from those rows. Only derived summary columns are written; no
    # scan or finding is deleted or altered.
    scans_cols = {row["name"] for row in conn.execute("PRAGMA table_info(scans)")}
    if {"findings", *_SEVERITIES} <= scans_cols:
        conn.execute(
            """UPDATE scans SET
                   findings = COALESCE((SELECT COUNT(*) FROM findings f WHERE f.scan_id = scans.id), 0),
                   critical = COALESCE((SELECT COUNT(*) FROM findings f WHERE f.scan_id = scans.id AND f.severity='critical'), 0),
                   high     = COALESCE((SELECT COUNT(*) FROM findings f WHERE f.scan_id = scans.id AND f.severity='high'), 0),
                   medium   = COALESCE((SELECT COUNT(*) FROM findings f WHERE f.scan_id = scans.id AND f.severity='medium'), 0),
                   low      = COALESCE((SELECT COUNT(*) FROM findings f WHERE f.scan_id = scans.id AND f.severity='low'), 0),
                   info     = COALESCE((SELECT COUNT(*) FROM findings f WHERE f.scan_id = scans.id AND f.severity='info'), 0)
               WHERE findings = 0 AND EXISTS (SELECT 1 FROM findings f WHERE f.scan_id = scans.id)"""
        )


def connect() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        with _init_lock:
            if _conn is None:
                settings.data_dir.mkdir(parents=True, exist_ok=True)
                conn = sqlite3.connect(settings.db_path, check_same_thread=False)
                conn.row_factory = sqlite3.Row
                conn.execute("PRAGMA journal_mode=WAL")
                conn.execute("PRAGMA foreign_keys=ON")
                conn.executescript(SCHEMA)   # creates missing tables only
                _migrate(conn)               # upgrades existing ones in place
                conn.executescript(INDEXES)  # after migration: needs created_at
                conn.commit()
                _conn = conn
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


_SEVERITIES = ("critical", "high", "medium", "low", "info")


def _sev_rank(col: str) -> str:
    return f"CASE {col} WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END"


def _activity(db: sqlite3.Connection, days: int) -> list[dict[str, Any]]:
    """Scans and findings per bucket over the last ``days`` days (UTC).

    Daily buckets up to 31 days, weekly beyond that. Empty buckets are filled in
    so the chart axis is continuous even when nothing was scanned.
    """
    start = datetime.now(timezone.utc).date() - timedelta(days=days - 1)
    step = 1 if days <= 31 else 7
    n = -(-days // step)
    buckets: list[dict[str, Any]] = []
    for i in range(n):
        d = start + timedelta(days=i * step)
        buckets.append(
            {"date": d.isoformat(), "label": f"{d:%b} {d.day}", "scans": 0, "findings": 0, "critical": 0, "high": 0}
        )
    rows = db.execute(
        """SELECT substr(created_at, 1, 10) AS d,
                  COUNT(*) AS scans,
                  COALESCE(SUM(findings), 0) AS findings,
                  COALESCE(SUM(critical), 0) AS critical,
                  COALESCE(SUM(high), 0) AS high
           FROM scans WHERE substr(created_at, 1, 10) >= ? GROUP BY d""",
        (start.isoformat(),),
    ).fetchall()
    for r in rows:
        try:
            idx = (date.fromisoformat(r["d"]) - start).days // step
        except (ValueError, TypeError):
            continue
        if 0 <= idx < n:
            b = buckets[idx]
            for k in ("scans", "findings", "critical", "high"):
                b[k] += r[k]
    return buckets


def stats(days: int = 30) -> dict[str, Any]:
    """Everything the dashboard shows, computed from the scans/findings tables.

    Counters, severity mix, categories and top rules are all-time (completed
    scans only for finding data); ``activity`` covers the last ``days`` days.
    """
    db = connect()
    t = db.execute(
        """SELECT COUNT(*) AS scans,
                  COALESCE(SUM(status = 'complete'), 0) AS completed,
                  COALESCE(SUM(status = 'failed'), 0) AS failed,
                  COALESCE(SUM(status IN ('queued', 'running')), 0) AS running,
                  COUNT(DISTINCT project) AS projects,
                  MAX(created_at) AS last_scan_at
           FROM scans"""
    ).fetchone()
    c = db.execute(
        """SELECT COALESCE(SUM(findings), 0) AS findings,
                  COALESCE(SUM(critical), 0) AS critical,
                  COALESCE(SUM(high), 0) AS high,
                  COALESCE(SUM(medium), 0) AS medium,
                  COALESCE(SUM(low), 0) AS low,
                  COALESCE(SUM(info), 0) AS info,
                  COALESCE(SUM(file_count), 0) AS files,
                  AVG(score) AS avg_score,
                  AVG((julianday(finished_at) - julianday(created_at)) * 86400.0) AS avg_seconds
           FROM scans WHERE status = 'complete'"""
    ).fetchone()
    top_rules = db.execute(
        f"""SELECT f.rule AS rule, MAX(f.category) AS category, COUNT(*) AS count,
                   MIN({_sev_rank('f.severity')}) AS sev
            FROM findings f JOIN scans s ON s.id = f.scan_id
            WHERE s.status = 'complete'
            GROUP BY f.rule ORDER BY count DESC, sev ASC, f.rule LIMIT 6"""
    ).fetchall()
    rules_total = db.execute(
        "SELECT COUNT(DISTINCT f.rule) AS n FROM findings f JOIN scans s ON s.id = f.scan_id WHERE s.status = 'complete'"
    ).fetchone()["n"]
    categories = db.execute(
        """SELECT f.category AS category, COUNT(*) AS count
           FROM findings f JOIN scans s ON s.id = f.scan_id
           WHERE s.status = 'complete' GROUP BY f.category ORDER BY count DESC, f.category"""
    ).fetchall()

    return {
        "scans": t["scans"],
        "completed": t["completed"],
        "failed": t["failed"],
        "running": t["running"],
        "projects": t["projects"],
        "last_scan_at": t["last_scan_at"],
        **{k: c[k] for k in ("findings", *_SEVERITIES, "files")},
        "avg_score": None if c["avg_score"] is None else round(c["avg_score"]),
        "avg_scan_seconds": None if c["avg_seconds"] is None else round(c["avg_seconds"], 1),
        "window_days": days,
        "activity": _activity(db, days),
        "top_rules": [
            {"rule": r["rule"], "category": r["category"], "count": r["count"], "severity": _SEVERITIES[r["sev"]]}
            for r in top_rules
        ],
        "rules_total": rules_total,
        "categories": [{"category": r["category"], "count": r["count"]} for r in categories],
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
