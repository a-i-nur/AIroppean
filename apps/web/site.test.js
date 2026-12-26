import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { messages } from "./public/messages.js";

const url = process.env.SITE_URL || "http://127.0.0.1:8081";
let browser;
before(async () => {
  const executablePath = process.env.CHROME_BIN;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: "chrome" });
});
after(async () => browser?.close());

async function open(t, options = {}) {
  const page = await browser.newPage({ locale: "en", ...options });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.goto(url);
  return page;
}

test("all locales fit desktop and mobile, including the expanded prompt", async t => {
  const page = await open(t);
  await page.locator("summary").click();
  for (const [language, dictionary] of Object.entries(messages)) {
    assert.deepEqual(Object.keys(dictionary).sort(), Object.keys(messages.en).sort());
    await page.locator('[data-lang="' + language + '"]').click();
    assert.equal(await page.locator("html").getAttribute("lang"), language);
    assert.equal(await page.locator("h1").textContent(), dictionary["hero.title"]);
    const keys = await page.locator("[data-i18n], [data-label]").evaluateAll(elements =>
      elements.map(element => element.dataset.i18n || element.dataset.label));
    for (const key of keys) assert.ok(dictionary[key], language + " " + key);
    for (const width of [320, 360, 390, 421, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => {
        const elements = document.querySelectorAll("body, header, .shot, .stage, .b-card, .step, .code, .rule-pane, button");
        return Array.from(elements).filter(el => el.scrollWidth > el.clientWidth + 1)
          .map(el => el.className || el.id || el.tagName);
      });
      assert.deepEqual(overflow, [], language + " " + width);
      assert.ok(await page.locator("#new-task button").evaluate(el => el.offsetHeight <= 46));
    }
  }
});

test("guest tasks, language and theme survive an offline reopen and reset", async t => {
  const page = await open(t);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.locator("nav a").last().click();
  await page.locator("#tasks input").nth(1).check();
  await page.locator("#title").fill("<b>local</b>");
  await page.locator("#new-task button").click();
  await page.locator("#theme-btn").click();
  await page.locator("[data-lang=fr]").click();
  await page.context().setOffline(true);
  await page.reload();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  assert.equal(await page.locator("html").getAttribute("lang"), "fr");
  assert.equal(await page.locator("#count").textContent(), "2 / 4");
  assert.equal(await page.locator("#tasks span").last().textContent(), "<b>local</b>");
  assert.equal(await page.locator("#tasks b").count(), 0);
  await page.locator("[data-filter=done]").click();
  assert.equal(await page.locator("#tasks li").count(), 2);
  await page.locator("#tasks button").first().click();
  assert.equal(await page.locator("#count").textContent(), "1 / 3");
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#reset").click();
  await page.goto(url + "/index.html");
  assert.equal(await page.locator("#count").textContent(), "1 / 3");
  assert.equal(await page.locator("#tasks span").last().textContent(), messages.fr.sample3);
  assert.equal(await page.locator("h1").innerText(), messages.fr["hero.title"]);
});

test("copy sends the displayed local workspace contract and supports manual copying", async t => {
  const page = await open(t);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.copied = text; } },
    });
  });
  await page.locator("[data-copy]").first().click();
  const text = await page.evaluate(() => window.copied);
  assert.equal(text, await page.locator("#prompt").textContent());
  for (const part of ["AGENTS.md", "apps/task-list/index.html", "apps/task-list/manifest.json", "data/task-list.json"]) {
    assert.ok(text.includes(part));
  }
  assert.doesNotMatch(text, /electron/i);
  await page.evaluate(() => { navigator.clipboard.writeText = undefined; });
  await page.locator("[data-copy]").last().click();
  assert.equal(await page.locator("dialog textarea").inputValue(), text);
});

test("manifest and icons are served, installation requires a browser offer", async t => {
  const page = await open(t);
  const response = await page.request.get(url + "/manifest.webmanifest");
  assert.match(response.headers()["content-type"], /application\/manifest\+json/);
  const manifest = await response.json();
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
  for (const icon of manifest.icons) {
    const bytes = await (await page.request.get(url + icon.src)).body();
    assert.equal(bytes.readUInt32BE(16) + "x" + bytes.readUInt32BE(20), icon.sizes);
  }
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = () => { window.prompted = true; };
    window.dispatchEvent(event);
  });
  await page.locator("#native-install").click();
  assert.equal(await page.evaluate(() => window.prompted), true);
  assert.ok(await page.locator("#native-install").isHidden());
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  assert.equal(await page.locator(".install-link").innerText(), messages.en.installed);
  assert.match(await page.locator("[data-i18n=ios]").innerText(), /Add to Home Screen/);
});

test("mobile and browsers without a picker show guest guidance, even with storage blocked", async t => {
  const page = await open(t);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("Storage blocked", "SecurityError"); },
    });
    Object.defineProperty(window, "showDirectoryPicker", { configurable: true, value: undefined });
  });
  await page.reload();
  assert.equal(await page.locator("#device").innerText(), messages.en.guest);
  assert.equal(await page.locator("#storage").innerText(), messages.en.temporary);
  await page.locator("#tasks input").first().uncheck();
  assert.equal(await page.locator("#count").innerText(), "0 / 3");
  await page.evaluate(() => {
    Object.defineProperty(window, "showDirectoryPicker", { value: () => {} });
  });
  await page.locator("[data-lang=en]").click();
  assert.equal(await page.locator("#device").innerText(), messages.en.detected);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.waitForFunction(text => document.querySelector("#device").textContent === text, messages.en.guest);
});
