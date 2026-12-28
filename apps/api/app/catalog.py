from __future__ import annotations

import hashlib
import json
import re
from typing import Any

from sqlalchemy import select, text, update
from sqlalchemy.orm import Session, selectinload

from app.models import Example, ExampleVersion
from app.schemas import (
    ExampleDetailResponse,
    ExampleSummary,
    ExampleVersionSummary,
)

SLUG_PATTERN = re.compile(r"^[a-z0-9-]+$")


def compute_bundle_sha256(manifest: dict[str, Any], html: str) -> str:
    canonical_manifest = json.dumps(manifest, sort_keys=True, separators=(",", ":"))
    digest = hashlib.sha256()
    digest.update(canonical_manifest.encode("utf-8"))
    digest.update(b"\n")
    digest.update(html.encode("utf-8"))
    return digest.hexdigest()


def check_database_health(db: Session) -> bool:
    result = db.execute(text("SELECT 1")).scalar_one()
    return result == 1


def list_published_examples(
    db: Session,
    *,
    category: str | None = None,
) -> list[ExampleSummary]:
    stmt = (
        select(Example, ExampleVersion)
        .join(ExampleVersion, ExampleVersion.example_id == Example.id)
        .where(Example.is_published.is_(True), ExampleVersion.is_current.is_(True))
        .order_by(Example.sort_order.asc(), Example.slug.asc())
    )
    if category is not None:
        stmt = stmt.where(Example.category == category)

    rows = db.execute(stmt).all()
    items: list[ExampleSummary] = []
    for example, current in rows:
        data_schema = current.manifest_json.get("dataSchema")
        icon = current.manifest_json.get("icon")
        items.append(
            ExampleSummary(
                slug=example.slug,
                name=example.name,
                summary=example.summary,
                category=example.category,
                version=current.version,
                icon=icon if isinstance(icon, str) else None,
                dataSchema=data_schema if isinstance(data_schema, str) else None,
                sha256=current.sha256,
                url=f"/api/examples/{example.slug}",
                updatedAt=example.updated_at,
            )
        )
    return items


def get_published_example(db: Session, slug: str) -> ExampleDetailResponse | None:
    stmt = (
        select(Example)
        .options(selectinload(Example.versions))
        .where(Example.slug == slug, Example.is_published.is_(True))
    )
    example = db.execute(stmt).scalar_one_or_none()
    if example is None:
        return None

    current = next((v for v in example.versions if v.is_current), None)
    if current is None:
        return None

    data_schema = current.manifest_json.get("dataSchema")
    icon = current.manifest_json.get("icon")
    version_items = [
        ExampleVersionSummary(
            version=v.version,
            sha256=v.sha256,
            isCurrent=v.is_current,
            createdAt=v.created_at,
        )
        for v in sorted(example.versions, key=lambda item: (item.created_at, item.id), reverse=True)
    ]

    return ExampleDetailResponse(
        slug=example.slug,
        name=example.name,
        summary=example.summary,
        category=example.category,
        version=current.version,
        icon=icon if isinstance(icon, str) else None,
        dataSchema=data_schema if isinstance(data_schema, str) else None,
        sha256=current.sha256,
        url=f"/api/examples/{example.slug}",
        manifest=current.manifest_json,
        html=current.html,
        sampleData=current.sample_data_json,
        versions=version_items,
        updatedAt=example.updated_at,
    )


def upsert_example_version(
    db: Session,
    *,
    slug: str,
    name: str,
    summary: str,
    version: str,
    manifest: dict[str, Any],
    html: str,
    sample_data: Any | None = None,
    category: str = "template",
    sort_order: int = 0,
    is_published: bool = True,
    make_current: bool = True,
) -> tuple[Example, ExampleVersion]:
    if not SLUG_PATTERN.fullmatch(slug):
        raise ValueError(f"Invalid example slug: {slug!r}")

    sha256 = compute_bundle_sha256(manifest, html)
    example = db.execute(select(Example).where(Example.slug == slug)).scalar_one_or_none()
    if example is None:
        example = Example(
            slug=slug,
            name=name,
            summary=summary,
            category=category,
            sort_order=sort_order,
            is_published=is_published,
        )
        db.add(example)
        db.flush()
    else:
        example.name = name
        example.summary = summary
        example.category = category
        example.sort_order = sort_order
        example.is_published = is_published

    existing_version = db.execute(
        select(ExampleVersion).where(
            ExampleVersion.example_id == example.id,
            ExampleVersion.version == version,
        )
    ).scalar_one_or_none()

    if make_current:
        db.execute(
            update(ExampleVersion)
            .where(ExampleVersion.example_id == example.id, ExampleVersion.is_current.is_(True))
            .values(is_current=False)
        )
        db.flush()

    if existing_version is None:
        record = ExampleVersion(
            example_id=example.id,
            version=version,
            manifest_json=manifest,
            html=html,
            sample_data_json=sample_data,
            sha256=sha256,
            is_current=make_current,
        )
        db.add(record)
        db.flush()
    else:
        existing_version.manifest_json = manifest
        existing_version.html = html
        existing_version.sample_data_json = sample_data
        existing_version.sha256 = sha256
        if make_current:
            existing_version.is_current = True
        record = existing_version
        db.flush()

    return example, record
