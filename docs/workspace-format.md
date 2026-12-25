# Workspace format

A workspace is a local directory selected by the user. This first format is illustrated in [the example workspace](../examples/workspace/AGENTS.md). Copy the sample folder before editing it.

```text
workspace/
  AGENTS.md
  apps/
    task-list/
      manifest.json
      index.html
  data/
    task-list.json
```

## Prepare a workspace and hand off a task

Choose a folder in the desktop app and click **Prepare workspace**. This creates missing `AGENTS.md`, `README.md`, `apps/` and `data/` entries. You can run preparation again to create missing entries and keep your own instructions or project files.

Enter a task and click **Copy for agent**. The clipboard receives the task you typed, the selected folder's exact path and instructions to read its `AGENTS.md`. Paste it into a local coding agent with access to that folder. After the agent writes the new project, click **Refresh projects** to rescan the selected folder and open the project.

## Application files

The desktop client looks for projects under `apps/`. Give each project a stable ID using lowercase letters, digits and hyphens. The ID matches the directory name. Use this manifest for the first example:

| Field | Value or rule |
| --- | --- |
| `schemaVersion` | `1` for this layout. |
| `id` | The stable project ID, such as `task-list`. |
| `name` | The name shown to the user. |
| `entry` | `index.html` in the project directory. |
| `dataSchema` | Optional. Set to `task-list-v1` to enable task records for this project. |

Click a project in the desktop workspace list to open it in its own sandboxed window. The Linux client reads version 1 manifests up to 64 KiB and renders the selected project's `index.html` up to 4 MiB. Keep CSS and JavaScript inline and embed images with data URLs. Use regular files for the manifest and entry. The client rejects linked files and symbolic links in the path below the workspace.

The project window has no Node.js, shell API or direct filesystem access. Network requests, navigation to other pages, popups, file pickers and downloads are blocked. The project window uses a temporary session and an opaque origin with browser storage disabled.

## User data and updates

Personal Task List stores its records in `data/task-list.json`. A task data file has `schemaVersion: 1` and an array named `tasks`. Each record has a unique non-empty string `id`, a non-empty string `title`, and a Boolean `done`. The desktop client reads task data files up to 1 MiB.

A project with `dataSchema: "task-list-v1"` gets `window.projectData` in its isolated desktop window. Both methods return promises.

- `read()` returns the project's task IDs, titles and completion states.
- `setDone(taskId, done)` updates the Boolean for an existing record. The desktop client chooses `data/<id>.json` from the open project's identity and publishes changes with an atomic file replacement. A failed save leaves the previous file available. Personal Task List restores the checkbox and shows an error on failure.

Keep the project ID and its data file when replacing `index.html`. If you copied the example before desktop persistence was available, add the `dataSchema` field to its manifest when updating the HTML. Close the preview before manually editing its JSON.

## Export and import a project

Click **Export** beside a project and choose a parent directory. The desktop client creates `<id>-export/` with the same workspace layout. It copies `apps/<id>/manifest.json`, `apps/<id>/index.html` and the project's `data/<id>.json` when present. A project that declares the task data schema must include its JSON.

Choose a destination workspace in the desktop app. A new empty directory works. Click **Import project** and select the exported folder. The client validates the single project and its records before copying them and refreshes the destination list on success. A conflicting project ID or data filename prevents import. Export also requires an unused destination folder name.

## Try the task list

Copy [the example workspace](../examples/workspace) to a writable directory and select the copy in the desktop client. Open **Personal Task List** and mark a task done. The app saves the change automatically. Reopen the desktop client and project to verify the checkmark.

The [standalone browser example](../examples/workspace/apps/task-list/index.html) also supports manual **Load task data** and **Download task data** with the same JSON format.
