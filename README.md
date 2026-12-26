# AIroppean

Open **Workspace** to try three guest apps without an account. Plan tasks by weekday, check off groceries by category or track habits for the week. Records stay in this browser. **Reset all** restores all three samples while keeping your language and theme. Existing guest task lists appear under Monday in the planner.

To make your own HTML app, select **Get started**, then **Copy instructions**. Paste the instructions into a coding agent that can create files on your computer. Open the task list from the agent’s reply. Use **Load** to select the records file and **Save** to download a new copy. Load the latest copy next time.

The site and installed app offer the guest Workspace. The [catalog](https://github.com/a-i-nur/AIroppean/issues/10) and [desktop Chromium folder integration](https://github.com/a-i-nur/AIroppean/issues/11) are planned. The optional Linux/WSLg desktop prototype already opens workspace folders. You can copy a separate setup request for your agent from the Linux section.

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

After the first successful load, check the offline status under **Use AIroppean on your device**. In a supported Chromium browser use the install button when offered or the browser menu. On iOS, open the site in Safari and use **Share → Add to Home Screen**. You can reopen the guest Workspace offline without installing.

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
