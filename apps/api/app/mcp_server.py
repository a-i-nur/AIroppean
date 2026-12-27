from __future__ import annotations

from typing import Any

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings

from app.catalog import SLUG_PATTERN, get_published_example, list_published_examples
from app.config import get_docs_dir
from app.db import get_session_factory
from app.validator import (
    MAX_DATA_BYTES,
    MAX_HTML_BYTES,
    MAX_MANIFEST_BYTES,
    VALID_DATA_SCHEMAS,
    validate_app as run_validate_app,
)


def create_mcp_server() -> FastMCP:
    mcp = FastMCP(
        name="AIroppean Public MCP",
        instructions=(
            "Public read-only MCP server for AIroppean workspace rules, published catalog examples, "
            "and single-file HTML app validation."
        ),
        stateless_http=True,
        json_response=True,
        streamable_http_path="/",
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )

    @mcp.tool(
        name="get_workspace_rules",
        description=(
            "Return the canonical AIroppean workspace AGENTS.md instructions, workspace format rules, "
            "size limits, and supported data schemas."
        ),
    )
    def get_workspace_rules(include_format: bool = True) -> dict[str, Any]:
        docs_dir = get_docs_dir()
        agents_markdown = (docs_dir / "workspace-agents.md").read_text(encoding="utf-8")
        result: dict[str, Any] = {
            "canonicalUrl": "https://airoppean.com/workspace-agents.md",
            "agentsMarkdown": agents_markdown,
            "limits": {
                "manifestMaxBytes": MAX_MANIFEST_BYTES,
                "htmlMaxBytes": MAX_HTML_BYTES,
                "dataMaxBytes": MAX_DATA_BYTES,
            },
            "supportedDataSchemas": sorted(VALID_DATA_SCHEMAS),
        }
        if include_format:
            result["formatMarkdown"] = (docs_dir / "workspace-format.md").read_text(encoding="utf-8")
        return result

    @mcp.tool(
        name="list_examples",
        description="List published showcase examples from the AIroppean catalog with metadata and current versions.",
    )
    def list_examples(category: str | None = None) -> dict[str, Any]:
        if category is not None and (not SLUG_PATTERN.fullmatch(category) or len(category) > 64):
            raise ValueError("category must match ^[a-z0-9-]+$ (max 64 characters).")
        with get_session_factory()() as db:
            items = list_published_examples(db, category=category)
        return {"examples": [item.model_dump(mode="json", by_alias=True) for item in items]}

    @mcp.tool(
        name="get_example",
        description=(
            "Fetch a published showcase example by slug or id, returning its metadata, manifest, "
            "current version, HTML source, and sample data."
        ),
    )
    def get_example(slug: str | None = None, id: str | None = None) -> dict[str, Any]:
        target = slug if slug is not None else id
        if not target or not isinstance(target, str):
            raise ValueError("Provide a valid example slug or id.")
        if not SLUG_PATTERN.fullmatch(target) or len(target) > 64:
            raise ValueError("Example slug must match ^[a-z0-9-]+$ (max 64 characters).")
        with get_session_factory()() as db:
            example = get_published_example(db, target)
        if example is None:
            raise ValueError(f"Published example {target!r} was not found.")
        return example.model_dump(mode="json", by_alias=True)

    @mcp.tool(
        name="validate_app",
        description=(
            "Validate a manifest.json, self-contained index.html, and optional data JSON against "
            "AIroppean size limits, schemaVersion, viewport, offline isolation, and dataSchema rules."
        ),
    )
    def validate_app(
        manifest: str | dict[str, Any],
        html: str,
        data: str | dict[str, Any] | list[Any] | None = None,
    ) -> dict[str, Any]:
        report = run_validate_app(manifest=manifest, html=html, data=data)
        return report.model_dump(mode="json", by_alias=True)

    return mcp
