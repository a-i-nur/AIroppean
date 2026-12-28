import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";

const url = process.env.SITE_URL || "http://127.0.0.1:8081";
const slugs = [
  "atlas-of-small-wins",
  "dental-journal",
  "doomsday-watchlist",
  "feynman",
  "frankfurt-housing",
  "longer-and-better",
  "software-engineer-resume"
];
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
    slugs,
  );

  const detailResp = await page.request.get(url + "/api/examples/atlas-of-small-wins");
  assert.equal(detailResp.status(), 200);
  const detail = await detailResp.json();
  assert.equal(detail.slug, slugs[0]);
  assert.equal(detail.manifest.id, slugs[0]);
  assert.match(detail.html, /Atlas of Small Wins/);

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
  for (const slug of slugs) {
    const button = page.locator(`[data-catalog-app="${slug}"]`);
    assert.equal(await button.getAttribute("data-catalog-version"), "1.0.0");
    assert.equal(await button.locator("svg.app-ico").count(), 1);
  }

  // Offline reload uses the built-in guest templates cleanly without page errors
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#workspace")?.dataset.catalogSource === "fallback");
  await page.locator('[data-tool="week"]:visible').first().click();
  assert.ok(await page.locator("#template").isVisible());
});

test("additional published catalog examples render in Examples and open in the isolated runner", async t => {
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

async function openExample(page, slug) {
  const button = page.locator(`[data-catalog-app="${slug}"]`);
  await button.click();
  await page.locator(`[data-catalog-app="${slug}"][aria-current="page"]`).waitFor();
  const app = page.frameLocator("#runner-host iframe");
  await app.locator("html[data-theme]").waitFor();
  return app;
}

test("all seven examples follow host language and theme without reloading the iframe", async t => {
  const page = await open(t);
  await page.goto(url + "/#workspace");
  for (const slug of slugs) {
    const app = await openExample(page, slug);
    const titles = new Set();
    for (const lang of ["de", "fr", "ru", "en"]) {
      await page.click(`[data-lang="${lang}"]`);
      await page.click("#theme-btn");
      const theme = await page.locator("html").getAttribute("data-theme");
      await app.locator(`html[lang="${lang}"][data-theme="${theme}"]`).waitFor();
      const title = await page.locator("#runner-title").textContent();
      titles.add(title);
      assert.equal(await page.locator("#runner-host iframe").getAttribute("title"), title);
      assert.equal(await page.locator(`[data-catalog-app="${slug}"] span`).textContent(), title + ".html");
      await page.setViewportSize({ width: 360, height: 800 });
      const overflow = await app.locator("html").evaluate(el => el.scrollWidth - el.clientWidth);
      assert.ok(overflow <= 1, `${slug} ${lang} overflows by ${overflow}px`);
      await page.setViewportSize({ width: 1280, height: 800 });
    }
    assert.equal(titles.size, 4, slug);
  }
});

test("editable examples save guest records inside the sandbox and restore them on reopen", async t => {
  const page = await open(t);
  await page.goto(url + "/#workspace");
  const persisted = slug => page.waitForFunction(
    id => localStorage.getItem("airoppean.guest.catalog." + id + ".v1") !== null, slug,
  );

  const atlas = await openExample(page, "atlas-of-small-wins");
  await atlas.locator("#add").click();
  await atlas.locator("#task-title").fill("Read a chapter");
  await atlas.locator("#save-btn").click();
  await persisted("atlas-of-small-wins");
  await atlas.locator("#tasks li button").first().click();
  await atlas.locator("#restart").click();
  await atlas.locator("#reset-confirm").click();
  await atlas.locator("#restart:disabled").waitFor();

  const dental = await openExample(page, "dental-journal");
  await dental.locator("#chart button[data-tooth]").first().click();
  await dental.locator("#field-note").fill("Sample checkup");
  await dental.locator("#save-edit").click();
  await persisted("dental-journal");

  const movies = await openExample(page, "doomsday-watchlist");
  await movies.locator(".tick").first().check();
  await persisted("doomsday-watchlist");

  const lesson = await openExample(page, "feynman");
  await lesson.locator("#draft").fill("A sample explanation");
  await persisted("feynman");

  const housing = await openExample(page, "frankfurt-housing");
  await housing.locator("#nav-payments").click();
  const rent = housing.locator("#payment-fields input").first();
  await rent.fill("825");
  await rent.blur();
  await persisted("frankfurt-housing");

  const habits = await openExample(page, "longer-and-better");
  await habits.locator("#scale label").nth(7).click();
  await habits.locator("#save-rating").click();
  await persisted("longer-and-better");

  await page.reload();
  await (await openExample(page, "atlas-of-small-wins")).getByText("Read a chapter").first().waitFor();
  const chart = await openExample(page, "dental-journal");
  await chart.locator("#chart button[data-tooth]").first().click();
  assert.equal(await chart.locator("#field-note").inputValue(), "Sample checkup");
  await (await openExample(page, "doomsday-watchlist")).locator(".tick:checked").waitFor();
  const restored = await openExample(page, "feynman");
  assert.equal(await restored.locator("#draft").inputValue(), "A sample explanation");
  const calculator = await openExample(page, "frankfurt-housing");
  assert.equal(await calculator.locator("#payment-fields input").first().inputValue(), "825");
  await (await openExample(page, "longer-and-better")).locator("#score-7:checked").waitFor({ state: "attached" });
});

test("HTML downloads contain the original app without guest edits", async t => {
  const page = await open(t);
  await page.goto(url + "/#workspace");
  const slug = "atlas-of-small-wins";
  const app = await openExample(page, slug);
  await app.locator("#add").click();
  await app.locator("#task-title").fill("Private sample text");
  await app.locator("#save-btn").click();
  await app.getByText("Private sample text").first().waitFor();
  const downloading = page.waitForEvent("download");
  await page.click("#runner-download");
  const file = await downloading;
  assert.equal(file.suggestedFilename(), slug + ".html");
  const source = await (await page.request.get(url + "/api/examples/" + slug)).json();
  const stream = await file.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).toString(), source.html);
  assert.ok(!source.html.includes("Private sample text"));
});

test("unreadable guest records cannot be replaced with sample values", async t => {
  const page = await open(t);
  await page.goto(url + "/#workspace");
  const key = "airoppean.guest.catalog.frankfurt-housing.v1";
  for (const raw of ["{bad json", '{"version":2,"values":{"future":1}}']) {
    await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [key, raw]);
    const housing = await openExample(page, "frankfurt-housing");
    await housing.getByText("Could not load saved values.", { exact: false }).waitFor();
    const rent = housing.locator("#payment-fields input").first();
    await rent.fill("825");
    await rent.blur();
    await page.locator('[data-tool="learn"]').click();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), raw);
  }
});
