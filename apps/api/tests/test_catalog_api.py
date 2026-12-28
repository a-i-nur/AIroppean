from __future__ import annotations

from alembic import command
from fastapi.testclient import TestClient
from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.catalog import upsert_example_version
from app.db import get_engine
from app.seed import seed_catalog
from tests.conftest import _alembic_config

SAMPLE_HTML_V1 = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Reading Log</title>
</head>
<body><main><h1>Reading Log v1</h1></main></body>
</html>
"""

SAMPLE_HTML_V2 = SAMPLE_HTML_V1.replace("Reading Log v1", "Reading Log v2")


def test_repeatable_alembic_migrations_on_clean_postgres(clean_postgres: str) -> None:
    cfg = _alembic_config(clean_postgres)
    inspector = inspect(get_engine())
    assert {"examples", "example_versions"}.issubset(set(inspector.get_table_names()))

    command.downgrade(cfg, "base")
    inspector = inspect(get_engine())
    assert "examples" not in inspector.get_table_names()
    assert "example_versions" not in inspector.get_table_names()

    command.upgrade(cfg, "head")
    inspector = inspect(get_engine())
    assert {"examples", "example_versions"}.issubset(set(inspector.get_table_names()))


def test_write_versioned_example_and_read_through_api(
    client: TestClient,
    db_session: Session,
) -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "database": "ok"}

    manifest = {
        "schemaVersion": 1,
        "id": "reading-log",
        "name": "Reading Log",
        "entry": "index.html",
        "dataSchema": "json-v1",
    }
    upsert_example_version(
        db_session,
        slug="reading-log",
        name="Reading Log",
        summary="Track books and notes offline.",
        version="1.0.0",
        manifest=manifest,
        html=SAMPLE_HTML_V1,
        sample_data={"books": []},
    )
    upsert_example_version(
        db_session,
        slug="reading-log",
        name="Reading Log",
        summary="Track books and notes offline.",
        version="1.1.0",
        manifest=manifest,
        html=SAMPLE_HTML_V2,
        sample_data={"books": [{"title": "Clean Architecture"}]},
    )
    upsert_example_version(
        db_session,
        slug="internal-draft",
        name="Internal Draft",
        summary="Not published yet.",
        version="0.1.0",
        manifest={**manifest, "id": "internal-draft", "name": "Internal Draft"},
        html=SAMPLE_HTML_V1,
        is_published=False,
    )
    db_session.commit()

    list_resp = client.get("/api/examples")
    assert list_resp.status_code == 200
    examples = list_resp.json()["examples"]
    assert len(examples) == 1
    assert examples[0]["slug"] == "reading-log"
    assert examples[0]["version"] == "1.1.0"
    assert examples[0]["dataSchema"] == "json-v1"
    assert examples[0]["url"] == "/api/examples/reading-log"

    detail_resp = client.get("/api/examples/reading-log")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["slug"] == "reading-log"
    assert detail["version"] == "1.1.0"
    assert detail["manifest"] == manifest
    assert "Reading Log v2" in detail["html"]
    assert detail["sampleData"] == {"books": [{"title": "Clean Architecture"}]}
    assert len(detail["versions"]) == 2
    assert sum(1 for item in detail["versions"] if item["isCurrent"]) == 1

    # Unpublished and unknown examples return 404
    assert client.get("/api/examples/internal-draft").status_code == 404
    assert client.get("/api/examples/does-not-exist").status_code == 404

    # Invalid slug and invalid category query return 422
    assert client.get("/api/examples/Invalid_Slug").status_code == 422
    assert client.get("/api/examples?category=INVALID!").status_code == 422


EXPECTED_SEED_SLUGS = [
    "atlas-of-small-wins",
    "dental-journal",
    "doomsday-watchlist",
    "feynman",
    "frankfurt-housing",
    "longer-and-better",
    "software-engineer-resume",
]


def test_idempotent_seeding(client: TestClient, db_session: Session) -> None:
    # Retired slugs left in an existing database are unpublished on seed.
    upsert_example_version(
        db_session,
        slug="week",
        name="Weekly Planner",
        summary="Retired sample.",
        version="1.0.0",
        manifest={
            "schemaVersion": 1,
            "id": "week",
            "name": "Weekly Planner",
            "entry": "index.html",
            "dataSchema": "json-v1",
        },
        html=SAMPLE_HTML_V1,
    )
    db_session.commit()

    assert seed_catalog(db_session) == len(EXPECTED_SEED_SLUGS)
    assert seed_catalog(db_session) == len(EXPECTED_SEED_SLUGS)

    resp = client.get("/api/examples")
    assert resp.status_code == 200
    slugs = [item["slug"] for item in resp.json()["examples"]]
    assert slugs == EXPECTED_SEED_SLUGS

    template_resp = client.get("/api/examples?category=template")
    assert template_resp.status_code == 200
    assert [item["slug"] for item in template_resp.json()["examples"]] == EXPECTED_SEED_SLUGS
