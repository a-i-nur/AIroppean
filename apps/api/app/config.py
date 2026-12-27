from __future__ import annotations

import os
from pathlib import Path

DEFAULT_DATABASE_URL = "postgresql+psycopg://airoppean:airoppean@postgres:5432/airoppean"


def get_database_url() -> str:
    return os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL)


def get_docs_dir() -> Path:
    configured = os.environ.get("AIROPPEAN_DOCS_DIR")
    if configured:
        return Path(configured)

    # In the Docker image, docs live at /app/docs; in a repo checkout, at <repo>/docs.
    app_root = Path(__file__).resolve().parent.parent
    local_docs = app_root / "docs"
    if local_docs.is_dir():
        return local_docs
    return app_root.parent.parent / "docs"
