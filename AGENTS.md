# airoppean repository instructions

## Codebase & documentation map

Use this map to jump directly to the relevant module or specification. Keep entries concise and update this map whenever a top-level module, spec, or test suite is added or removed.

### Web frontend & PWA (`apps/web/`)

| Path | Responsibility |
| --- | --- |
| [`index.html`](index.html) | Public entry point (landing bands, Workspace shell, dialogs). Keep at repo root for deploy verification. |
| [`apps/web/public/site.js`](apps/web/public/site.js) | Top-level bootstrapping, i18n/theme persistence, launch routing (`?workspace=1#workspace?connect=...&app=...`, with legacy hash links), copy actions, benefits carousel. |
| [`apps/web/public/site.css`](apps/web/public/site.css) | Light/dark design tokens, landing bands, zigzag story wave, carousel, install cards, responsive Workspace layout (`320–1440px`). |
| [`apps/web/public/messages.js`](apps/web/public/messages.js) | EN/DE/FR/RU translation dictionaries (all four locales must keep identical key sets). |
| [`apps/web/public/icons.js`](apps/web/public/icons.js) | Safe built-in stroke-SVG icon presets (`manifest.icon`) and keyword fallback for Workspace sidebar apps. |
| [`apps/web/public/workspace.js`](apps/web/public/workspace.js) | Guest Workspace folder tree (`Learning`, `Templates`), built-in demos, localStorage persistence, and demo reset. |
| [`apps/web/public/local-workspace.js`](apps/web/public/local-workspace.js) | Chromium desktop `File System Access API` folder loader, deep-link connect banner, and Safari/Firefox/mobile fallbacks. |
| [`apps/web/public/runner.js`](apps/web/public/runner.js) | Isolated `<iframe sandbox="allow-scripts">` runner with strict CSP (`connect-src 'none'`) and validated `postMessage` bridge (`json-v1`, `task-list-v1`). |
| [`apps/web/public/catalog.js`](apps/web/public/catalog.js) | Fetches `/api/examples` from FastAPI, mounts catalog templates/learning apps into Workspace, and falls back gracefully offline. |
| [`apps/web/public/impressum.html`](apps/web/public/impressum.html), [`datenschutz.html`](apps/web/public/datenschutz.html), [`legal.css`](apps/web/public/legal.css) | German provider/privacy pages with clearly marked missing operator details, available offline. |
| [`apps/web/public/install.js`](apps/web/public/install.js) | Service worker registration and `beforeinstallprompt` / installed state handling. |
| [`apps/web/public/sw.js`](apps/web/public/sw.js) | Offline app-shell Service Worker cache (any new public shell asset must be listed here). |
| [`apps/web/public/manifest.webmanifest`](apps/web/public/manifest.webmanifest) | PWA web app manifest (`name`, `short_name`, icons, standalone display). |
| [`apps/web/nginx.conf`](apps/web/nginx.conf) | NGINX static serving, `/workspace-agents.md`, and reverse proxy to `/api/` and `/mcp`. |

### API, database & MCP (`apps/api/`)

| Path | Responsibility |
| --- | --- |
| [`apps/api/app/main.py`](apps/api/app/main.py) | FastAPI app entrypoint, `/api/health`, `/api/examples`, `/api/examples/{slug}`, and mounted Streamable HTTP `/mcp`. |
| [`apps/api/app/mcp_server.py`](apps/api/app/mcp_server.py) | Public MCP tools: `get_workspace_rules`, `list_examples`, `get_example`, `validate_app`. |
| [`apps/api/app/validator.py`](apps/api/app/validator.py) | Shared manifest, HTML sandbox/CSP/offline/XSS, and data-size validator used by MCP and seeding. |
| [`apps/api/app/catalog.py`](apps/api/app/catalog.py) | Catalog loading and query helpers for bundled and seeded example apps. |
| [`apps/api/app/examples/`](apps/api/app/examples/) | Standalone multilingual catalog apps, each with a manifest and a self-contained HTML entry point. |
| [`apps/api/app/seed.py`](apps/api/app/seed.py) | Idempotent startup seeding of published catalog examples into PostgreSQL. |
| [`apps/api/app/models.py`](apps/api/app/models.py) & [`schemas.py`](apps/api/app/schemas.py) | SQLAlchemy ORM models and Pydantic response/request schemas. |
| [`apps/api/app/db.py`](apps/api/app/db.py) & [`config.py`](apps/api/app/config.py) | Database engine/session setup and environment settings. |
| [`apps/api/alembic/`](apps/api/alembic/) | Repeatable Alembic schema migrations (`entrypoint.sh` runs migrations + seed on boot). |

### Public specs, examples & tests

| Path | Responsibility |
| --- | --- |
| [`docs/release-verification.md`](docs/release-verification.md) | Release acceptance coverage and outstanding manual/operator checks. |
| [`docs/workspace-agents.md`](docs/workspace-agents.md) | Canonical workspace `AGENTS.md` contract served at `/workspace-agents.md` and via MCP `get_workspace_rules`. |
| [`docs/workspace-format.md`](docs/workspace-format.md) | Workspace folder layout, manifest fields, and `dataSchema` reference. |
| [`examples/workspace/`](examples/workspace/) | Reference local workspace fixture (`AGENTS.md`, `apps/task-list/`, `data/task-list.json`). |
| [`apps/web/release.test.js`](apps/web/release.test.js) | Release acceptance with browser-backed file handles, offline HTML updates, and legal-page navigation. |
| [`apps/web/site.test.js`](apps/web/site.test.js) | Playwright suite: PWA manifest, 4 locales × 6 viewports (`320–1440px`), zero overflow, bands, carousel, prompts, offline demo. |
| [`apps/web/local-workspace.test.js`](apps/web/local-workspace.test.js) | Playwright suite: `File System Access` mock, iframe sandbox/CSP/postMessage boundaries, disk persistence, deep links, browser fallbacks. |
| [`apps/web/catalog.test.js`](apps/web/catalog.test.js) | Playwright suite: NGINX proxy to `/api/examples` & `/mcp`, catalog rendering, and offline fallback. |
| [`apps/web/fixtures.test.js`](apps/web/fixtures.test.js) & [`apps/web/fixtures/`](apps/web/fixtures/) | Playwright suite and fixtures validating published examples via MCP and edge cases (`mobile-360-stress`, `html-upgrade`, `corrupt-recovery`). |
| [`apps/api/tests/`](apps/api/tests/) | Pytest suite covering migrations/seeding, `/api/*` endpoints, `/mcp` tools, and `validate_app`. |

### Build, CI & deployment

| Path | Responsibility |
| --- | --- |
| [`compose.yaml`](compose.yaml) | Local/production stack (`web`, `api`, `postgres`; exposes only `web` on `127.0.0.1:8081`). |
| [`Dockerfile`](Dockerfile) & [`apps/api/Dockerfile`](apps/api/Dockerfile) | NGINX PWA image (injects content hash into `sw.js`) and FastAPI/MCP Python image. |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | Secret scan (Gitleaks), clean-PostgreSQL API/MCP pytest, full Compose + Chromium Playwright suite, and SSH deploy. |
| [`scripts/deploy-static.sh`](scripts/deploy-static.sh) | Host deploy script: builds images, loads `$HOME/.local/share/airoppean/.env`, verifies `/`, `/api/health`, `/api/examples`, rolls back on failure. |
| [`README.md`](README.md) & [`SECURITY.md`](SECURITY.md) | Quickstart, architecture overview, and vulnerability reporting policy. |

## Verification commands

- Full stack + browser tests:
  ```bash
  docker compose up --build --detach
  npm test --prefix apps/web
  docker compose down
  ```
- API & MCP unit/integration tests: see [README.md](README.md) and `apps/api/pyproject.toml`.

## Work on an issue

1. Read the issue and its acceptance criteria. Check the working tree and the existing branch or PR before starting.
2. Use a short-lived branch from `main` and keep the changes scoped to the issue. Keep work-in-progress commits on the branch.
3. Verify changes with the local Compose stack and tests before opening a PR. Include what you checked in the PR and link the issue with `Closes #<number>` when all its criteria are met.
4. Check CI before merging. When a production deploy is triggered, verify the run and the public result.

Use English for public documentation, issues, and PRs. Keep internal briefs, personal information, and credentials outside the public repository. Report vulnerabilities through the channel in [SECURITY.md](SECURITY.md).
