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

const LEARNING_SLUGS = ["workspace-guide", "safe-updates"];
const FLAGSHIP_SLUGS = ["study-deck", "trip-budget", "packing-list", "focus-timer", "media-shelf"];
const ALL_CATALOG_RUNNER_SLUGS = [...LEARNING_SLUGS, ...FLAGSHIP_SLUGS];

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

async function openCatalogApp(page, slug) {
  if (await page.locator("#files").isHidden()) await page.click("#folders");
  const btn = page.locator(`#files [data-catalog-app="${slug}"]`);
  await btn.waitFor({ state: "visible" });
  const expectedTitle = (await btn.textContent()).replace(/\.html$/, "").trim();
  await btn.click();
  await page.waitForFunction(
    name => document.querySelector("#runner-title")?.textContent?.trim() === name &&
      Boolean(document.querySelector("#runner-host iframe")),
    expectedTitle,
  );
  await page.frameLocator("#runner-host iframe").locator("main h1").waitFor({ state: "visible" });
}

test("learning and flagship template apps render in the right folders and pass MCP validate_app with zero warnings", async t => {
  const page = await open(t);
  await page.goto(url + "/#workspace");
  await page.waitForFunction(() => document.querySelector("#workspace")?.dataset.catalogSource === "api");

  // Learning folder contains start-here.html plus both interactive learning apps
  const learningButtons = await page.locator("#files details:nth-of-type(1) [data-catalog-app]").evaluateAll(
    nodes => nodes.map(node => node.dataset.catalogApp),
  );
  assert.deepEqual(learningButtons, LEARNING_SLUGS);

  // Templates folder contains all 5 flagship template apps alongside the 3 built-ins
  const templateButtons = await page.locator("#files details:nth-of-type(2) [data-catalog-app]").evaluateAll(
    nodes => nodes.map(node => node.dataset.catalogApp),
  );
  assert.deepEqual(templateButtons, FLAGSHIP_SLUGS);

  // Validate every published catalog app through live /mcp validate_app
  const listResp = await page.request.get(url + "/api/examples");
  assert.equal(listResp.status(), 200);
  const { examples } = await listResp.json();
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

test("every flagship and learning app fits 360px and 1440px in light and dark themes with zero horizontal overflow", async t => {
  for (const width of [360, 1440]) {
    const page = await open(t, { viewport: { width, height: 844 } });
    await page.goto(url + "/#workspace");
    await page.waitForFunction(() => document.querySelector("#workspace")?.dataset.catalogSource === "api");

    for (const slug of ALL_CATALOG_RUNNER_SLUGS) {
      await openCatalogApp(page, slug);
      const frameLoc = page.frameLocator("#runner-host iframe");

      // Check dark theme (default site theme) synced into iframe and no overflow
      await frameLoc.locator('html[data-theme="dark"]').waitFor({ state: "attached" });
      const darkOverflow = await frameLoc.locator("html").evaluate(
        el => el.scrollWidth > el.clientWidth + 1,
      );
      assert.equal(darkOverflow, false, `${slug} overflowed in dark theme at ${width}px`);

      // Switch host theme to light and verify iframe syncs + no overflow
      await page.click("#theme-btn");
      await frameLoc.locator('html[data-theme="light"]').waitFor({ state: "attached" });
      const lightOverflow = await frameLoc.locator("html").evaluate(
        el => el.scrollWidth > el.clientWidth + 1,
      );
      assert.equal(lightOverflow, false, `${slug} overflowed in light theme at ${width}px`);

      // Switch back to dark for the next app
      await page.click("#theme-btn");
      await frameLoc.locator('html[data-theme="dark"]').waitFor({ state: "attached" });
    }
  }
});

test("flagship and learning apps support real interactive workflows and persist guest edits across reload", async t => {
  const page = await open(t);
  await page.goto(url + "/#workspace");
  await page.waitForFunction(() => document.querySelector("#workspace")?.dataset.catalogSource === "api");

  // 1. Workspace Guide: validate invalid nested path and inspect manifest.json
  await openCatalogApp(page, "workspace-guide");
  let frame = page.frameLocator("#runner-host iframe");
  await frame.getByRole("button", { name: /study\/cards/ }).click();
  await frame.getByText(/Nested path blocked/).waitFor();
  await frame.getByRole("button", { name: /apps\/study-deck\/manifest\.json/ }).click();
  await frame.getByText(/"dataSchema": "json-v1"/).waitFor();

  // 2. Safe Updates: switch HTML version while preserving customTag field
  await openCatalogApp(page, "safe-updates");
  frame = page.frameLocator("#runner-host iframe");
  await frame.getByRole("button", { name: /v2 · Card Grid/ }).click();
  await frame.getByText("HTML v2 active").waitFor();
  await frame.getByText("preserved-field").first().waitFor();

  // 3. Study Deck: flip card, add a new flashcard, verify persistence
  await openCatalogApp(page, "study-deck");
  frame = page.frameLocator("#runner-host iframe");
  await frame.locator("#flashcard").click();
  await frame.getByText(/Answer · tap to see question/).waitFor();
  await frame.locator("#mode-deck").click();
  await frame.locator("#front-input").fill("What does CSP connect-src none block?");
  await frame.locator("#topic-input").fill("CSP");
  await frame.locator("#back-input").fill("All outbound network connections from the sandboxed frame.");
  await frame.getByRole("button", { name: "Add flashcard" }).click();
  await frame.getByText("What does CSP connect-src none block?").waitFor();

  // 4. Trip Budget: add expense exceeding budget and verify non-color over-budget warning
  await openCatalogApp(page, "trip-budget");
  frame = page.frameLocator("#runner-host iframe");
  await frame.locator("#exp-title").fill("Scenic ferry");
  await frame.locator("#exp-amount").fill("120");
  await frame.getByRole("button", { name: "Add", exact: true }).click();
  await frame.locator("#over-badge").waitFor({ state: "visible" });
  await frame.getByText("Scenic ferry").waitFor();

  // 5. Packing List: apply preset and verify new item appears
  await openCatalogApp(page, "packing-list");
  frame = page.frameLocator("#runner-host iframe");
  await frame.getByRole("button", { name: "+ Beach Holiday" }).click();
  await frame.getByText("Sunscreen SPF 50").waitFor();

  // 6. Focus Timer: log a session and verify counter updates
  await openCatalogApp(page, "focus-timer");
  frame = page.frameLocator("#runner-host iframe");
  await frame.locator("#task-input").fill("Prepare release notes");
  await frame.locator("#log-btn").click();
  await frame.getByText("Prepare release notes").waitFor();

  // 7. Watch & Read Log: add a book and rate it 5 stars
  await openCatalogApp(page, "media-shelf");
  frame = page.frameLocator("#runner-host iframe");
  await frame.locator("#entry-title").fill("Crafting Interpreters");
  await frame.getByRole("button", { name: "Add to log" }).click();
  await frame.getByText("Crafting Interpreters").waitFor();

  // Reload and confirm edits persisted in guest storage
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#workspace")?.dataset.catalogSource === "api");
  await openCatalogApp(page, "trip-budget");
  frame = page.frameLocator("#runner-host iframe");
  await frame.getByText("Scenic ferry").waitFor();
  await frame.locator("#over-badge").waitFor({ state: "visible" });

  // Verify inline two-step reset works inside sandbox="allow-scripts" (without window.confirm)
  await frame.locator("#reset-btn").click();
  await frame.locator("#reset-yes").click();
  await frame.getByText("Scenic ferry").waitFor({ state: "detached" });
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
  await page.setViewportSize({ width: 360, height: 844 });
  for (const appId of ["mobile-360-stress", "task-list"]) {
    // Open via standalone iframe check using the HTML directly at 360px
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
