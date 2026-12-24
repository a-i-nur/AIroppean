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

## Application files

The desktop client will look for projects under `apps/`. Give each project a stable ID using lowercase letters, digits and hyphens. The ID matches the directory name. Use this manifest for the first example:

| Field | Value or rule |
| --- | --- |
| `schemaVersion` | `1` for this layout. |
| `id` | The stable project ID, such as `task-list`. |
| `name` | The name shown to the user. |
| `entry` | `index.html` in the project directory. |

Keep the example self-contained so it can be opened offline. The HTML has no automatic access to the workspace filesystem. The desktop runtime will enforce isolation before enabling import of user-created apps.

## User data and updates

This example stores records in `data/task-list.json`, with its own `schemaVersion` and a list of tasks. Each task has a stable `id`, a `title`, and a Boolean `done` field. The initial file contains sample data.

Read the workspace's `AGENTS.md` before making changes. Create or update files under `apps/<id>/` for application code. Keep the existing ID and leave `data/<id>.json` intact on ordinary HTML updates. New seed records belong in a new project's data file. If an existing data shape needs to change, preserve the original file and make the migration a separate, explicit change.

## Try the task list

Open [index.html](../examples/workspace/apps/task-list/index.html) from the example workspace directly in a browser with JavaScript enabled. Use **Load task data** to choose [data/task-list.json](../examples/workspace/data/task-list.json). The page reports the filename and how many tasks loaded. Mark a task done, then use **Download task data** to save an updated JSON file. Reopen or replace only the HTML and load the downloaded data to verify that the changed state is preserved.

In this standalone sample the user controls import and export. Automatic saving and the desktop import workflow are separate tasks.
