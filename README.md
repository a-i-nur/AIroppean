# AIroppean

AIroppean helps you build personal HTML apps with a coding agent. Open **Showcase** to try Personal Task List without an account. Add, complete, filter or delete tasks. The demo stores tasks in this browser’s local storage and sends no records to a server. **Reset demo** restores the sample list and keeps your language and theme. Clearing site data removes both tasks and preferences.

**Copy for agent** gives your coding agent instructions to create a separate local workspace with its own HTML app and JSON data. Open the generated HTML directly and use its JSON import and export. The web app currently offers the guest example on desktop and mobile. The [catalog](https://github.com/a-i-nur/AIroppean/issues/10) and [desktop Chromium folder integration](https://github.com/a-i-nur/AIroppean/issues/11) are planned. The optional Linux/WSLg desktop prototype already opens workspace folders.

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

After the first successful load, check **Install AIroppean** for offline readiness. In a supported Chromium browser use the install button when offered or the browser menu. On iOS, open the site in Safari and use **Share → Add to Home Screen**. You can reopen the site and guest list offline without installing.

To run the browser checks against Compose, use Node.js 24 and Google Chrome (or set `CHROME_BIN` to a Chromium executable). From the repository root run

```sh
npm ci --prefix apps/web
npm test --prefix apps/web
```

The root `index.html` and [web assets](apps/web/public/) ship together. Docker computes a new service worker cache name from the shell files. Include new offline assets in `sw.js` and the Dockerfile hash inputs. Close all open tabs of the previous version to let an updated worker take over.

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
