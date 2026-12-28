import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";

const url = process.env.SITE_URL || "http://127.0.0.1:8081";
let browser;
before(async () => {
  const executablePath = process.env.CHROME_BIN;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: "chrome" });
});
after(async () => browser?.close());

// A fresh origin-private directory provides real browser file handles without
// automating an operating-system picker. Native picker UI needs manual testing.
test("starter prompt leads to an isolated app with persistent files after an offline HTML update", async t => {
  const context = await browser.newContext({ locale: "en" });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  const uploads = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (request.method() !== "GET") uploads.push(request.url());
  });
  await page.goto(url);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async text => { window.acceptancePrompt = text; },
    }});
  });
  await page.click(".step [data-copy]");
  const prompt = await page.evaluate(() => window.acceptancePrompt);
  assert.match(prompt, /apps\/<id>\/manifest.json/);
  assert.match(prompt, /window.projectData/);
  const rules = await (await page.request.get(url + "/workspace-agents.md")).text();
  assert.match(rules, /data\//);
  const manifest = { schemaVersion: 1, id: "reading-notes", name: "Reading notes", icon: "book", entry: "index.html", dataSchema: "json-v1" };
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Reading notes</title><style>
    :root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;padding:16px;font:18px system-ui}main{max-width:680px;margin:auto}input,button{width:100%;min-height:44px;margin:8px 0;font:inherit}input{min-width:0}
    </style></head><body><main><h1>Reading notes</h1><label>My note<input id="note" maxlength="1000"></label><button id="save" type="button">Save</button><p id="status" role="status">Loading</p></main><script>
    let state={text:''};const input=document.querySelector('#note');const status=document.querySelector('#status');
    (async()=>{state=await window.projectData.read()??state;input.value=state.text;status.textContent='Ready';})();
    document.querySelector('#save').onclick=async()=>{await window.projectData.save({...state,text:input.value});status.textContent='Saved';};
    window.addEventListener('message',e=>{if(e.source!==window.parent||e.data?.channel!=='airoppean-host-theme')return;document.documentElement.lang=e.data.lang;document.documentElement.dataset.theme=e.data.theme;});
    </script></body></html>`;
  const payload = { manifest, html, data: { text: "", extra: "keep-this-field" } };
  const check = await page.request.post(url + "/mcp", {
    headers: { Accept: "application/json, text/event-stream" },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "validate_app", arguments: payload } },
  });
  const result = (await check.json()).result;
  const report = result.structuredContent || JSON.parse(result.content[0].text);
  assert.equal(report.valid, true, JSON.stringify(report.errors));
  assert.deepEqual(report.warnings, []);
  await page.evaluate(async ({ manifest, html, data, rules }) => {
    const root = await navigator.storage.getDirectory();
    const workspace = await root.getDirectoryHandle("acceptance-workspace", { create: true });
    const apps = await workspace.getDirectoryHandle("apps", { create: true });
    const app = await apps.getDirectoryHandle(manifest.id, { create: true });
    const dataDir = await workspace.getDirectoryHandle("data", { create: true });
    async function write(dir, name, text) {
      const handle = await dir.getFileHandle(name, { create: true });
      const writer = await handle.createWritable();
      await writer.write(text);
      await writer.close();
    }
    await write(workspace, "AGENTS.md", rules);
    await write(app, "manifest.json", JSON.stringify(manifest));
    await write(app, "index.html", html);
    await write(dataDir, manifest.id + ".json", JSON.stringify(data));
  }, { ...payload, rules });
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory())
      .getDirectoryHandle("acceptance-workspace");
  });
  await page.goto(url + "/#workspace");
  await page.reload();
  await page.click("#open-folder");
  const app = page.frameLocator("#runner-host iframe");
  await app.getByText("Ready", { exact: true }).waitFor();
  await app.locator("#note").fill("My private reading note");
  await app.locator("#save").click();
  await app.getByText("Saved", { exact: true }).waitFor();
  const readData = () => page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const workspace = await root.getDirectoryHandle("acceptance-workspace");
    const data = await workspace.getDirectoryHandle("data");
    return (await (await data.getFileHandle("reading-notes.json")).getFile()).text();
  });
  const saved = await readData();
  assert.deepEqual(JSON.parse(saved), { text: "My private reading note", extra: "keep-this-field" });
  await page.evaluate(async () => {
    const workspace = await (await navigator.storage.getDirectory()).getDirectoryHandle("acceptance-workspace");
    const apps = await workspace.getDirectoryHandle("apps");
    const app = await apps.getDirectoryHandle("reading-notes");
    const file = await app.getFileHandle("index.html");
    const html = await (await file.getFile()).text();
    const writer = await file.createWritable();
    await writer.write(html.replace("<h1>Reading notes</h1>", "<h1>Reading notes v2</h1>"));
    await writer.close();
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await page.click("#open-folder");
  await app.getByText("Reading notes v2", { exact: true }).waitFor();
  await app.getByText("Ready", { exact: true }).waitFor();
  assert.equal(await app.locator("#note").inputValue(), "My private reading note");
  assert.equal(await readData(), saved);
  assert.deepEqual(errors, []);
  assert.deepEqual(uploads, []);
});

test("legal pages remain reachable without scripts, on mobile, and offline", async t => {
  const context = await browser.newContext({ locale: "de", viewport: { width: 360, height: 800 } });
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  for (const path of ["/impressum.html", "/datenschutz.html"]) {
    const response = await page.request.get(url + path);
    assert.equal(response.status(), 200);
    await page.locator(`footer a[href="${path}"]`).click();
    assert.equal(await page.locator("html").getAttribute("lang"), "de");
    assert.equal(await page.locator("script").count(), 0);
    assert.match(await page.locator(".legal-notice").textContent(), /unvollständig/);
    assert.equal(await page.locator('a[href="mailto:hello@airoppean.com"]').count(), 1);
    assert.match(await page.locator(".placeholder").allTextContents().then(x => x.join(" ")), /Здесь будет адрес/);
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await context.setOffline(true);
    const offline = await page.reload();
    assert.equal(offline.status(), 200);
    await context.setOffline(false);
    await page.goto(url);
  }
});
