# airoppean

**airoppean** is an open-source, web-first workspace and Progressive Web App (PWA) for running and organizing small personal HTML apps built with your AI coding agent – without deploying each tool separately or losing your data when the HTML changes.

Try it live at **[airoppean.com](https://airoppean.com/)** (offline-capable PWA in English, German, French, and Russian; no account required).

## How it works

1. **Try right away in the guest Workspace:** Open [airoppean.com](https://airoppean.com/) without signing in to use three interactive offline tools – a weekly task planner, grocery list, and habit tracker. Records stay in your browser with one-click reset.
   Open **Examples** to try [seven multilingual HTML apps](apps/api/app/examples/), from a movie watchlist to a housing calculator. Download the original HTML or copy a prompt for your agent. Guest edits stay in this browser and are excluded from downloads.
2. **Build with your own coding agent:** Open **Get started** and copy the workspace instructions into your local coding agent (such as Codex, Claude Code, or Mistral Vibe). The agent creates a self-contained HTML app and a separate JSON data file following the [workspace format](docs/workspace-format.md).
3. **Update HTML without losing data:** Application files (`apps/<id>/index.html` and `manifest.json`) stay strictly separate from user records (`data/<id>.json`), so redesigning or extending an app preserves accumulated data.

## Current status and roadmap

| Component | Status | Notes |
| --- | --- | --- |
| **Web app & PWA** (`index.html`, `apps/web/`) | Live at [airoppean.com](https://airoppean.com/) | Responsive EN/DE/FR/RU shell, light/dark themes, offline service worker, three interactive guest apps, Playwright browser suite, automated deployment. |
| **Workspace format** (`docs/workspace-format.md`, `docs/workspace-agents.md`, `examples/workspace/`) | Implemented | Versioned manifest (`schemaVersion: 1`), self-contained HTML entry, separate JSON records (`data/<id>.json`). |
| **Browser local workspace & isolated web runner** (`apps/web/public/local-workspace.js`, `runner.js`, `docs/workspace-agents.md`) | Live at [airoppean.com](https://airoppean.com/) | Direct local folder access in desktop Chromium (`File System Access API`), canonical `/workspace-agents.md`, sandboxed `<iframe sandbox="allow-scripts">` runner with strict CSP and `postMessage` persistence (`json-v1` & `task-list-v1`), and Safari/Firefox/mobile fallbacks. |
| **Catalog API & public MCP** (`apps/api/`) | Implemented | FastAPI + PostgreSQL catalog with Alembic migrations (`/api/health`, `/api/examples`, `/api/examples/{slug}`) and unauthenticated Streamable HTTP `/mcp` (`get_workspace_rules`, `list_examples`, `get_example`, `validate_app`). |
| **Guest examples** | [Catalog](https://airoppean.com/api/examples) | Each example has an icon, a manifest and a single offline-capable HTML file. The Workspace sets the theme and language. |

Follow [GitHub Issues](https://github.com/a-i-nur/AIroppean/issues) for progress and post-MVP plans (optional per-project cloud sync, authenticated MCP draft publishing, and cross-platform native desktop builds).

## Release verification and legal information

Provider and privacy information are linked from the footer and available at `/impressum.html` and `/datenschutz.html`, including offline. Both pages currently contain marked placeholders for missing operator information. They are not finalized legal notices.

See the [release verification record](docs/release-verification.md) for automated coverage and the remaining manual and operator checks.

## Run the stack locally

Install Git and Docker with the Compose plugin. `compose.yaml` starts `web` (NGINX + PWA), `api` (FastAPI + public MCP), and `postgres`. Only `web` binds to the host (`127.0.0.1:8081`); `api` and `postgres` stay internal to the Compose network.

```sh
git clone https://github.com/a-i-nur/AIroppean.git
cd AIroppean
docker compose up --build --detach --wait
```

Open [http://127.0.0.1:8081/](http://127.0.0.1:8081/) or verify the web shell, catalog API, and public MCP endpoint with curl:

```sh
curl --fail --silent --show-error --retry 8 --retry-all-errors \
  --retry-delay 1 http://127.0.0.1:8081/ | cmp index.html -
curl --fail --silent --show-error http://127.0.0.1:8081/api/health
curl --fail --silent --show-error http://127.0.0.1:8081/api/examples
curl --fail --silent --show-error \
  -H 'Accept: application/json, text/event-stream' \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' \
  http://127.0.0.1:8081/mcp
```

For production deployments, create `.env` from [.env.example](.env.example) with a strong `POSTGRES_PASSWORD`.

After the first load, you can verify offline status under **Install like a regular app** and install the PWA from a supported Chromium browser or via **Share → Add to Home Screen** on iOS Safari.

### Run the browser and API test suites

Use Node.js 24 and Google Chrome (or set `CHROME_BIN` to a Chromium executable). With the local Compose stack running:

```sh
npm ci --prefix apps/web
npm test --prefix apps/web
```

To run the FastAPI, Alembic migration, validator, and MCP test suite against a clean PostgreSQL database:

```sh
python3 -m venv apps/api/.venv
apps/api/.venv/bin/pip install -e "apps/api[dev]"
TEST_DATABASE_URL="postgresql+psycopg://airoppean:airoppean@127.0.0.1:5432/airoppean_test" \
  apps/api/.venv/bin/pytest apps/api/tests -v
```

The root `index.html` and [web assets](apps/web/public/) ship together. The Docker build computes a versioned service worker cache name from the packaged assets; include any new offline files in `sw.js` and the `Dockerfile` hash inputs, and close previous tabs so an updated worker activates cleanly.

Stop the local stack when finished:

```sh
docker compose down
```

## Security and CI

The `main` branch requires pull requests and passing GitHub Actions checks before merge:

- **Secret scanning:** Pinned Gitleaks runs offline (`--network none`) with redacted output against commit history on every PR and `main` push.
- **API, PostgreSQL & MCP verification:** Repeatable Alembic migrations on a clean PostgreSQL database, catalog version read/write and error-code (`404`/`422`) integration tests, single-file app validation rules, and Streamable HTTP `/mcp` tool checks.
- **Web & isolation verification:** Full Docker Compose stack (`web` + `api` + `postgres`), HTTP byte-comparison and `/api/*`/`/mcp` smoke tests, and headless Chromium tests covering 320–1440 px layouts, all four locales, offline reload and catalog fallback, storage persistence, reset, clipboard fallback, sandboxed `<iframe sandbox="allow-scripts">` CSP/`postMessage` boundaries, and local folder persistence.
- **Safe deployment:** Merging to `main` deploys via SSH and checks the live HTTPS response; `scripts/deploy-static.sh` verifies `/`, `/api/health`, and `/api/examples` and automatically restores the previous revision if a release fails.

## Repository layout

```text
index.html                  Public web entry point
compose.yaml                Docker Compose stack (web, api, postgres)
.env.example                Environment template for PostgreSQL credentials
apps/web/                   PWA assets, EN/DE/FR/RU translations, isolated runner, NGINX proxy, Chromium tests
apps/api/                   FastAPI catalog API, Alembic migrations, shared app validator, public /mcp server, pytest suite
docs/workspace-format.md    Workspace directory layout, manifest schema, and runtime limits
docs/workspace-agents.md    Canonical workspace AGENTS.md (also served at /workspace-agents.md)
examples/workspace/         Sample workspace fixture with separate JSON records
scripts/deploy-static.sh    Host deployment verification and rollback script
.github/workflows/ci.yml    Gitleaks, PostgreSQL/API/MCP pytest, Compose/Playwright checks, production deployment
```

## Contribute

Pick a [GitHub issue](https://github.com/a-i-nur/AIroppean/issues), create a short-lived branch from `main`, and open a pull request with a summary and verification steps.

Repository rules for agents are in [AGENTS.md](AGENTS.md). Report security vulnerabilities privately via [SECURITY.md](SECURITY.md).

## License

Licensed under the [Apache License 2.0](LICENSE).
