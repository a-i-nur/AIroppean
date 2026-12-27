from __future__ import annotations

import os
from collections.abc import Generator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.db import configure_database, get_engine, get_session_factory
from app.main import create_app

API_DIR = Path(__file__).resolve().parent.parent


def _alembic_config(database_url: str) -> Config:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", database_url)
    return cfg


def get_test_database_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL") or os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("Set TEST_DATABASE_URL or DATABASE_URL to run PostgreSQL integration tests.")
    return url


@pytest.fixture()
def clean_postgres() -> Generator[str, None, None]:
    database_url = get_test_database_url()
    engine = configure_database(database_url)

    with engine.begin() as conn:
        conn.execute(text("DROP TABLE IF EXISTS example_versions CASCADE"))
        conn.execute(text("DROP TABLE IF EXISTS examples CASCADE"))
        conn.execute(text("DROP TABLE IF EXISTS alembic_version CASCADE"))

    cfg = _alembic_config(database_url)
    command.upgrade(cfg, "head")

    yield database_url

    get_engine().dispose()


@pytest.fixture()
def client(clean_postgres: str) -> Generator[TestClient, None, None]:
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def db_session(clean_postgres: str):
    session = get_session_factory()()
    try:
        yield session
    finally:
        session.close()
