# Workspace format

A workspace is a local directory selected by the user. The canonical agent instructions for a workspace live in [workspace-agents.md](workspace-agents.md) (also served at `/workspace-agents.md`). An example fixture is included in [examples/workspace](../examples/workspace/AGENTS.md); copy the sample folder before editing it.

```text
workspace/
  AGENTS.md
  apps/
    <app-id>/
      manifest.json
      index.html
  data/
    <app-id>.json
```

## Open a local workspace in the browser

In desktop Chromium browsers (Chrome, Edge, Brave, Arc), open **Workspace** on [airoppean.com](https://airoppean.com/) and click **Open folder** (no account required). Select your local workspace folder to list all valid projects under `apps/`. Clicking an app renders its `index.html` inside an isolated `<iframe sandbox="allow-scripts">` (opaque origin, no `allow-same-origin`, strict CSP `default-src 'none'; connect-src 'none'`).

When a project opts in via `dataSchema`, the browser runner exposes a validated `postMessage` `window.projectData` bridge that writes directly to `data/<id>.json` in your selected folder, including offline once the PWA shell is cached. In Safari, Firefox, and mobile browsers where `showDirectoryPicker` is unavailable, Workspace hides the local folder picker and offers the guest apps and standalone fallback guidance.

## Application files

AIroppean looks for projects directly under `apps/` (flat layout; nested project directories are ignored). Give each project a stable ID using lowercase letters, digits and hyphens matching its directory name:

| Field | Value or rule |
| --- | --- |
| `schemaVersion` | `1` for this layout. |
| `id` | The stable project ID, such as `task-list` or `packing-list`. |
| `name` | The display name shown in Workspace. |
| `entry` | `index.html` in the project directory. |
| `dataSchema` | Optional. Set to `"json-v1"` for general JSON object persistence (`read()`, `save(value)`), or `"task-list-v1"` for task records (`read()`, `setDone(taskId, done)`). |

Both the browser runner and the optional Linux desktop prototype read version 1 manifests up to 64 KiB and render `index.html` up to 4 MiB. Keep CSS, JavaScript, and SVG inline and embed images as data URLs.

## User data and updates

User records live separately in `data/<id>.json` (up to 1 MiB). Keeping the same project ID and data file when updating `index.html` preserves accumulated records automatically:

- **`json-v1` (recommended for new apps):** `window.projectData.read()` returns the parsed JSON value from `data/<id>.json` (or `null` if not yet created); `window.projectData.save(value)` validates and saves JSON atomically.
- **`task-list-v1` (fixture schema):** `data/<id>.json` has `schemaVersion: 1` and a `tasks` array of `{ id, title, done }` objects. `window.projectData.read()` returns the task list; `window.projectData.setDone(taskId, done)` updates one task's Boolean while preserving unknown fields on disk.

## Optional Linux/WSLg desktop prototype

In the optional Electron client (`apps/desktop/`), choose a folder and click **Prepare workspace** to create missing `AGENTS.md`, `README.md`, `apps/` and `data/` entries without overwriting existing files, **Copy for agent** to copy a task prompt with the exact folder path, **Refresh projects** to rescan, and **Export** / **Import project** to transfer single-project bundles between workspaces. The Linux client rejects linked files and symbolic links below the workspace root.
