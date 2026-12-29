# airoppean Workspace Instructions (`AGENTS.md`)

Place this file at the root of your local workspace folder (one root `AGENTS.md` governs the whole workspace; do not duplicate it into individual app folders).

## 1. Flat workspace layout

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

- Every mini-app lives directly under `apps/<app-id>/`. Use lowercase letters, digits, and hyphens only (`/^[a-z0-9-]+$/`), matching the directory name.
- **No nested project folders** (never create `apps/group/sub-app/`).
- Keep all other apps in `apps/` and all other files in `data/` untouched.
- Never overwrite existing user data files in `data/` when updating an app's HTML.

## 2. Manifest schema (`apps/<app-id>/manifest.json`)

Maximum size: `64 KiB`.

```json
{
  "schemaVersion": 1,
  "id": "packing-list",
  "name": "Packing List",
  "icon": "suitcase",
  "entry": "index.html",
  "dataSchema": "json-v1"
}
```

| Field | Rule |
| --- | --- |
| `schemaVersion` | Must be `1`. |
| `id` | Stable lowercase project ID matching the directory name. |
| `name` | Human-readable display name shown in Workspace. |
| `icon` | Optional. Pick the closest built-in Workspace icon preset for the sidebar: `calendar`, `cart`, `leaf`, `checklist`, `wallet`, `book`, `timer`, `suitcase`, `note`, `chart`, `heart`, `film`, `music`, `home`, `code`, `star`, `tooth`, `trophy`, `brain`, `file`, or `app`. |
| `entry` | Must be `"index.html"`. |
| `dataSchema` | Optional. Use `"json-v1"` for new apps (general JSON object persistence), or `"task-list-v1"` for task lists compatible with the legacy task schema. Omit for stateless apps. |

## 3. Self-contained offline HTML (`apps/<app-id>/index.html`)

Maximum size: `4 MiB`.

- Inline all CSS, JavaScript, and icons (inline SVG).
- **No external network dependencies:** no CDNs, remote fonts, remote images, external scripts, or `fetch()` calls. The isolated airoppean runner enforces `default-src 'none'; connect-src 'none'`.
- **Sandbox-safe controls:** use `<button type="button">` with click / Enter-key listeners and inline confirmation instead of native `<form>` submissions or `window.confirm()`, because `<iframe sandbox="allow-scripts">` intentionally blocks native form submission and modal dialogs.
- **No XSS:** always render user-provided text with `textContent` or `document.createTextNode`, never `innerHTML`.
- Never include credentials, secrets, or private personal data in template code.

## 4. Mobile-first adaptive UI standard

Apps built on a computer should feel great on both desktop and mobile (including mobile PWA after sync):

- Include `<meta name="viewport" content="width=device-width, initial-scale=1">`.
- Design fluidly from `360px` to `1440px` with zero horizontal overflow.
- Make interactive buttons, checkboxes, and inputs at least `44px` tall for comfortable touch use.
- Support both light and dark themes (`prefers-color-scheme` or a built-in toggle) with readable contrast.
- Provide clear empty states, save-status feedback, and an actionable error message if saving fails.

## 5. User data contract and safe HTML updates

Maximum data file size: `1 MiB` (`data/<app-id>.json`).

- **Inside airoppean Workspace (`window.projectData` is defined):**
  - When `dataSchema` is `"json-v1"`:
    - `await window.projectData.read()` returns the parsed JSON value from `data/<app-id>.json`, or `null` if no file exists yet.
    - `await window.projectData.save(data)` validates and saves the JSON value to `data/<app-id>.json`.
  - When `dataSchema` is `"task-list-v1"`:
    - `await window.projectData.read()` returns `{ id, title, done }[]`.
    - `await window.projectData.setDone(taskId, done)` updates one task's `done` flag while preserving unknown fields on disk.
- **Standalone browser fallback (`window.projectData` is undefined):**
  - Save automatically in `localStorage` under a project-specific key, seed clean example data on first open, and confirm before resetting.
- **When updating an existing app's `index.html`:** inspect `data/<app-id>.json` first, preserve existing fields and user records, and keep backwards compatibility with existing saved records.

## 6. Verification and end-of-reply summary

Before finishing:
1. Check that `manifest.json` and `data/<app-id>.json` are valid JSON within size limits.
2. Check that `index.html` has no external URLs, uses `textContent` for user text, and adapts cleanly from `360px` to `1440px`.
3. End your reply with a concise handoff:
   - **Workspace folder:** the exact folder path and a clickable launch link `https://airoppean.com/?workspace=1#workspace?connect=<folder-name>&app=<app-id>` (or a reminder to refresh if the folder is already open).
   - **Current apps:** the list of app IDs and names currently under `apps/`.
   - **Next step:** ask whether to refine one of the existing apps or create a new mini-app alongside in `apps/`.

4. Replace the link placeholders with the actual app ID and the URL-encoded workspace **folder name**, not its absolute path. Keep names in the fragment after `#`; only the generic `workspace=1` flag goes in the query.
5. Show the exact absolute workspace path separately as copyable text. Include a manual fallback in the user's language. Open `https://airoppean.com/?workspace=1`, click **Open folder**, paste the path into the operating-system picker (Windows/Linux `Ctrl+L`, macOS `Command+Shift+G`), and select the workspace root containing `AGENTS.md` and `apps/`. Folder access requires the user's explicit selection.
6. If the agent runs in WSL or on a remote machine, check which path is accessible from the user's browser. Provide a verified accessible path or explain how to copy the workspace onto that computer. Do not present an inaccessible remote path as ready to open locally.
