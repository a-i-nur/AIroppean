from __future__ import annotations

import json
import re
from html.parser import HTMLParser
from typing import Any

from app.schemas import ValidationIssue, ValidationResult, ValidationSummary

MAX_MANIFEST_BYTES = 64 * 1024
MAX_HTML_BYTES = 4 * 1024 * 1024
MAX_DATA_BYTES = 1024 * 1024

PROJECT_ID_RE = re.compile(r"^[a-z0-9-]+$")
VALID_DATA_SCHEMAS = frozenset({"json-v1", "task-list-v1"})
VALID_ICONS = frozenset(
    {
        "calendar",
        "cart",
        "leaf",
        "checklist",
        "wallet",
        "book",
        "timer",
        "suitcase",
        "note",
        "chart",
        "heart",
        "film",
        "music",
        "home",
        "code",
        "star",
        "tooth",
        "trophy",
        "brain",
        "file",
        "app",
    }
)

EXTERNAL_URL_RE = re.compile(r"(?i)^(?:https?:|//|wss?:|ftp:)")
EMBEDDED_HTTP_URL_RE = re.compile(r"(?i)\bhttps?://")
CSS_IMPORT_RE = re.compile(r"(?i)@import\b")
CSS_EXTERNAL_URL_RE = re.compile(
    r"""(?i)url\(\s*['"]?\s*(?:https?:|//|wss?:|ftp:)""",
)
SCRIPT_NETWORK_RE = re.compile(
    r"\b(?:fetch\s*\(|XMLHttpRequest\b|WebSocket\b|EventSource\b|navigator\s*\.\s*sendBeacon\s*\()",
)
SCRIPT_DYNAMIC_EXEC_RE = re.compile(
    r"\b(?:eval\s*\(|new\s+Function\s*\(|document\s*\.\s*write(?:ln)?\s*\()",
)
SCRIPT_UNSAFE_HTML_RE = re.compile(
    r"\.(?:innerHTML|outerHTML)\s*=|\binsertAdjacentHTML\s*\(",
)

FORBIDDEN_TAGS = frozenset({"base", "iframe", "object", "embed", "applet"})
RESOURCE_ATTRS = frozenset(
    {"src", "srcset", "poster", "action", "formaction", "data", "cite", "background"}
)


class _AppHTMLInspector(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.has_viewport = False
        self.errors: list[ValidationIssue] = []
        self.warnings: list[ValidationIssue] = []
        self._in_script = False
        self._in_style = False
        self._script_chunks: list[str] = []
        self._style_chunks: list[str] = []
        self._seen_error_keys: set[tuple[str, str]] = set()
        self._seen_warning_keys: set[tuple[str, str]] = set()

    def _add_error(self, code: str, field: str, message: str) -> None:
        key = (code, message)
        if key not in self._seen_error_keys:
            self._seen_error_keys.add(key)
            self.errors.append(ValidationIssue(code=code, field=field, message=message))

    def _add_warning(self, code: str, field: str, message: str) -> None:
        key = (code, message)
        if key not in self._seen_warning_keys:
            self._seen_warning_keys.add(key)
            self.warnings.append(ValidationIssue(code=code, field=field, message=message))

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_lower = tag.lower()
        attr_map = {k.lower(): (v or "").strip() for k, v in attrs}

        if tag_lower in FORBIDDEN_TAGS:
            self._add_error(
                "html.forbidden_tag",
                "html",
                f"Tag <{tag_lower}> is disallowed in the isolated airoppean sandbox.",
            )

        if tag_lower == "meta":
            if attr_map.get("name", "").lower() == "viewport" and attr_map.get("content", ""):
                self.has_viewport = True

        if tag_lower == "script":
            if "src" in attr_map:
                self._add_error(
                    "html.external_script",
                    "html",
                    "External <script src=...> is disallowed; inline all JavaScript inside index.html.",
                )
            self._in_script = True
            self._script_chunks = []

        if tag_lower == "style":
            self._in_style = True
            self._style_chunks = []

        if tag_lower == "link":
            href = attr_map.get("href", "")
            if href and not href.lower().startswith("data:"):
                self._add_error(
                    "html.external_link",
                    "html",
                    f"External <link href={href!r}> is disallowed; inline CSS and assets in index.html.",
                )

        for attr_name, attr_val in attrs:
            name_lower = attr_name.lower()
            value = (attr_val or "").strip()
            if not value:
                continue

            if name_lower == "style":
                self._inspect_css(value)
                continue

            if name_lower == "href":
                lower_val = value.lower()
                if lower_val.startswith("javascript:"):
                    self._add_error(
                        "html.javascript_uri",
                        "html",
                        "javascript: URIs are disallowed.",
                    )
                elif EXTERNAL_URL_RE.match(value):
                    self._add_error(
                        "html.external_url",
                        "html",
                        f"External URL in <{tag_lower} href=...> is disallowed in offline apps.",
                    )
                continue

            if name_lower in RESOURCE_ATTRS:
                if name_lower == "srcset":
                    candidates = [part.strip().split()[0] for part in value.split(",") if part.strip()]
                else:
                    candidates = [value]
                for candidate in candidates:
                    lower_cand = candidate.lower()
                    if lower_cand.startswith("javascript:"):
                        self._add_error(
                            "html.javascript_uri",
                            "html",
                            f"javascript: URI in <{tag_lower} {name_lower}=...> is disallowed.",
                        )
                    elif EXTERNAL_URL_RE.match(candidate):
                        self._add_error(
                            "html.external_url",
                            "html",
                            f"External resource URL in <{tag_lower} {name_lower}=...> is disallowed.",
                        )
                    elif tag_lower in {"img", "audio", "video", "source"} and not lower_cand.startswith("data:"):
                        self._add_error(
                            "html.non_inline_media",
                            "html",
                            f"<{tag_lower} {name_lower}=...> must use an inline data: URL or inline SVG.",
                        )

    def handle_endtag(self, tag: str) -> None:
        tag_lower = tag.lower()
        if tag_lower == "script" and self._in_script:
            self._inspect_script("".join(self._script_chunks))
            self._in_script = False
            self._script_chunks = []
        elif tag_lower == "style" and self._in_style:
            self._inspect_css("".join(self._style_chunks))
            self._in_style = False
            self._style_chunks = []

    def handle_data(self, data: str) -> None:
        if self._in_script:
            self._script_chunks.append(data)
        elif self._in_style:
            self._style_chunks.append(data)

    def _inspect_css(self, css: str) -> None:
        if CSS_IMPORT_RE.search(css):
            self._add_error(
                "html.css_import",
                "html",
                "CSS @import is disallowed; inline all styles inside index.html.",
            )
        if CSS_EXTERNAL_URL_RE.search(css):
            self._add_error(
                "html.external_css_url",
                "html",
                "External URLs in CSS url(...) are disallowed; use data: URLs or inline SVG.",
            )

    def _inspect_script(self, script: str) -> None:
        if SCRIPT_NETWORK_RE.search(script):
            self._add_error(
                "html.network_api",
                "html",
                "Network APIs (fetch, XMLHttpRequest, WebSocket, EventSource, sendBeacon) are disallowed in offline sandboxed apps.",
            )
        if EMBEDDED_HTTP_URL_RE.search(script):
            self._add_error(
                "html.external_url",
                "html",
                "External http(s):// URLs inside <script> are disallowed in self-contained offline apps.",
            )
        if SCRIPT_DYNAMIC_EXEC_RE.search(script):
            self._add_error(
                "html.dynamic_exec",
                "html",
                "Dynamic code execution (eval, new Function, document.write) is disallowed.",
            )
        if SCRIPT_UNSAFE_HTML_RE.search(script):
            self._add_warning(
                "html.unsafe_dom_sink",
                "html",
                "Avoid innerHTML, outerHTML, and insertAdjacentHTML; render user text with textContent or createTextNode.",
            )


def _utf8_bytes(text: str) -> int:
    return len(text.encode("utf-8"))


def _validate_task_list_data(data: Any, errors: list[ValidationIssue]) -> None:
    if not isinstance(data, dict):
        errors.append(
            ValidationIssue(
                code="data.invalid_task_list",
                field="data",
                message="task-list-v1 data must be a JSON object.",
            )
        )
        return
    schema_version = data.get("schemaVersion")
    if type(schema_version) is not int or schema_version != 1:
        errors.append(
            ValidationIssue(
                code="data.invalid_schema_version",
                field="data.schemaVersion",
                message="task-list-v1 data must set schemaVersion to integer 1.",
            )
        )
    tasks = data.get("tasks")
    if not isinstance(tasks, list):
        errors.append(
            ValidationIssue(
                code="data.invalid_tasks",
                field="data.tasks",
                message="task-list-v1 data must contain a tasks array.",
            )
        )
        return

    seen_ids: set[str] = set()
    for index, task in enumerate(tasks):
        if not isinstance(task, dict):
            errors.append(
                ValidationIssue(
                    code="data.invalid_task_item",
                    field=f"data.tasks[{index}]",
                    message="Each task entry must be a JSON object.",
                )
            )
            continue
        task_id = task.get("id")
        title = task.get("title")
        done = task.get("done")
        if not isinstance(task_id, str) or not task_id.strip():
            errors.append(
                ValidationIssue(
                    code="data.invalid_task_id",
                    field=f"data.tasks[{index}].id",
                    message="Each task must have a non-empty string id.",
                )
            )
        elif task_id in seen_ids:
            errors.append(
                ValidationIssue(
                    code="data.duplicate_task_id",
                    field=f"data.tasks[{index}].id",
                    message=f"Duplicate task id {task_id!r}.",
                )
            )
        else:
            seen_ids.add(task_id)

        if not isinstance(title, str) or not title.strip():
            errors.append(
                ValidationIssue(
                    code="data.invalid_task_title",
                    field=f"data.tasks[{index}].title",
                    message="Each task must have a non-empty string title.",
                )
            )
        if type(done) is not bool:
            errors.append(
                ValidationIssue(
                    code="data.invalid_task_done",
                    field=f"data.tasks[{index}].done",
                    message="Each task must have a boolean done field.",
                )
            )


def validate_app(
    manifest: str | dict[str, Any],
    html: str,
    data: str | dict[str, Any] | list[Any] | None = None,
) -> ValidationResult:
    errors: list[ValidationIssue] = []
    warnings: list[ValidationIssue] = []

    app_id: str | None = None
    data_schema: str | None = None

    # 1. Validate manifest
    parsed_manifest: dict[str, Any] | None = None
    if isinstance(manifest, str):
        manifest_bytes = _utf8_bytes(manifest)
        if manifest_bytes > MAX_MANIFEST_BYTES:
            errors.append(
                ValidationIssue(
                    code="manifest.too_large",
                    field="manifest",
                    message=f"Manifest exceeds the 64 KiB limit ({manifest_bytes} bytes).",
                )
            )
        else:
            try:
                loaded = json.loads(manifest)
            except json.JSONDecodeError as exc:
                errors.append(
                    ValidationIssue(
                        code="manifest.invalid_json",
                        field="manifest",
                        message=f"Manifest is not valid JSON: {exc.msg}.",
                    )
                )
            else:
                if isinstance(loaded, dict):
                    parsed_manifest = loaded
                else:
                    errors.append(
                        ValidationIssue(
                            code="manifest.not_object",
                            field="manifest",
                            message="Manifest must be a JSON object.",
                        )
                    )
    elif isinstance(manifest, dict):
        try:
            serialized = json.dumps(manifest)
        except (TypeError, ValueError):
            manifest_bytes = 0
            errors.append(
                ValidationIssue(
                    code="manifest.not_serializable",
                    field="manifest",
                    message="Manifest must be JSON-serializable.",
                )
            )
        else:
            manifest_bytes = _utf8_bytes(serialized)
            if manifest_bytes > MAX_MANIFEST_BYTES:
                errors.append(
                    ValidationIssue(
                        code="manifest.too_large",
                        field="manifest",
                        message=f"Manifest exceeds the 64 KiB limit ({manifest_bytes} bytes).",
                    )
                )
            else:
                parsed_manifest = manifest
    else:
        manifest_bytes = 0
        errors.append(
            ValidationIssue(
                code="manifest.not_object",
                field="manifest",
                message="Manifest must be a JSON object or JSON string.",
            )
        )

    if parsed_manifest is not None:
        schema_version = parsed_manifest.get("schemaVersion")
        if type(schema_version) is not int or schema_version != 1:
            errors.append(
                ValidationIssue(
                    code="manifest.invalid_schema_version",
                    field="manifest.schemaVersion",
                    message="manifest.schemaVersion must be integer 1.",
                )
            )

        raw_id = parsed_manifest.get("id")
        if not isinstance(raw_id, str) or not PROJECT_ID_RE.fullmatch(raw_id) or len(raw_id) > 64:
            errors.append(
                ValidationIssue(
                    code="manifest.invalid_id",
                    field="manifest.id",
                    message="manifest.id must match ^[a-z0-9-]+$ (max 64 characters).",
                )
            )
        else:
            app_id = raw_id

        raw_name = parsed_manifest.get("name")
        if not isinstance(raw_name, str) or not raw_name.strip() or len(raw_name.strip()) > 200:
            errors.append(
                ValidationIssue(
                    code="manifest.invalid_name",
                    field="manifest.name",
                    message="manifest.name must be a non-empty string (max 200 characters).",
                )
            )

        if parsed_manifest.get("entry") != "index.html":
            errors.append(
                ValidationIssue(
                    code="manifest.invalid_entry",
                    field="manifest.entry",
                    message='manifest.entry must be "index.html".',
                )
            )

        if "icon" in parsed_manifest and parsed_manifest["icon"] is not None:
            raw_icon = parsed_manifest["icon"]
            if not isinstance(raw_icon, str) or not PROJECT_ID_RE.fullmatch(raw_icon) or len(raw_icon) > 32:
                errors.append(
                    ValidationIssue(
                        code="manifest.invalid_icon",
                        field="manifest.icon",
                        message="manifest.icon must be a lowercase preset name matching ^[a-z0-9-]+$.",
                    )
                )
            elif raw_icon not in VALID_ICONS:
                warnings.append(
                    ValidationIssue(
                        code="manifest.unknown_icon",
                        field="manifest.icon",
                        message=f"Icon {raw_icon!r} is not a built-in Workspace preset; falling back to default icon.",
                    )
                )

        if "dataSchema" in parsed_manifest and parsed_manifest["dataSchema"] is not None:
            raw_schema = parsed_manifest["dataSchema"]
            if not isinstance(raw_schema, str) or raw_schema not in VALID_DATA_SCHEMAS:
                errors.append(
                    ValidationIssue(
                        code="manifest.invalid_data_schema",
                        field="manifest.dataSchema",
                        message='manifest.dataSchema must be "json-v1" or "task-list-v1".',
                    )
                )
            else:
                data_schema = raw_schema

    # 2. Validate HTML
    if not isinstance(html, str) or not html.strip():
        html_bytes = 0
        errors.append(
            ValidationIssue(
                code="html.empty",
                field="html",
                message="HTML entry must be a non-empty string.",
            )
        )
    else:
        html_bytes = _utf8_bytes(html)
        if html_bytes > MAX_HTML_BYTES:
            errors.append(
                ValidationIssue(
                    code="html.too_large",
                    field="html",
                    message=f"HTML entry exceeds the 4 MiB limit ({html_bytes} bytes).",
                )
            )
        else:
            inspector = _AppHTMLInspector()
            inspector.feed(html)
            inspector.close()
            if not inspector.has_viewport:
                errors.append(
                    ValidationIssue(
                        code="html.missing_viewport",
                        field="html",
                        message='HTML must include <meta name="viewport" content="width=device-width, initial-scale=1">.',
                    )
                )
            errors.extend(inspector.errors)
            warnings.extend(inspector.warnings)

    # 3. Validate optional data payload
    data_bytes: int | None = None
    if data is not None:
        parsed_data: Any = None
        data_valid_json = False
        if isinstance(data, str):
            data_bytes = _utf8_bytes(data)
            if data_bytes > MAX_DATA_BYTES:
                errors.append(
                    ValidationIssue(
                        code="data.too_large",
                        field="data",
                        message=f"Data file exceeds the 1 MiB limit ({data_bytes} bytes).",
                    )
                )
            else:
                try:
                    parsed_data = json.loads(data)
                    data_valid_json = True
                except json.JSONDecodeError as exc:
                    errors.append(
                        ValidationIssue(
                            code="data.invalid_json",
                            field="data",
                            message=f"Data payload is not valid JSON: {exc.msg}.",
                        )
                    )
        else:
            try:
                serialized_data = json.dumps(data)
            except (TypeError, ValueError):
                data_bytes = 0
                errors.append(
                    ValidationIssue(
                        code="data.not_serializable",
                        field="data",
                        message="Data payload must be JSON-serializable.",
                    )
                )
            else:
                data_bytes = _utf8_bytes(serialized_data)
                if data_bytes > MAX_DATA_BYTES:
                    errors.append(
                        ValidationIssue(
                            code="data.too_large",
                            field="data",
                            message=f"Data file exceeds the 1 MiB limit ({data_bytes} bytes).",
                        )
                    )
                else:
                    parsed_data = data
                    data_valid_json = True

        if data_valid_json:
            if data_schema == "task-list-v1":
                _validate_task_list_data(parsed_data, errors)
            elif data_schema is None:
                warnings.append(
                    ValidationIssue(
                        code="data.without_schema",
                        field="data",
                        message="Data was supplied, but manifest does not declare dataSchema.",
                    )
                )

    return ValidationResult(
        valid=len(errors) == 0,
        errors=errors,
        warnings=warnings,
        summary=ValidationSummary(
            appId=app_id,
            dataSchema=data_schema,
            manifestBytes=manifest_bytes,
            htmlBytes=html_bytes,
            dataBytes=data_bytes,
        ),
    )
