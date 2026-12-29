import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";

const url = process.env.SITE_URL || "http://127.0.0.1:8081";
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let browser;

before(async () => {
  const executablePath = process.env.CHROME_BIN;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: "chrome" });
});

after(async () => browser?.close());

async function open(t, options = {}) {
  const context = await browser.newContext({ locale: "en", viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  return page;
}

// Installs an in-memory FileSystemDirectoryHandle fixture for window.showDirectoryPicker.
async function installMockFolder(page, tree) {
  await page.addInitScript(initialTree => {
    window.__mockFs = structuredClone(initialTree);

    function makeFileHandle(parentObj, name) {
      return {
        kind: "file",
        name,
        async getFile() {
          const content = parentObj[name];
          if (typeof content !== "string") throw new DOMException("Missing file", "NotFoundError");
          return new File([content], name, { type: "text/plain" });
        },
        async createWritable() {
          let staged = "";
          return {
            async write(data) { staged += String(data); },
            async close() { parentObj[name] = staged; },
            async abort() {},
          };
        },
      };
    }

    function makeDirHandle(obj, name) {
      return {
        kind: "directory",
        name,
        async getDirectoryHandle(child, opts = {}) {
          if (Object.hasOwn(obj, child) && typeof obj[child] === "object" && obj[child] !== null) {
            return makeDirHandle(obj[child], child);
          }
          if (opts.create) {
            obj[child] = {};
            return makeDirHandle(obj[child], child);
          }
          throw new DOMException("Missing directory: " + child, "NotFoundError");
        },
        async getFileHandle(child, opts = {}) {
          if (Object.hasOwn(obj, child) && typeof obj[child] === "string") {
            return makeFileHandle(obj, child);
          }
          if (opts.create) {
            obj[child] = "";
            return makeFileHandle(obj, child);
          }
          throw new DOMException("Missing file: " + child, "NotFoundError");
        },
        async *entries() {
          for (const [key, value] of Object.entries(obj)) {
            if (typeof value === "object" && value !== null) {
              yield [key, makeDirHandle(value, key)];
            } else {
              yield [key, makeFileHandle(obj, key)];
            }
          }
        },
      };
    }

    window.showDirectoryPicker = async () => makeDirHandle(window.__mockFs, "airoppean-workspace");
  }, tree);
}

test("canonical workspace AGENTS.md is served and referenced in Copy instructions", async t => {
  const page = await open(t);
  await page.goto(url);
  const expected = await fs.readFile(path.join(repoRoot, "docs/workspace-agents.md"), "utf8");
  const response = await page.request.get(url + "/workspace-agents.md");
  assert.equal(response.status(), 200);
  const served = await response.text();
  assert.equal(served, expected);
  for (const required of [
    "No nested project folders",
    "360px",
    "1440px",
    "textContent",
    "window.projectData",
    "json-v1",
    "task-list-v1",
    "end-of-reply summary",
  ]) {
    assert.ok(served.includes(required), "Missing rule: " + required);
  }
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.copied = text; } },
    });
  });
  await page.click(".step [data-copy]");
  const copied = await page.evaluate(() => window.copied);
  assert.ok(copied.includes("https://airoppean.com/workspace-agents.md"));
});

test("isolated web runner enforces sandbox, opaque origin, CSP connect-src none, and postMessage boundaries", async t => {
  let connections = 0;
  const server = http.createServer((_req, res) => res.end("blocked"));
  server.on("connection", () => connections++);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const loopbackUrl = "http://127.0.0.1:" + server.address().port + "/leak";

  const neighborJson = JSON.stringify({
    schemaVersion: 1,
    tasks: [{ id: "n1", title: "Private neighbor", done: false }],
  });

  const boundaryHtml = `<!doctype html><html><head><meta charset="utf-8"></head><body>
    <h1>Boundary App</h1>
    <pre id="out">running</pre>
    <script>
      (async () => {
        let parentBlocked = false;
        try { void window.parent.document.title; } catch { parentBlocked = true; }
        let storageBlocked = false;
        try { localStorage.setItem("k", "v"); } catch { storageBlocked = true; }
        let fetchBlocked = false;
        try { await fetch(${JSON.stringify(loopbackUrl)}); } catch { fetchBlocked = true; }
        document.querySelector("#out").textContent = JSON.stringify({
          origin: self.origin,
          parentBlocked,
          storageBlocked,
          fetchBlocked,
          bridge: typeof window.projectData,
        });
      })();
    </script></body></html>`;

  const attackerHtml = `<!doctype html><html><head><meta charset="utf-8"></head><body>
    <h1>Attacker Task App</h1>
    <pre id="out">running</pre>
    <script>
      (async () => {
        window.parent.postMessage({ channel: "airoppean-project-data", token: "forged", reqId: "f1", op: "read", args: [] }, "*");
        const results = {};
        for (const [label, fn] of [
          ["readArgs", () => window.projectData.read("../neighbor.json")],
          ["unknownTask", () => window.projectData.setDone("n1", true)],
          ["badType", () => window.projectData.setDone("t1", "true")],
          ["extraArgs", () => window.projectData.setDone("t1", true, "extra")],
          ["noSaveMethod", () => Promise.resolve(typeof window.projectData.save === "undefined" ? Promise.reject(new Error("none")) : true)],
        ]) {
          results[label] = await fn().then(() => false, () => true);
        }
        results.validRead = (await window.projectData.read()).length === 1;
        document.querySelector("#out").textContent = JSON.stringify(results);
      })();
    </script></body></html>`;

  const page = await open(t);
  await installMockFolder(page, {
    apps: {
      boundary: {
        "manifest.json": JSON.stringify({ schemaVersion: 1, id: "boundary", name: "Boundary App", entry: "index.html" }),
        "index.html": boundaryHtml,
      },
      attacker: {
        "manifest.json": JSON.stringify({
          schemaVersion: 1, id: "attacker", name: "Attacker Task App", entry: "index.html", dataSchema: "task-list-v1",
        }),
        "index.html": attackerHtml,
      },
    },
    data: {
      attacker: undefined,
      "attacker.json": JSON.stringify({ schemaVersion: 1, tasks: [{ id: "t1", title: "Own task", done: false }] }),
      "neighbor.json": neighborJson,
    },
  });
  await page.goto(url + "/#workspace");
  await page.click("#open-folder");
  await page.click('[data-local-app="boundary"]');

  const iframe = page.locator("#runner-host iframe");
  assert.equal(await iframe.getAttribute("sandbox"), "allow-scripts");
  assert.equal(await iframe.getAttribute("referrerpolicy"), "no-referrer");

  const boundaryFrame = page.frameLocator("#runner-host iframe");
  await boundaryFrame.locator("#out").waitFor();
  await page.waitForFunction(() => {
    const f = document.querySelector("#runner-host iframe");
    return Boolean(f);
  });
  await boundaryFrame.getByText('"origin":"null"').waitFor();
  const boundaryResult = JSON.parse(await boundaryFrame.locator("#out").textContent());
  assert.deepEqual(boundaryResult, {
    origin: "null",
    parentBlocked: true,
    storageBlocked: true,
    fetchBlocked: true,
    bridge: "undefined",
  });
  assert.equal(connections, 0);

  await page.click('[data-local-app="attacker"]');
  const attackerFrame = page.frameLocator("#runner-host iframe");
  await attackerFrame.getByText('"validRead":true').waitFor();
  const attackerResult = JSON.parse(await attackerFrame.locator("#out").textContent());
  assert.deepEqual(attackerResult, {
    readArgs: true,
    unknownTask: true,
    badType: true,
    extraArgs: true,
    noSaveMethod: true,
    validRead: true,
  });
  assert.equal(await page.evaluate(() => window.__mockFs.data["neighbor.json"]), neighborJson);
});

test("local folder persists task-list-v1 and json-v1 across HTML updates and offline reload", async t => {
  const sampleHtml = await fs.readFile(path.join(repoRoot, "examples/workspace/apps/task-list/index.html"), "utf8");
  const sampleManifest = await fs.readFile(path.join(repoRoot, "examples/workspace/apps/task-list/manifest.json"), "utf8");
  const sampleData = JSON.parse(await fs.readFile(path.join(repoRoot, "examples/workspace/data/task-list.json"), "utf8"));
  sampleData.tasks[1].extra = "preserve-unknown-field";

  const notesHtml = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
    <h1>Quick Notes</h1>
    <input id="note" type="text">
    <button id="save" type="button">Save</button>
    <button id="oversize" type="button">Oversize</button>
    <p id="msg">loading</p>
    <script>
      const input = document.querySelector("#note");
      const msg = document.querySelector("#msg");
      (async () => {
        const saved = await window.projectData.read();
        if (saved && typeof saved.text === "string") input.value = saved.text;
        msg.textContent = "ready";
      })();
      document.querySelector("#save").onclick = async () => {
        await window.projectData.save({ text: input.value });
        msg.textContent = "saved";
      };
      document.querySelector("#oversize").onclick = async () => {
        try {
          await window.projectData.save({ blob: "x".repeat(1024 * 1024 + 50) });
          msg.textContent = "unexpected";
        } catch {
          msg.textContent = "rejected";
        }
      };
    </script></body></html>`;

  const page = await open(t);
  await installMockFolder(page, {
    apps: {
      "task-list": { "manifest.json": sampleManifest, "index.html": sampleHtml },
      notes: {
        "manifest.json": JSON.stringify({
          schemaVersion: 1, id: "notes", name: "Quick Notes", entry: "index.html", dataSchema: "json-v1",
        }),
        "index.html": notesHtml,
      },
      BadUpper: {
        "manifest.json": JSON.stringify({ schemaVersion: 1, id: "BadUpper", name: "Invalid", entry: "index.html" }),
        "index.html": "<h1>Nope</h1>",
      },
      broken: { "manifest.json": "{not-json", "index.html": "<h1>Broken</h1>" },
    },
    data: {
      "task-list.json": JSON.stringify(sampleData),
    },
  });

  await page.goto(url + "/#workspace");
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.click("#open-folder");
  await page.locator("#local-app-list button").first().waitFor();
  assert.deepEqual(
    await page.locator("#local-app-list button").allTextContents(),
    ["Personal Task List", "Quick Notes"],
  );

  // Personal Task List (task-list-v1) opens and persists edits while keeping extra fields.
  assert.ok(await page.locator("#window-foot").isHidden());
  assert.ok(await page.locator("#workspace.has-local").isVisible());
  assert.equal(await page.locator("#start-folder").evaluate(el => el.open), false);
  assert.equal(await page.locator("#examples-folder").evaluate(el => el.open), false);
  assert.match(await page.locator("#workspace-mode").innerText(), /airoppean-workspace/);
  assert.equal(await page.locator("#local-app-list svg.app-ico").count(), 2);
  const frame = page.frameLocator("#runner-host iframe");
  await frame.locator("#tasks input").nth(1).waitFor();
  assert.equal(await frame.locator("#tasks input").nth(1).isChecked(), false);
  await frame.locator("#tasks input").nth(1).check();
  await frame.getByText("Saved to this workspace.").waitFor();
  const savedTaskJson = JSON.parse(await page.evaluate(() => window.__mockFs.data["task-list.json"]));
  assert.equal(savedTaskJson.tasks[1].done, true);
  assert.equal(savedTaskJson.tasks[1].extra, "preserve-unknown-field");

  // Compatible HTML replacement preserves saved records byte-for-byte.
  const beforeData = await page.evaluate(() => window.__mockFs.data["task-list.json"]);
  await page.evaluate(() => {
    window.__mockFs.apps["task-list"]["index.html"] = window.__mockFs.apps["task-list"]["index.html"]
      .replace("<h1>Personal Task List</h1>", "<h1>Personal Task List v2</h1>");
  });
  await page.click("#refresh-folder");
  await frame.getByText("Personal Task List v2").waitFor();
  assert.equal(await frame.locator("#tasks input").nth(1).isChecked(), true);
  assert.equal(await page.evaluate(() => window.__mockFs.data["task-list.json"]), beforeData);

  // General json-v1 app saves and rejects >1 MiB payloads.
  await page.click('[data-local-app="notes"]');
  await frame.getByText("ready").waitFor();
  await frame.locator("#note").fill("Offline local persistence works");
  await frame.locator("#save").click();
  await frame.getByText("saved").waitFor();
  assert.deepEqual(
    JSON.parse(await page.evaluate(() => window.__mockFs.data["notes.json"])),
    { text: "Offline local persistence works" },
  );
  await frame.locator("#oversize").click();
  await frame.getByText("rejected").waitFor();
  assert.deepEqual(
    JSON.parse(await page.evaluate(() => window.__mockFs.data["notes.json"])),
    { text: "Offline local persistence works" },
  );

  // Offline PWA reload still opens the local workspace and runs the isolated app.
  await page.context().setOffline(true);
  await page.reload();
  await page.click("#open-folder");
  await frame.locator("#tasks input").nth(1).waitFor();
});

test("feature detection hides folder picker on Safari/Firefox desktop and shows mobile synced guidance on phones", async t => {
  // Desktop without showDirectoryPicker (Safari / Firefox)
  const desktopPage = await open(t, { viewport: { width: 1440, height: 900 } });
  await desktopPage.addInitScript(() => { delete window.showDirectoryPicker; });
  await desktopPage.goto(url + "/#workspace");
  assert.ok(await desktopPage.locator("#open-folder").isHidden());
  assert.ok(await desktopPage.locator("#local-fallback-note").isVisible());
  assert.ok(await desktopPage.locator("#mobile-sync-note").isHidden());
  assert.match(await desktopPage.locator("#local-fallback-note").innerText(), /Chrome|Edge/);

  // Mobile viewport without showDirectoryPicker
  const mobilePage = await open(t, { viewport: { width: 390, height: 844 } });
  await mobilePage.addInitScript(() => { delete window.showDirectoryPicker; });
  await mobilePage.goto(url + "/#workspace");
  await mobilePage.click("#folders");
  assert.ok(await mobilePage.locator("#open-folder").isHidden());
  assert.ok(await mobilePage.locator("#local-fallback-note").isHidden());
  assert.ok(await mobilePage.locator("#mobile-sync-note").isVisible());
});

test("workspace connect deep link shows banner and opens the requested app after picking a folder", async t => {
  const page = await open(t);
  await installMockFolder(page, {
    apps: {
      alpha: {
        "manifest.json": JSON.stringify({ schemaVersion: 1, id: "alpha", name: "Alpha App", entry: "index.html" }),
        "index.html": "<!doctype html><html><body><h1>Alpha</h1></body></html>",
      },
      zeta: {
        "manifest.json": JSON.stringify({ schemaVersion: 1, id: "zeta", name: "Zeta Notes", entry: "index.html" }),
        "index.html": "<!doctype html><html><body><h1>Zeta Ready</h1></body></html>",
      },
    },
    data: {},
  });
  await page.goto(url + "/#workspace?connect=airoppean-workspace&app=zeta");
  await page.locator("main.full").waitFor();
  assert.ok(await page.locator("#connect-banner").isVisible());
  assert.match(await page.locator("#connect-note").innerText(), /zeta/);
  assert.match(await page.locator("#connect-note").innerText(), /airoppean-workspace/);
  await page.click("#connect-open");
  const frame = page.frameLocator("#runner-host iframe");
  await frame.getByText("Zeta Ready").waitFor();
  assert.ok(await page.locator("#connect-banner").isHidden());
  assert.ok(await page.locator("#window-foot").isHidden());
  assert.equal(await page.locator("#runner-title").textContent(), "Zeta Notes");
});

test("launch links survive missing fragments and keep folder names out of the server query", async t => {
  const page = await open(t);
  await page.addInitScript(() => { window.picks = 0; });
  await installMockFolder(page, { apps: {}, data: {} });
  await page.addInitScript(() => {
    const picker = window.showDirectoryPicker;
    window.showDirectoryPicker = (...args) => { window.picks++; return picker(...args); };
  });
  await page.goto(url + "/?workspace=1#workspace?connect=Reading%20%26%20notes&app=reading-notes");
  await page.locator("main.full").waitFor();
  assert.match(await page.locator("#connect-note").textContent(), /Reading & notes/);
  assert.equal(new URL(page.url()).search, "");
  assert.match(new URL(page.url()).hash, /Reading%20%26%20notes/);
  assert.equal(await page.evaluate(() => window.picks), 0);
  await page.locator(".brand").click();
  assert.ok(await page.locator("#connect-banner").isHidden());
  await page.goBack();
  await page.locator("#connect-banner:not([hidden])").waitFor();
  await page.goto(url + "/?workspace=1");
  await page.locator("main.full").waitFor();
  assert.ok(await page.locator("#connect-banner").isVisible());
  assert.equal(new URL(page.url()).search, "");
  await page.locator("#connect-banner [data-folder-help]").click();
  await page.locator("#folder-help[open]").waitFor();
  assert.match(await page.locator("#folder-help").textContent(), /Ctrl\+L/);
  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#folder-help").isHidden());
  await page.locator(".brand").click();
  assert.equal(await page.locator("main").evaluate(el => el.classList.contains("full")), false);
});

test("connected local folders use the shared collapsible tree and reveal their selected app", async t => {
  const page = await open(t);
  await installMockFolder(page, { apps: { notes: {
    "manifest.json": JSON.stringify({ schemaVersion: 1, id: "notes", name: "Notes", entry: "index.html" }),
    "index.html": "<h1>My notes</h1>",
  } }, data: {} });
  await page.goto(url + "/?workspace=1#workspace?connect=airoppean-workspace&app=notes");
  await page.locator("#local-folder-group > summary").click();
  assert.equal(await page.locator("#local-folder-group").evaluate(el => el.open), false);
  await page.click("#connect-open");
  const group = page.locator("#local-folder-group");
  assert.equal(await group.evaluate(el => el.tagName), "DETAILS");
  assert.equal(await group.evaluate(el => el.open), true);
  assert.equal(await group.locator("summary").innerText().then(s => s.trim()), "airoppean-workspace");
  const localIcon = await group.locator("summary").evaluate(el => getComputedStyle(el, "::after").clipPath);
  assert.equal(localIcon, await page.locator("#start-folder > summary").evaluate(el => getComputedStyle(el, "::after").clipPath));
  await group.locator("summary").click();
  assert.ok(await page.locator('[data-local-app="notes"]').isHidden());
  await group.locator("summary").click();
  assert.ok(await page.locator('[data-local-app="notes"]').isVisible());
  await page.click("#close-folder");
  assert.ok(await page.locator("#local-folder-label").isVisible());
  assert.equal(await page.locator("#start-folder").evaluate(el => el.open), true);
});

test("a missing requested app stays pending until the correct folder or refreshed files are available", async t => {
  for (const action of ["#refresh-folder", "#connect-open"]) {
    const page = await open(t);
    await installMockFolder(page, { apps: { alpha: {
      "manifest.json": JSON.stringify({ schemaVersion: 1, id: "alpha", name: "Alpha", entry: "index.html" }),
      "index.html": "<h1>Unrelated app</h1>",
    } }, data: {} });
    await page.goto(url + "/?workspace=1#workspace?connect=airoppean-workspace&app=zeta");
    await page.click("#connect-open");
    await page.locator("#local-folder-hint").getByText(/zeta/).waitFor();
    assert.equal(await page.locator('#local-app-list [aria-current="page"]').count(), 0);
    assert.ok(await page.locator("#local-runner").isHidden());
    await page.evaluate(() => {
      window.__mockFs.apps.zeta = {
        "manifest.json": JSON.stringify({ schemaVersion: 1, id: "zeta", name: "Zeta", entry: "index.html" }),
        "index.html": "<h1>Requested app</h1>",
      };
    });
    await page.click(action);
    await page.frameLocator("#runner-host iframe").getByText("Requested app").waitFor();
    assert.ok(await page.locator("#connect-banner").isHidden());
  }
});
