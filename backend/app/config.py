"""Runtime configuration. Everything is overridable by environment variable."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.getenv("HALFBAKED_DATA_DIR", PROJECT_ROOT / "backend" / "data"))


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, ""))
    except ValueError:
        return default


def _bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    # Uploads
    max_upload_bytes: int = _int("HALFBAKED_MAX_UPLOAD_BYTES", 25 * 1024 * 1024)
    max_extracted_bytes: int = _int("HALFBAKED_MAX_EXTRACTED_BYTES", 150 * 1024 * 1024)
    max_files: int = _int("HALFBAKED_MAX_FILES", 4000)
    max_compression_ratio: float = 120.0
    max_path_depth: int = 12
    max_name_length: int = 180

    # Engines
    scan_timeout_seconds: int = _int("HALFBAKED_SCAN_TIMEOUT", 120)
    semgrep_timeout_seconds: int = _int("HALFBAKED_SEMGREP_TIMEOUT", 90)
    gitleaks_timeout_seconds: int = _int("HALFBAKED_GITLEAKS_TIMEOUT", 60)
    semgrep_config: str = os.getenv("HALFBAKED_SEMGREP_CONFIG", "p/default")
    max_findings: int = _int("HALFBAKED_MAX_FINDINGS", 2000)
    allow_network_rules: bool = _bool("HALFBAKED_ALLOW_NETWORK_RULES", True)

    # Storage
    data_dir: Path = field(default_factory=lambda: DATA_DIR)
    retention_hours: int = _int("HALFBAKED_RETENTION_HOURS", 0)  # 0 = keep until deleted

    # CORS for the Vite dev server
    cors_origins: tuple[str, ...] = (
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    )

    @property
    def db_path(self) -> Path:
        return self.data_dir / "halfbaked.sqlite3"


settings = Settings()
