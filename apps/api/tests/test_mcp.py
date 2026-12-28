from __future__ import annotations

import json
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.seed import seed_catalog

MCP_HEADERS = {
    "Accept": "application/json, text/event-stream",
    "Content-Type": "application/json",
}


def _mcp_call(client: TestClient, method: str, params: dict[str, Any] | None = None, req_id: int = 1) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "jsonrpc": "2.0",
        "id": req_id,
        "method": method,
    }
    if params is not None:
        payload["params"] = params
    response = client.post("/mcp", headers=MCP_HEADERS, json=payload, follow_redirects=False)
    assert response.status_code == 200, f"Unexpected status {response.status_code}: {response.text}"
    return response.json()


def _extract_tool_payload(rpc_response: dict[str, Any]) -> tuple[bool, dict[str, Any] | str]:
    result = rpc_response["result"]
    is_error = bool(result.get("isError", False))
    if "structuredContent" in result and not is_error:
        return is_error, result["structuredContent"]
    text_chunks = [part["text"] for part in result.get("content", []) if part.get("type") == "text"]
    joined = "\n".join(text_chunks)
    if not is_error:
        try:
            return is_error, json.loads(joined)
        except json.JSONDecodeError:
            return is_error, joined
    return is_error, joined


def test_mcp_initialize_and_list_public_tools_only(client: TestClient) -> None:
    init_resp = _mcp_call(
        client,
        "initialize",
        {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": "pytest-client", "version": "1.0.0"},
        },
    )
    assert "result" in init_resp
    assert init_resp["result"]["serverInfo"]["name"] == "AIroppean Public MCP"

    list_resp = _mcp_call(client, "tools/list", {}, req_id=2)
    tool_names = {tool["name"] for tool in list_resp["result"]["tools"]}
    assert tool_names == {
        "get_workspace_rules",
        "list_examples",
        "get_example",
        "validate_app",
    }


def test_mcp_get_workspace_rules(client: TestClient) -> None:
    rpc = _mcp_call(client, "tools/call", {"name": "get_workspace_rules", "arguments": {}})
    is_error, payload = _extract_tool_payload(rpc)
    assert is_error is False
    assert isinstance(payload, dict)
    assert payload["canonicalUrl"] == "https://airoppean.com/workspace-agents.md"
    assert "No nested project folders" in payload["agentsMarkdown"]
    assert "Workspace format" in payload["formatMarkdown"]
    assert payload["limits"] == {
        "manifestMaxBytes": 65536,
        "htmlMaxBytes": 4194304,
        "dataMaxBytes": 1048576,
    }


def test_mcp_catalog_tools_list_and_get_examples(client: TestClient, db_session: Session) -> None:
    seed_catalog(db_session)

    list_rpc = _mcp_call(client, "tools/call", {"name": "list_examples", "arguments": {}})
    is_error, list_payload = _extract_tool_payload(list_rpc)
    assert is_error is False
    assert isinstance(list_payload, dict)
    assert [item["slug"] for item in list_payload["examples"]] == [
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
    ]

    learning_rpc = _mcp_call(
        client,
        "tools/call",
        {"name": "list_examples", "arguments": {"category": "learning"}},
    )
    is_error, learning_payload = _extract_tool_payload(learning_rpc)
    assert is_error is False
    assert isinstance(learning_payload, dict)
    assert [item["slug"] for item in learning_payload["examples"]] == [
        "workspace-guide",
        "safe-updates",
    ]

    # Validate every seeded example through the real MCP validate_app tool
    for summary in list_payload["examples"]:
        detail_rpc = _mcp_call(
            client,
            "tools/call",
            {"name": "get_example", "arguments": {"slug": summary["slug"]}},
        )
        is_error, detail_payload = _extract_tool_payload(detail_rpc)
        assert is_error is False
        assert isinstance(detail_payload, dict)

        val_rpc = _mcp_call(
            client,
            "tools/call",
            {
                "name": "validate_app",
                "arguments": {
                    "manifest": detail_payload["manifest"],
                    "html": detail_payload["html"],
                    "data": detail_payload["sampleData"],
                },
            },
        )
        is_error, val_report = _extract_tool_payload(val_rpc)
        assert is_error is False
        assert isinstance(val_report, dict)
        assert val_report["valid"] is True, f"{summary['slug']} errors: {val_report['errors']}"
        assert val_report["errors"] == []
        assert val_report["warnings"] == [], f"{summary['slug']} warnings: {val_report['warnings']}"

    # Invalid category is rejected cleanly
    bad_cat_rpc = _mcp_call(
        client,
        "tools/call",
        {"name": "list_examples", "arguments": {"category": "INVALID!"}},
    )
    is_error, err_msg = _extract_tool_payload(bad_cat_rpc)
    assert is_error is True
    assert "category" in str(err_msg)

    # Fetch by slug
    by_slug_rpc = _mcp_call(client, "tools/call", {"name": "get_example", "arguments": {"slug": "week"}})
    is_error, detail = _extract_tool_payload(by_slug_rpc)
    assert is_error is False
    assert isinstance(detail, dict)
    assert detail["slug"] == "week"
    assert detail["manifest"]["id"] == "week"
    assert "Weekly Planner" in detail["html"]

    # Fetch by id alias
    by_id_rpc = _mcp_call(client, "tools/call", {"name": "get_example", "arguments": {"id": "shop"}})
    is_error, shop_detail = _extract_tool_payload(by_id_rpc)
    assert is_error is False
    assert isinstance(shop_detail, dict)
    assert shop_detail["slug"] == "shop"

    # Missing and malformed slugs return errors
    missing_rpc = _mcp_call(client, "tools/call", {"name": "get_example", "arguments": {"slug": "no-such-app"}})
    is_error, _ = _extract_tool_payload(missing_rpc)
    assert is_error is True

    malformed_rpc = _mcp_call(client, "tools/call", {"name": "get_example", "arguments": {"slug": "../secret"}})
    is_error, _ = _extract_tool_payload(malformed_rpc)
    assert is_error is True


def test_mcp_validate_app_valid_and_invalid_packages(client: TestClient) -> None:
    valid_rpc = _mcp_call(
        client,
        "tools/call",
        {
            "name": "validate_app",
            "arguments": {
                "manifest": {
                    "schemaVersion": 1,
                    "id": "note-pad",
                    "name": "Note Pad",
                    "entry": "index.html",
                    "dataSchema": "json-v1",
                },
                "html": (
                    "<!doctype html><html><head><meta charset='utf-8'>"
                    "<meta name='viewport' content='width=device-width, initial-scale=1'>"
                    "</head><body><h1>Note Pad</h1></body></html>"
                ),
                "data": {"notes": ["hello"]},
            },
        },
    )
    is_error, valid_report = _extract_tool_payload(valid_rpc)
    assert is_error is False
    assert isinstance(valid_report, dict)
    assert valid_report["valid"] is True
    assert valid_report["errors"] == []

    invalid_rpc = _mcp_call(
        client,
        "tools/call",
        {
            "name": "validate_app",
            "arguments": {
                "manifest": {"schemaVersion": 2, "id": "BAD_ID", "name": "", "entry": "bad.html"},
                "html": "<html><head><script src='https://cdn.example.com/x.js'></script></head><body></body></html>",
            },
        },
    )
    is_error, invalid_report = _extract_tool_payload(invalid_rpc)
    assert is_error is False
    assert isinstance(invalid_report, dict)
    assert invalid_report["valid"] is False
    codes = {issue["code"] for issue in invalid_report["errors"]}
    assert "manifest.invalid_schema_version" in codes
    assert "manifest.invalid_id" in codes
    assert "html.missing_viewport" in codes
    assert "html.external_script" in codes
