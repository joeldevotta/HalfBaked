"""Run the API with the project's virtualenv on :8000."""

from __future__ import annotations

import uvicorn

from backend.app.config import settings

if __name__ == "__main__":
    print(f"[halfbaked] sqlite: {settings.db_path}")
    print(f"[halfbaked] max upload: {settings.max_upload_bytes / (1024 * 1024):.0f} MB")
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=8000, reload=False)
