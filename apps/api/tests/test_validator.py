from __future__ import annotations

import json
from pathlib import Path

from app.seed import SEED_EXAMPLES
from app.validator import MAX_DATA_BYTES, MAX_HTML_BYTES, MAX_MANIFEST_BYTES, validate_app

REPO_ROOT = Path(__file__).resolve().parents[3]

VALID_MANIFEST = {
    "schemaVersion": 1,
    "id": "packing-list",
    "name": "Packing List",
    "entry": "index.html",
    "dataSchema": "json-v1",
}

VALID_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Packing List</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; }
  </style>
</head>
<body>
  <main>
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10"/>
    </svg>
    <img alt="Dot" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E">
    <h1>Packing List</h1>
    <p id="status"></p>
  </main>
  <script>
    // Inline offline script using textContent
    document.querySelector("#status").textContent = "Ready";
  </script>
</body>
</html>
"""


def test_valid_json_v1_app_passes() -> None:
    result = validate_app(
        manifest=VALID_MANIFEST,
        html=VALID_HTML,
        data={"items": [{"id": "passport", "packed": True}]},
    )
    assert result.valid is True
    assert result.errors == []
    assert result.warnings == []
    assert result.summary.app_id == "packing-list"
    assert result.summary.data_schema == "json-v1"
    assert result.summary.manifest_bytes > 0
    assert result.summary.html_bytes > 0
    assert result.summary.data_bytes is not None


def test_repo_task_list_fixture_passes() -> None:
    fixture_root = REPO_ROOT / "examples" / "workspace"
    manifest = (fixture_root / "apps" / "task-list" / "manifest.json").read_text(encoding="utf-8")
    html = (fixture_root / "apps" / "task-list" / "index.html").read_text(encoding="utf-8")
    data = (fixture_root / "data" / "task-list.json").read_text(encoding="utf-8")

    result = validate_app(manifest=manifest, html=html, data=data)
    assert result.valid is True
    assert result.errors == []
    assert result.warnings == []
    assert result.summary.app_id == "task-list"
    assert result.summary.data_schema == "task-list-v1"


def test_edge_case_web_fixtures_pass_validator() -> None:
    fixtures_root = REPO_ROOT / "apps" / "web" / "fixtures"
    cases = [
        ("corrupt-recovery", "index.html"),
        ("html-upgrade", "v1.html"),
        ("html-upgrade", "v2.html"),
        ("mobile-360-stress", "index.html"),
    ]
    for folder, html_file in cases:
        manifest = (fixtures_root / folder / "manifest.json").read_text(encoding="utf-8")
        html = (fixtures_root / folder / html_file).read_text(encoding="utf-8")
        result = validate_app(manifest=manifest, html=html)
        assert result.valid is True, f"{folder}/{html_file} failed: {result.errors}"
        assert result.warnings == [], f"{folder}/{html_file} warnings: {result.warnings}"


def test_all_seeded_examples_pass_validator() -> None:
    assert len(SEED_EXAMPLES) == 3
    for item in SEED_EXAMPLES:
        result = validate_app(
            manifest=item.manifest,
            html=item.html,
            data=item.sample_data,
        )
        assert result.valid is True, f"Seed {item.slug} failed: {result.errors}"
        assert result.warnings == [], f"Seed {item.slug} warnings: {result.warnings}"


def test_manifest_validation_rejects_invalid_fields_and_oversize() -> None:
    bad_manifest = {
        "schemaVersion": True,
        "id": "Bad_Upper/Path",
        "name": "   ",
        "entry": "app.html",
        "dataSchema": "unknown-v9",
    }
    result = validate_app(manifest=bad_manifest, html=VALID_HTML)
    assert result.valid is False
    codes = {issue.code for issue in result.errors}
    assert {
        "manifest.invalid_schema_version",
        "manifest.invalid_id",
        "manifest.invalid_name",
        "manifest.invalid_entry",
        "manifest.invalid_data_schema",
    }.issubset(codes)

    invalid_json = validate_app(manifest="{not-json", html=VALID_HTML)
    assert invalid_json.valid is False
    assert any(issue.code == "manifest.invalid_json" for issue in invalid_json.errors)

    oversize_manifest = json.dumps({**VALID_MANIFEST, "pad": "x" * (MAX_MANIFEST_BYTES + 10)})
    oversize_result = validate_app(manifest=oversize_manifest, html=VALID_HTML)
    assert oversize_result.valid is False
    assert any(issue.code == "manifest.too_large" for issue in oversize_result.errors)

    valid_icon = validate_app(manifest={**VALID_MANIFEST, "icon": "suitcase"}, html=VALID_HTML)
    assert valid_icon.valid is True
    assert valid_icon.warnings == []

    unknown_icon = validate_app(manifest={**VALID_MANIFEST, "icon": "unicorn"}, html=VALID_HTML)
    assert unknown_icon.valid is True
    assert any(issue.code == "manifest.unknown_icon" for issue in unknown_icon.warnings)

    bad_icon = validate_app(manifest={**VALID_MANIFEST, "icon": "Bad_Icon!"}, html=VALID_HTML)
    assert bad_icon.valid is False
    assert any(issue.code == "manifest.invalid_icon" for issue in bad_icon.errors)


def test_html_validation_rejects_missing_viewport_external_urls_and_unsafe_code() -> None:
    unsafe_html = """<!doctype html>
<html>
<head>
  <link rel="stylesheet" href="https://cdn.example.com/styles.css">
  <style>
    @import url("https://fonts.example.com/font.css");
    body { background: url(https://cdn.example.com/bg.png); }
  </style>
  <script src="https://cdn.example.com/lib.js"></script>
</head>
<body>
  <iframe src="https://evil.example.com"></iframe>
  <a href="javascript:alert(1)">Click</a>
  <img src="https://cdn.example.com/photo.jpg" alt="Remote">
  <script>
    fetch("https://api.example.com/leak");
    eval("1 + 1");
    document.body.innerHTML = "<b>x</b>";
  </script>
</body>
</html>
"""
    result = validate_app(manifest=VALID_MANIFEST, html=unsafe_html)
    assert result.valid is False
    error_codes = {issue.code for issue in result.errors}
    assert "html.missing_viewport" in error_codes
    assert "html.external_link" in error_codes
    assert "html.css_import" in error_codes
    assert "html.external_css_url" in error_codes
    assert "html.external_script" in error_codes
    assert "html.forbidden_tag" in error_codes
    assert "html.javascript_uri" in error_codes
    assert "html.external_url" in error_codes
    assert "html.network_api" in error_codes
    assert "html.dynamic_exec" in error_codes
    assert any(issue.code == "html.unsafe_dom_sink" for issue in result.warnings)


def test_size_limits_for_html_and_data() -> None:
    huge_html = VALID_HTML + (" " * (MAX_HTML_BYTES + 16))
    html_res = validate_app(manifest=VALID_MANIFEST, html=huge_html)
    assert html_res.valid is False
    assert any(issue.code == "html.too_large" for issue in html_res.errors)

    huge_data = json.dumps({"blob": "a" * (MAX_DATA_BYTES + 16)})
    data_res = validate_app(manifest=VALID_MANIFEST, html=VALID_HTML, data=huge_data)
    assert data_res.valid is False
    assert any(issue.code == "data.too_large" for issue in data_res.errors)


def test_task_list_v1_data_validation() -> None:
    task_manifest = {**VALID_MANIFEST, "id": "tasks", "dataSchema": "task-list-v1"}
    bad_data = {
        "schemaVersion": 2,
        "tasks": [
            {"id": "t1", "title": "First", "done": False},
            {"id": "t1", "title": "", "done": "yes"},
        ],
    }
    result = validate_app(manifest=task_manifest, html=VALID_HTML, data=bad_data)
    assert result.valid is False
    codes = {issue.code for issue in result.errors}
    assert {
        "data.invalid_schema_version",
        "data.duplicate_task_id",
        "data.invalid_task_title",
        "data.invalid_task_done",
    }.issubset(codes)
