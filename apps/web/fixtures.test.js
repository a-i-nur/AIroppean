import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";

const url = process.env.SITE_URL || "http://127.0.0.1:8081";
const webDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(webDir, "../..");
let browser;

before(async () => {
  const executablePath = process.env.CHROME_BIN;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: "chrome" });
});

after(async () => browser?.close());

async function open(t, options = {}) {
  const context = await browser.newContext({ locale: "en", viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  return page;
}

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

test("all published catalog examples pass MCP validate_app with zero warnings", async t => {
  const page = await open(t);
  const listResp = await page.request.get(url + "/api/examples");
  assert.equal(listResp.status(), 200);
  const { examples } = await listResp.json();
  assert.deepEqual(examples.map(item => item.slug), ["week", "shop", "habits"]);

  for (const item of examples) {
    const detailResp = await page.request.get(url + "/api/examples/" + item.slug);
    assert.equal(detailResp.status(), 200);
    const detail = await detailResp.json();
    const mcpResp = await page.request.post(url + "/mcp", {
      headers: {
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
      },
      data: {
        jsonrpc: "2.0",
        id: 10,
        method: "tools/call",
        params: {
          name: "validate_app",
          arguments: {
            manifest: detail.manifest,
            html: detail.html,
            data: detail.sampleData,
          },
        },
      },
    });
    assert.equal(mcpResp.status(), 200);
    const rpc = await mcpResp.json();
    const report = rpc.result.structuredContent || JSON.parse(rpc.result.content[0].text);
    assert.equal(report.valid, true, `${item.slug} failed validate_app: ${JSON.stringify(report.errors)}`);
    assert.deepEqual(report.errors, [], `${item.slug} errors`);
    assert.deepEqual(report.warnings, [], `${item.slug} warnings`);
  }
});

test("edge-case fixtures verify 360px stress layout, json-v1 HTML upgrades, and corrupted JSON recovery", async t => {
  const corruptManifest = await fs.readFile(path.join(webDir, "fixtures/corrupt-recovery/manifest.json"), "utf8");
  const corruptHtml = await fs.readFile(path.join(webDir, "fixtures/corrupt-recovery/index.html"), "utf8");
  const upgradeManifest = await fs.readFile(path.join(webDir, "fixtures/html-upgrade/manifest.json"), "utf8");
  const upgradeV1 = await fs.readFile(path.join(webDir, "fixtures/html-upgrade/v1.html"), "utf8");
  const upgradeV2 = await fs.readFile(path.join(webDir, "fixtures/html-upgrade/v2.html"), "utf8");
  const stressManifest = await fs.readFile(path.join(webDir, "fixtures/mobile-360-stress/manifest.json"), "utf8");
  const stressHtml = await fs.readFile(path.join(webDir, "fixtures/mobile-360-stress/index.html"), "utf8");
  const taskManifest = await fs.readFile(path.join(repoRoot, "examples/workspace/apps/task-list/manifest.json"), "utf8");
  const taskHtml = await fs.readFile(path.join(repoRoot, "examples/workspace/apps/task-list/index.html"), "utf8");
  const taskData = await fs.readFile(path.join(repoRoot, "examples/workspace/data/task-list.json"), "utf8");

  const page = await open(t, { viewport: { width: 1440, height: 900 } });
  await installMockFolder(page, {
    apps: {
      "corrupt-recovery": { "manifest.json": corruptManifest, "index.html": corruptHtml },
      "upgrade-fixture": { "manifest.json": upgradeManifest, "index.html": upgradeV1 },
      "mobile-360-stress": { "manifest.json": stressManifest, "index.html": stressHtml },
      "task-list": { "manifest.json": taskManifest, "index.html": taskHtml },
    },
    data: {
      "corrupt-recovery.json": "{this-is-corrupted-json:::",
      "upgrade-fixture.json": JSON.stringify({
        entries: [{ id: "u1", text: "Existing user entry" }],
        customMeta: "keep-across-v2",
      }),
      "task-list.json": taskData,
    },
  });

  await page.goto(url + "/#workspace");
  await page.click("#open-folder");
  await page.locator("#local-app-list button").first().waitFor();

  // 1. Corrupt JSON recovery fixture recovers cleanly and saves repaired JSON
  await page.click('[data-local-app="corrupt-recovery"]');
  let frame = page.frameLocator("#runner-host iframe");
  await frame.getByText("Recovered from malformed JSON").waitFor();
  await frame.locator("#repair-btn").click();
  await frame.getByText("Repaired and saved").waitFor();
  const repaired = JSON.parse(await page.evaluate(() => window.__mockFs.data["corrupt-recovery.json"]));
  assert.deepEqual(repaired.items, ["Recovered default entry", "Saved after recovery"]);

  // 2. HTML upgrade fixture: save in v1, swap index.html to v2, verify records and customMeta survive
  await page.click('[data-local-app="upgrade-fixture"]');
  frame = page.frameLocator("#runner-host iframe");
  await frame.getByText("Existing user entry").waitFor();
  await frame.locator("#entry-input").fill("Added in v1");
  await frame.getByRole("button", { name: "Add" }).click();
  await frame.getByText("v1 saved").waitFor();

  await page.evaluate(nextHtml => {
    window.__mockFs.apps["upgrade-fixture"]["index.html"] = nextHtml;
  }, upgradeV2);
  await page.click("#refresh-folder");
  await frame.getByText("Upgrade Fixture v2").waitFor();
  await frame.getByText("Existing user entry").waitFor();
  await frame.getByText("Added in v1").waitFor();
  await frame.getByText("Preserved meta: keep-across-v2").waitFor();

  // 3. Mobile 360px stress fixture + polished Personal Task List have zero horizontal overflow at 360px
  for (const appId of ["mobile-360-stress", "task-list"]) {
    const html = appId === "mobile-360-stress" ? stressHtml : taskHtml;
    const mobilePage = await open(t, { viewport: { width: 360, height: 844 } });
    await mobilePage.setContent(html);
    const overflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    assert.equal(overflow, false, `${appId} overflowed horizontally at 360px`);
    await mobilePage.close();
  }
});
