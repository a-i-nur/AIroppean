# AIroppean

**AIroppean** is an open-source, web-first workspace and Progressive Web App (PWA) for running and organizing small personal HTML apps built with your AI coding agent — without deploying each tool separately or losing your data when the HTML changes.

Try it live at **[airoppean.com](https://airoppean.com/)** (offline-capable PWA in English, German, French, and Russian; no account required).

## How it works

1. **Try right away in the guest Workspace:** Open [airoppean.com](https://airoppean.com/) without signing in to use three interactive offline tools — a weekly task planner, grocery list, and habit tracker. Records stay in your browser with one-click reset.
2. **Build with your own coding agent:** Open **Get started** and copy the workspace instructions into your local coding agent (such as Codex, Claude Code, or Mistral Vibe). The agent creates a self-contained HTML app and a separate JSON data file following the [workspace format](docs/workspace-format.md).
3. **Update HTML without losing data:** Application files (`apps/<id>/index.html` and `manifest.json`) stay strictly separate from user records (`data/<id>.json`), so redesigning or extending an app preserves accumulated data.

## Current status and roadmap

| Component | Status | Notes |
| --- | --- | --- |
| **Web app & PWA** (`index.html`, `apps/web/`) | Live at [airoppean.com](https://airoppean.com/) | Responsive EN/DE/FR/RU shell, light/dark themes, offline service worker, three interactive guest apps, Playwright browser suite, automated deployment. |
| **Workspace format** (`docs/workspace-format.md`, `docs/workspace-agents.md`, `examples/workspace/`) | Implemented | Versioned manifest (`schemaVersion: 1`), self-contained HTML entry, separate JSON records (`data/<id>.json`). |
| **Browser local workspace & isolated web runner** (`apps/web/public/local-workspace.js`, `runner.js`, `docs/workspace-agents.md`) | Live at [airoppean.com](https://airoppean.com/) | Direct local folder access in desktop Chromium (`File System Access API`), canonical `/workspace-agents.md`, sandboxed `<iframe sandbox="allow-scripts">` runner with strict CSP and `postMessage` persistence (`json-v1` & `task-list-v1`), and Safari/Firefox/mobile fallbacks. |
| **Catalog API & public MCP** | Planned ([#10](https://github.com/a-i-nur/AIroppean/issues/10)) | FastAPI + PostgreSQL catalog with migrations and unauthenticated `/mcp` endpoint (`get_workspace_rules`, `list_examples`, `get_example`, `validate_app`). |
| **Flagship templates & pre-release audit** | Planned ([#25](https://github.com/a-i-nur/AIroppean/issues/25), [#26](https://github.com/a-i-nur/AIroppean/issues/26)) | Interactive onboarding apps, polished template collection, and full multilingual UX audit ahead of [MVP-12](https://github.com/a-i-nur/AIroppean/issues/12). |

Follow [GitHub Issues](https://github.com/a-i-nur/AIroppean/issues) for progress and post-MVP plans (optional per-project cloud sync, authenticated MCP draft publishing, and cross-platform native desktop builds).

## Run the web app locally

Install Git and Docker with the Compose plugin. The local site listens on `127.0.0.1:8081`.

```sh
git clone https://github.com/a-i-nur/AIroppean.git
cd AIroppean
docker compose up --build --detach
```

Open [http://127.0.0.1:8081/](http://127.0.0.1:8081/) or verify the served HTML with curl:

```sh
curl --fail --silent --show-error --retry 8 --retry-all-errors \
  --retry-delay 1 http://127.0.0.1:8081/ | cmp index.html -
```

After the first load, you can verify offline status under **Use AIroppean on your device** and install the PWA from a supported Chromium browser or via **Share → Add to Home Screen** on iOS Safari.

### Run the browser test suite

Use Node.js 24 and Google Chrome (or set `CHROME_BIN` to a Chromium executable). With the local Compose container running:

```sh
npm ci --prefix apps/web
npm test --prefix apps/web
```

The root `index.html` and [web assets](apps/web/public/) ship together. The Docker build computes a versioned service worker cache name from the packaged assets; include any new offline files in `sw.js` and the `Dockerfile` hash inputs, and close previous tabs so an updated worker activates cleanly.

Stop the local site when finished:

```sh
docker compose down
```

## Security and CI

The `main` branch requires pull requests and passing GitHub Actions checks before merge:

- **Secret scanning:** Pinned Gitleaks runs offline (`--network none`) with redacted output against commit history on every PR and `main` push.
- **Web & isolation verification:** Docker build, HTTP byte-comparison smoke test, and headless Chromium tests covering 320–1440 px layouts, all four locales, offline reload, storage persistence, reset, clipboard fallback, sandboxed `<iframe sandbox="allow-scripts">` CSP/`postMessage` boundaries, and local folder persistence.
- **Safe deployment:** Merging to `main` deploys via SSH and checks the live HTTPS response; `scripts/deploy-static.sh` automatically restores the previous revision if the local check fails.

## Repository layout

```text
index.html                  Public web entry point
apps/web/                   PWA assets, EN/DE/FR/RU translations, isolated runner, NGINX config, Chromium tests
docs/workspace-format.md    Workspace directory layout, manifest schema, and runtime limits
docs/workspace-agents.md    Canonical workspace AGENTS.md (also served at /workspace-agents.md)
examples/workspace/         Sample workspace fixture with separate JSON records
scripts/deploy-static.sh    Host deployment verification and rollback script
.github/workflows/ci.yml    Gitleaks, Docker/Playwright checks, production deployment
```

## Contribute

Pick a [GitHub issue](https://github.com/a-i-nur/AIroppean/issues), create a short-lived branch from `main`, and open a pull request with a summary and verification steps.

Repository rules for agents are in [AGENTS.md](AGENTS.md). Report security vulnerabilities privately via [SECURITY.md](SECURITY.md).

## License

Licensed under the [Apache License 2.0](LICENSE).
