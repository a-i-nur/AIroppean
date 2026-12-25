# AIroppean

AIroppean is a project for running and organizing personal HTML apps built with your AI agent. The desktop prototype opens HTML projects from a local workspace. This repository also serves the static project site at [airoppean.com](https://airoppean.com/). Follow the [MVP issues](https://github.com/a-i-nur/AIroppean/issues) for the status of the desktop client and web demo.

## Run the desktop prototype

Use Node.js 24 and npm in a graphical Ubuntu/Linux session or in WSLg. From the repository root, run:

```sh
cd apps/desktop
npm ci
npm start
```

The first launch downloads Electron. In the window, click **Choose workspace folder** and select a writable copy of `examples/workspace` from this repository. Click **Personal Task List** in the project list to open it offline in a separate window. Mark a task done and wait for the save confirmation. To move it to another workspace, use **Export** beside the project, choose the new workspace, and click **Import project**. Close the window and run `npm start` again to see the same folder and its current projects. If the folder becomes unavailable, use **Choose workspace folder** to pick another one.

To start a new project with a coding agent, choose a folder, click **Prepare workspace**, then write a task and click **Copy for agent**. Paste the prompt into your agent. Click **Refresh projects** when the agent finishes.

Run the desktop tests with `npm test` from `apps/desktop` in the same graphical session. CI runs these tests under Xvfb with the Chromium sandbox enabled. The tests cover workspace preparation, the clipboard handoff, isolation, saved records across a full process restart and HTML update, and project transfer using temporary workspaces and loopback network fixtures. See the [workspace format](docs/workspace-format.md) for supported project files and runtime limits.

## Run the site locally

Install Git and Docker with the Compose plugin. The local site uses port 8081.

```sh
git clone https://github.com/a-i-nur/AIroppean.git
cd AIroppean
docker compose up --build --detach
```

Open [http://127.0.0.1:8081/](http://127.0.0.1:8081/) or verify the response with curl:

```sh
curl --fail --silent --show-error --retry 8 --retry-all-errors \
  --retry-delay 1 http://127.0.0.1:8081/ | cmp index.html -
```

Stop the local site when you finish:

```sh
docker compose down
```

## Example workspace

The [workspace format](docs/workspace-format.md) describes the sample task list, how to try it in a browser, and where to keep its data when the HTML changes.

## Contribute

Pick a [GitHub issue](https://github.com/a-i-nur/AIroppean/issues), create a short-lived branch from `main`, and open a pull request with a summary and your verification steps. GitHub Actions scans commits for secrets, builds the Docker image, and checks the HTTP response. A merge to `main` runs the same checks before deployment to the public site.

Agent instructions are in [AGENTS.md](AGENTS.md). Follow [SECURITY.md](SECURITY.md) for sensitive reports.

## License

The project is licensed under the [Apache License 2.0](LICENSE).
