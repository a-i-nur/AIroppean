from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.catalog import upsert_example_version
from app.db import get_session_factory
from app.models import Example


@dataclass(frozen=True)
class SeedExample:
    slug: str
    name: str
    summary: str
    category: str
    sort_order: int
    version: str
    manifest: dict[str, Any]
    html: str
    sample_data: dict[str, Any] | None


RETIRED_SEED_SLUGS: tuple[str, ...] = (
    "week",
    "shop",
    "habits",
    "workspace-guide",
    "safe-updates",
    "study-deck",
    "trip-budget",
    "packing-list",
    "focus-timer",
    "media-shelf",
)


EXAMPLES_DIR = Path(__file__).with_name("examples")


def load_example(slug: str, summary: str, order: int) -> SeedExample:
    folder = EXAMPLES_DIR / slug
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    if manifest["id"] != slug:
        raise ValueError(f"Manifest id must match example directory {slug}")
    return SeedExample(
        slug=slug,
        name=manifest["name"],
        summary=summary,
        category="template",
        sort_order=order,
        version="1.0.0",
        manifest=manifest,
        html=(folder / "index.html").read_text(encoding="utf-8"),
        sample_data=None,
    )


SEED_EXAMPLES = (
    load_example("atlas-of-small-wins", "Map small goals, check off completed tasks and watch the landscape change.", 10),
    load_example("dental-journal", "Explore a sample tooth chart and record dental notes and checkups.", 20),
    load_example("doomsday-watchlist", "Choose a viewing order and track a movie marathon.", 30),
    load_example("feynman", "Explore how a language model writes an answer, one token at a time.", 40),
    load_example("frankfurt-housing", "Compare rent, utility payments and annual costs using sample figures for Frankfurt.", 50),
    load_example("longer-and-better", "Explore habits and record daily activities and life satisfaction.", 60),
    load_example("software-engineer-resume", "Adapt a fictional engineer’s résumé and print the downloaded HTML file.", 70),
)


def seed_catalog(db: Session) -> int:
    db.execute(
        update(Example)
        .where(Example.slug.in_(RETIRED_SEED_SLUGS), Example.is_published.is_(True))
        .values(is_published=False)
    )
    for item in SEED_EXAMPLES:
        upsert_example_version(
            db,
            slug=item.slug,
            name=item.name,
            summary=item.summary,
            category=item.category,
            sort_order=item.sort_order,
            version=item.version,
            manifest=item.manifest,
            html=item.html,
            sample_data=item.sample_data,
            is_published=True,
            make_current=True,
        )
    db.commit()
    return len(SEED_EXAMPLES)


def main() -> None:
    session_factory = get_session_factory()
    with session_factory() as db:
        count = seed_catalog(db)
    print(f"Seeded {count} published catalog examples.")


if __name__ == "__main__":
    main()
