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

async function open(t, options = {}) {
  const context = await browser.newContext({ locale: "en", ...options });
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

test("API catalog endpoints and public MCP are proxied through NGINX with correct status codes", async t => {
  const page = await open(t);

  const healthResp = await page.request.get(url + "/api/health");
  assert.equal(healthResp.status(), 200);
  assert.deepEqual(await healthResp.json(), { status: "ok", database: "ok" });

  const listResp = await page.request.get(url + "/api/examples");
  assert.equal(listResp.status(), 200);
  const listData = await listResp.json();
  assert.deepEqual(
    listData.examples.map(item => item.slug),
    ["week", "shop", "habits"],
  );

  const detailResp = await page.request.get(url + "/api/examples/week");
  assert.equal(detailResp.status(), 200);
  const detail = await detailResp.json();
  assert.equal(detail.slug, "week");
  assert.equal(detail.manifest.id, "week");
  assert.match(detail.html, /Weekly Planner/);

  assert.equal((await page.request.get(url + "/api/examples/does-not-exist")).status(), 404);
  assert.equal((await page.request.get(url + "/api/examples/Bad_Slug")).status(), 422);

  const mcpResp = await page.request.post(url + "/mcp", {
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
    },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    },
  });
  assert.equal(mcpResp.status(), 200);
  const mcpData = await mcpResp.json();
  const toolNames = mcpData.result.tools.map(tool => tool.name).sort();
  assert.deepEqual(toolNames, [
    "get_example",
    "get_workspace_rules",
    "list_examples",
    "validate_app",
  ]);
});

test("browser showcase loads catalog metadata from /api/examples and falls back cleanly offline", async t => {
  const page = await open(t);
  await page.goto(url + "/#workspace");
  await page.waitForFunction(() => document.querySelector("#workspace")?.dataset.catalogSource === "api");
  assert.equal(await page.locator('[data-catalog-app="week"]').getAttribute("data-catalog-version"), "1.0.0");
  assert.equal(await page.locator('[data-catalog-app="shop"]').getAttribute("data-catalog-version"), "1.0.0");
  assert.equal(await page.locator('[data-catalog-app="habits"]').getAttribute("data-catalog-version"), "1.0.0");
  assert.equal(await page.locator('[data-catalog-app="week"] svg.app-ico').count(), 1);

  // Offline reload uses the built-in guest templates cleanly without page errors
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#workspace")?.dataset.catalogSource === "fallback");
  await page.locator('[data-tool="week"]:visible').first().click();
  assert.ok(await page.locator("#template").isVisible());
});

test("additional published catalog examples render in Templates and open in the isolated runner", async t => {
  const page = await open(t);
  await page.route("**/api/examples", async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.examples.push({
      slug: "quick-counter",
      name: "Quick Counter",
      summary: "Count anything in browser guest storage.",
      category: "template",
      version: "1.0.0",
      dataSchema: "json-v1",
      sha256: "0".repeat(64),
      url: "/api/examples/quick-counter",
      updatedAt: "2026-12-27T00:00:00Z",
    });
    await route.fulfill({ response, json });
  });
  await page.route("**/api/examples/quick-counter", async route => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        slug: "quick-counter",
        name: "Quick Counter",
        summary: "Count anything in browser guest storage.",
        category: "template",
        version: "1.0.0",
        dataSchema: "json-v1",
        sha256: "0".repeat(64),
        url: "/api/examples/quick-counter",
        manifest: {
          schemaVersion: 1,
          id: "quick-counter",
          name: "Quick Counter",
          entry: "index.html",
          dataSchema: "json-v1",
        },
        html: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
          <h1>Quick Counter</h1>
          <output id="val">0</output>
          <button id="inc" type="button">+1</button>
          <script>
            let count = 0;
            const out = document.querySelector("#val");
            (async () => {
              const saved = await window.projectData.read();
              if (saved && typeof saved.count === "number") count = saved.count;
              out.textContent = String(count);
            })();
            document.querySelector("#inc").onclick = async () => {
              count += 1;
              out.textContent = String(count);
              await window.projectData.save({ count });
            };
          </script></body></html>`,
        sampleData: { count: 2 },
        versions: [],
        updatedAt: "2026-12-27T00:00:00Z",
      }),
    });
  });

  await page.goto(url + "/#workspace");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.copied = text; } },
    });
  });
  await page.locator('[data-catalog-app="quick-counter"]').click();
  const iframe = page.locator("#runner-host iframe");
  assert.equal(await iframe.getAttribute("sandbox"), "allow-scripts");
  assert.ok(await page.locator("#runner-actions").isVisible());
  await page.click("#runner-copy-agent");
  assert.match(await page.evaluate(() => window.copied), /quick-counter/);
  const frame = page.frameLocator("#runner-host iframe");
  await frame.getByText("2", { exact: true }).waitFor();
  await frame.locator("#inc").click();
  await frame.getByText("3", { exact: true }).waitFor();
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem("airoppean.guest.catalog.quick-counter.v1")));
  assert.deepEqual(persisted, { count: 3 });
});
