"""Safe archive handling.

Threat model
------------
An uploaded ZIP is untrusted input. This module defends against:

* path traversal (`../`, absolute paths, backslashes, drive letters, NUL)
* symlink and special-file entries (we never create links, only regular files)
* zip bombs (entry count, per-entry and total uncompressed budget, ratio check)
* zip-slip via weird names (we never call ``extractall``; paths are rebuilt
  from validated segments and re-checked against the destination root)
* oversized uploads (streamed with a hard byte budget, never trusting
  Content-Length)

Source code is never imported, executed, or handed to a shell. Files are only
ever read as bytes and passed as paths to the scanner binaries.
"""

from __future__ import annotations

import re
import stat
import zipfile
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath

from .config import settings

# Directories that never contain the user's first-party source.
SKIP_DIRS = {
    "node_modules", ".git", ".hg", ".svn", ".venv", "venv", "__pycache__",
    "dist", "build", ".next", ".nuxt", ".cache", "target", "vendor",
    "coverage", ".idea", ".vscode", "bower_components", ".terraform",
}

# Extensions worth scanning. Everything else is still extracted (safely) so
# reports can reference it, but is not handed to the analysis engines.
CODE_EXTENSIONS = {
    ".py", ".pyi", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts",
    ".go", ".rb", ".php", ".java", ".kt", ".kts", ".scala", ".cs", ".fs", ".vb",
    ".c", ".h", ".cc", ".cpp", ".hpp", ".cxx", ".hxx", ".m", ".mm", ".rs", ".swift",
    ".sh", ".bash", ".zsh", ".fish", ".ps1", ".bat", ".cmd", ".sql", ".graphql",
    ".html", ".htm", ".vue", ".svelte", ".astro", ".ejs", ".hbs",
    ".yml", ".yaml", ".json", ".toml", ".ini", ".cfg", ".conf", ".env", ".properties",
    ".xml", ".tf", ".tfvars", ".dockerfile", ".md", ".txt", ".lock", ".gradle",
}
CODE_FILENAMES = {
    "dockerfile", "makefile", "procfile", "gemfile", "rakefile", "jenkinsfile",
    ".env", ".env.local", ".env.production", ".env.development", "requirements.txt",
    "go.mod", "cargo.toml", "composer.json", "package.json",
}

MAX_ENTRY_BYTES = 5 * 1024 * 1024
_CHUNK = 64 * 1024
_DRIVE = re.compile(r"^[a-zA-Z]:")


class ArchiveError(ValueError):
    """Raised when an archive is unsafe or unusable. Message is user-safe."""


@dataclass
class ArchiveReport:
    project: str
    file_count: int = 0
    total_bytes: int = 0
    skipped_entries: int = 0
    scan_targets: list[Path] = field(default_factory=list)
    root: Path | None = None
    warnings: list[str] = field(default_factory=list)
    truncated: bool = False


def safe_project_name(raw: str) -> str:
    """Derive a display name from an uploaded filename."""
    stem = Path(raw).name
    if stem.lower().endswith(".zip"):
        stem = stem[:-4]
    stem = re.sub(r"[^A-Za-z0-9._-]+", "-", stem).strip("-._")
    return (stem[:60] or "uploaded-archive")


def _reject_reason(name: str) -> str | None:
    if not name or name.endswith("/"):
        return None
    if "\x00" in name:
        return "archive contains a NUL byte in a filename"
    if "\\" in name:
        return "archive contains backslash-separated paths"
    if name.startswith("/") or _DRIVE.match(name):
        return "archive contains an absolute path"
    parts = PurePosixPath(name).parts
    if ".." in parts:
        return "archive contains a path traversal entry"
    if len(parts) > settings.max_path_depth:
        return "archive nests files too deeply"
    if len(name) > settings.max_name_length:
        return "archive contains an overlong filename"
    return None


def _is_symlink(info: zipfile.ZipInfo) -> bool:
    mode = info.external_attr >> 16
    return bool(mode) and stat.S_ISLNK(mode)


def _wanted_for_scan(rel: PurePosixPath) -> bool:
    if any(part.lower() in SKIP_DIRS for part in rel.parts[:-1]):
        return False
    name = rel.name.lower()
    if name in CODE_FILENAMES:
        return True
    return rel.suffix.lower() in CODE_EXTENSIONS


def preflight_archive(zip_path: Path) -> list[str]:
    """Structural + safety validation without writing anything to disk.

    The same rules as extraction (traversal, symlinks, nesting, bombs), run
    against the entry list so the API can reject bad archives with a 400 before
    a background scan is ever queued. Returns the relative paths that would be
    scanned.
    """
    try:
        zf = zipfile.ZipFile(zip_path)
    except zipfile.BadZipFile as exc:
        raise ArchiveError("File is not a valid ZIP archive.") from exc

    with zf:
        infos = zf.infolist()
        if not infos:
            raise ArchiveError("Archive is empty.")
        if len(infos) > settings.max_files:
            raise ArchiveError(f"Archive has too many entries (limit {settings.max_files}).")

        declared = sum(max(i.file_size, 0) for i in infos)
        if declared > settings.max_extracted_bytes:
            raise ArchiveError("Archive expands beyond the size limit.")

        targets: list[str] = []
        for info in infos:
            if info.is_dir():
                continue
            reason = _reject_reason(info.filename)
            if reason:
                raise ArchiveError(f"Rejected archive: {reason}.")
            if _is_symlink(info):
                raise ArchiveError("Rejected archive: symbolic links are not allowed.")
            if info.flag_bits & 0x1:
                raise ArchiveError("Rejected archive: encrypted entries are not supported.")

            rel = PurePosixPath(info.filename)
            if rel.suffix.lower() in {".zip", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".7z", ".rar"}:
                raise ArchiveError("Rejected archive: nested archives are not allowed.")
            if info.file_size > 1024 * 1024 and info.compress_size > 0:
                if info.file_size / info.compress_size > settings.max_compression_ratio:
                    raise ArchiveError("Rejected archive: suspicious compression ratio (possible zip bomb).")
            if any(part.lower() in SKIP_DIRS for part in rel.parts[:-1]):
                continue
            if _wanted_for_scan(rel):
                targets.append(rel.as_posix())

        # Reject unreadable archives (bad CRC) before spending scan time.
        bad = zf.testzip()
        if bad is not None:
            raise ArchiveError("Rejected archive: corrupt entry or bad checksum.")

    if not targets:
        raise ArchiveError("No supported source files found in the archive.")
    return targets


def validate_and_extract(zip_path: Path, dest: Path, project: str) -> ArchiveReport:
    """Validate a ZIP and extract regular files into ``dest``.

    Raises ArchiveError with a user-safe message on any unsafe condition.
    Partial extraction is cleaned up by the caller's temp-directory context.
    """
    report = ArchiveReport(project=project)

    try:
        zf = zipfile.ZipFile(zip_path)
    except zipfile.BadZipFile as exc:
        raise ArchiveError("File is not a valid ZIP archive.") from exc
    except OSError as exc:
        raise ArchiveError("Archive could not be read.") from exc

    with zf:
        infos = zf.infolist()
        if not infos:
            raise ArchiveError("Archive is empty.")
        if len(infos) > settings.max_files:
            raise ArchiveError(f"Archive has too many entries (limit {settings.max_files}).")

        dest_root = dest.resolve()
        declared_total = sum(max(i.file_size, 0) for i in infos)
        if declared_total > settings.max_extracted_bytes:
            raise ArchiveError("Archive expands beyond the size limit.")

        written_total = 0
        written_files = 0

        for info in infos:
            if info.is_dir():
                continue

            reason = _reject_reason(info.filename)
            if reason:
                raise ArchiveError(f"Rejected archive: {reason}.")
            if _is_symlink(info):
                raise ArchiveError("Rejected archive: symbolic links are not allowed.")
            if info.flag_bits & 0x1:
                raise ArchiveError("Rejected archive: encrypted entries are not supported.")

            rel = PurePosixPath(info.filename)

            # Reject nested archives outright: they are an evasion vector (hide
            # a secret inside bundle.zip) and we never recursively unpack.
            if rel.suffix.lower() in {".zip", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".7z", ".rar"}:
                raise ArchiveError("Rejected archive: nested archives are not allowed.")

            # Ratio check runs before the size skip, otherwise an oversized
            # zip-bomb entry is silently dropped instead of flagged.
            if info.file_size > 1024 * 1024 and info.compress_size > 0:
                ratio = info.file_size / info.compress_size
                if ratio > settings.max_compression_ratio:
                    raise ArchiveError("Rejected archive: suspicious compression ratio (possible zip bomb).")

            if any(part.lower() in SKIP_DIRS for part in rel.parts[:-1]):
                report.skipped_entries += 1
                continue

            if info.file_size > MAX_ENTRY_BYTES:
                report.skipped_entries += 1
                report.warnings.append(f"skipped oversized file: {rel}")
                continue

            target = dest_root.joinpath(*rel.parts)
            try:
                target.resolve().relative_to(dest_root)
            except ValueError as exc:
                raise ArchiveError("Rejected archive: path escapes extraction root.") from exc

            target.parent.mkdir(parents=True, exist_ok=True)

            # Read with a hard cap instead of trusting the declared size.
            try:
                with zf.open(info, "r") as src, open(target, "wb") as out:
                    remaining = MAX_ENTRY_BYTES
                    while True:
                        chunk = src.read(_CHUNK)
                        if not chunk:
                            break
                        remaining -= len(chunk)
                        if remaining < 0:
                            raise ArchiveError("Rejected archive: entry exceeded its declared size.")
                        written_total += len(chunk)
                        if written_total > settings.max_extracted_bytes:
                            raise ArchiveError("Archive expands beyond the size limit.")
                        out.write(chunk)
            except zipfile.BadZipFile as exc:
                raise ArchiveError("Rejected archive: corrupt entry or bad checksum.") from exc
            except RuntimeError as exc:
                # zipfile raises RuntimeError for encrypted entries in some cases
                raise ArchiveError("Rejected archive: unsupported or encrypted entry.") from exc

            written_files += 1
            if _wanted_for_scan(rel):
                report.scan_targets.append(target)

    report.file_count = written_files
    report.total_bytes = written_total
    if written_files == 0:
        raise ArchiveError("Archive contains no files to scan.")
    if not report.scan_targets:
        raise ArchiveError("No supported source files found in the archive.")
    report.root = dest
    return report
