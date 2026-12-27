"""Create catalog examples and example_versions tables.

Revision ID: 0001_create_catalog_tables
Revises:
Create Date: 2026-12-27 00:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_create_catalog_tables"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "examples",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("slug", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column(
            "category",
            sa.String(length=64),
            nullable=False,
            server_default=sa.text("'template'"),
        ),
        sa.Column(
            "is_published",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
        sa.Column(
            "sort_order",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("slug ~ '^[a-z0-9-]+$'", name="ck_examples_slug_format"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug", name="uq_examples_slug"),
    )
    op.create_index("ix_examples_slug", "examples", ["slug"], unique=False)
    op.create_index(
        "ix_examples_published_order",
        "examples",
        ["is_published", "sort_order", "slug"],
        unique=False,
    )

    op.create_table(
        "example_versions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("example_id", sa.Integer(), nullable=False),
        sa.Column("version", sa.String(length=32), nullable=False),
        sa.Column("manifest_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("html", sa.Text(), nullable=False),
        sa.Column("sample_data_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column(
            "is_current",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(
            ["example_id"],
            ["examples.id"],
            name="fk_example_versions_example_id",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "example_id",
            "version",
            name="uq_example_versions_example_version",
        ),
    )
    op.create_index(
        "ix_example_versions_example_id",
        "example_versions",
        ["example_id"],
        unique=False,
    )
    op.create_index(
        "uq_example_versions_current",
        "example_versions",
        ["example_id"],
        unique=True,
        postgresql_where=sa.text("is_current = true"),
    )


def downgrade() -> None:
    op.drop_index("uq_example_versions_current", table_name="example_versions")
    op.drop_index("ix_example_versions_example_id", table_name="example_versions")
    op.drop_table("example_versions")
    op.drop_index("ix_examples_published_order", table_name="examples")
    op.drop_index("ix_examples_slug", table_name="examples")
    op.drop_table("examples")
