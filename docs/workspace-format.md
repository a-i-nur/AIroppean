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

Click a project in the desktop workspace list to open it in its own sandboxed window. The Linux client reads version 1 manifests up to 64 KiB and renders the selected project's `index.html` up to 4 MiB. Keep CSS and JavaScript inline and embed images with data URLs. Use regular files for the manifest and entry. The client rejects linked files and symbolic links in the path below the workspace.

The project window has no Node.js, workspace API or access to other files. Network requests, navigation to other pages, popups, file pickers and downloads are blocked. The project window uses a temporary session and an opaque origin with browser storage disabled.

## User data and updates

This example stores records in `data/task-list.json`, with its own `schemaVersion` and a list of tasks. Each task has a stable `id`, a `title`, and a Boolean `done` field. The initial file contains sample data.

Read the workspace's `AGENTS.md` before making changes. Create or update files under `apps/<id>/` for application code. Keep the existing ID and leave `data/<id>.json` intact on ordinary HTML updates. New seed records belong in a new project's data file. If an existing data shape needs to change, preserve the original file and make the migration a separate, explicit change.

## Try the task list

Open [index.html](../examples/workspace/apps/task-list/index.html) from the example workspace directly in a browser with JavaScript enabled. Use **Load task data** to choose [data/task-list.json](../examples/workspace/data/task-list.json). The page reports the filename and how many tasks loaded. Mark a task done, then use **Download task data** to save an updated JSON file. Reopen or replace only the HTML and load the downloaded data to verify that the changed state is preserved.

Use the standalone browser example for JSON import and export. Task data controls in the desktop client are planned for a later milestone.
