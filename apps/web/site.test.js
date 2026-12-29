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
  const context = await browser.newContext({ locale: "en", ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  await page.goto(url);
  return page;
}

test("manifest and icons are served, installation requires a browser offer", async t => {
  const page = await open(t);
  const response = await page.request.get(url + "/manifest.webmanifest");
  assert.match(response.headers()["content-type"], /application\/manifest\+json/);
  const manifest = await response.json();
  assert.equal(await page.title(), "airoppean");
  assert.equal(manifest.name, "airoppean");
  assert.equal(manifest.short_name, "airoppean");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
  const corner = await page.evaluate(async () => {
    const icon = new Image(32, 32);
    icon.src = document.querySelector('link[rel="icon"]').href;
    await icon.decode();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    context.drawImage(icon, 0, 0, 32, 32);
    return [context.getImageData(0, 0, 1, 1).data[3], context.getImageData(16, 16, 1, 1).data[3]];
  });
  assert.deepEqual(corner, [0, 255]);
  assert.ok(manifest.icons.some(icon => icon.purpose === "maskable"));
  for (const icon of manifest.icons) {
    const bytes = await (await page.request.get(url + icon.src)).body();
    assert.equal(bytes.readUInt32BE(16) + "x" + bytes.readUInt32BE(20), icon.sizes);
  }
  assert.equal(await page.locator("#devices #native-install").count(), 1);
  assert.equal(await page.locator("#devices details[open]").count(), 0);
  assert.equal(await page.locator("#native-install").getAttribute("aria-describedby"), "shortcut");
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = () => { window.prompted = true; };
    window.dispatchEvent(event);
  });
  await page.locator("#native-install").click();
  assert.equal(await page.evaluate(() => window.prompted), true);
  assert.ok(await page.locator("#native-install").isHidden());
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  assert.equal(await page.locator("#installed").innerText(), messages.en.installed);
  await page.click("#devices summary");
  assert.ok(await page.locator("#install-desktop").isVisible());
  await page.locator(".install-picker label:has([value=ios])").click();
  assert.match(await page.locator("#install-ios ol").innerText(), /Add to Home Screen/);
});

test("device instructions match the browser and can be changed with a keyboard", async t => {
  for (const [platform, userAgent] of [
    ["ios", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"],
    ["android", "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36"],
  ]) {
    const page = await open(t, { userAgent, viewport: { width: 360, height: 800 } });
    assert.ok(await page.locator("#install-" + platform).isVisible());
    assert.equal(await page.locator(".install-way:visible").count(), 1);
    await page.locator(".install-picker input:checked").focus();
    await page.keyboard.press("ArrowRight");
    const next = platform === "ios" ? "android" : "desktop";
    assert.ok(await page.locator("#install-" + next).isVisible());
    await page.click("[data-lang=ru]");
    assert.ok(await page.locator("#install-" + next).isVisible());
    assert.equal(await page.locator("#story-title").textContent(), "Какую проблему решает airoppean?");
    assert.equal(await page.locator("#story .band-sub").count(), 0);
  }
});

test("installation steps and illustrations fit in both themes and every language", async t => {
  const page = await open(t);
  for (const lang of Object.keys(messages)) {
    await page.click('[data-lang="' + lang + '"]');
    assert.doesNotMatch(JSON.stringify(messages[lang]), /AIroppean|\u2014/);
    for (const width of [320, 390, 820, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (const platform of ["desktop", "ios", "android"]) {
        await page.locator('.install-picker label:has([value="' + platform + '"])').click();
        const guide = page.locator("#install-" + platform);
        assert.ok(await guide.isVisible());
        const overflow = await page.locator("#devices *").evaluateAll(nodes =>
          nodes.filter(node => node.clientWidth && node.scrollWidth > node.clientWidth + 1)
            .map(node => node.className || node.tagName));
        assert.deepEqual(overflow, [], [lang, width, platform].join(" "));
      }
      await page.click("#theme-btn");
    }
  }
});

async function selectPage(page, tool) {
  if (tool === "learn") {
    if (await page.locator("#files").isHidden()) await page.click("#folders");
    await page.click('#files [data-tool="learn"]');
    assert.equal(await page.locator('#files [aria-current="page"]').getAttribute("data-tool"), "learn");
    return;
  }
  await page.locator('[data-tool="' + tool + '"]:visible').first().click();
  assert.equal(await page.locator("#workspace").getAttribute("data-app"), tool);
}

test("every locale fits desktop and mobile, and Start goes to the first step", async t => {
  const page = await open(t);
  for (const [language, dictionary] of Object.entries(messages)) {
    assert.deepEqual(Object.keys(dictionary).sort(), Object.keys(messages.en).sort());
    await page.locator('[data-lang="' + language + '"]').click();
    assert.equal(await page.locator("html").getAttribute("lang"), language);
    assert.equal(await page.locator("h1").textContent(), dictionary["hero.title"]);
    const keys = await page.locator("[data-i18n], [data-label]").evaluateAll(elements =>
      elements.map(element => element.dataset.i18n || element.dataset.label));
    for (const key of keys) assert.ok(dictionary[key], language + " " + key);
    assert.doesNotMatch(await page.locator("body").innerText(), /showcase/i);
    for (const width of [320, 360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (const app of ["learn", "week", "shop", "habits"]) {
        await selectPage(page, app);
        const overflow = await page.evaluate(() => {
          const elements = document.querySelectorAll("body, header, #workspace, .stage, .step, .story-path, .benefit-cards, #devices, .mcp-box, #files, button");
          return Array.from(elements).filter(el => el.scrollWidth > el.clientWidth + 1)
            .map(el => el.className || el.id || el.tagName);
        });
        assert.deepEqual(overflow, [], [language, width, app].join(" "));
      }
      await page.locator('.intro [href="#start"]').click();
      const button = await page.locator(".step [data-copy]").boundingBox();
      const header = await page.locator("header").boundingBox();
      assert.ok(button.y >= header.height && button.y + button.height <= 844, language + " " + width);
      await page.locator(".brand").click();
    }
  }
});

async function add(page, title) {
  await page.fill("#title", title);
  await page.click("#add-item button");
}

test("all three guest tools keep edits offline and share one confirmed reset", async t => {
  const page = await open(t);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.click('.intro [href="#workspace"]');
  await selectPage(page, "week");
  await page.locator("#days button").nth(2).click();
  await add(page, "<b>Wednesday</b>");
  assert.equal(await page.locator("#items b").count(), 0);
  await page.locator("#items input").check();
  await selectPage(page, "shop");
  await page.selectOption("#category", "bakery");
  await add(page, "Baguette");
  await page.getByLabel("Baguette", { exact: true }).check();
  await selectPage(page, "habits");
  await add(page, "Cycling");
  await page.getByRole("button", { name: "Cycling · Tu" }).click();
  await page.click("#theme-btn");
  await page.click("[data-lang=fr]");
  await page.context().setOffline(true);
  await page.reload();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  assert.equal(await page.locator("html").getAttribute("lang"), "fr");
  assert.equal(await page.getByRole("button", { name: "Cycling · Ma" }).getAttribute("aria-pressed"), "true");
  await selectPage(page, "shop");
  assert.ok(await page.getByLabel("Baguette", { exact: true }).isChecked());
  assert.equal(await page.locator("#items h4 + .row + .row label").innerText(), "Baguette");
  await selectPage(page, "week");
  assert.equal(await page.locator("#items span").textContent(), "<b>Wednesday</b>");
  assert.ok(await page.locator("#items input").isChecked());
  page.once("dialog", dialog => dialog.dismiss());
  await page.click("#reset");
  assert.ok(await page.locator("#items input").isChecked());
  page.once("dialog", dialog => dialog.accept());
  await page.click("#reset");
  await page.goto(url + "/index.html");
  await selectPage(page, "week");
  assert.equal(await page.locator("#items .row").count(), 3);
  assert.equal(await page.locator("#items span").first().textContent(), messages.fr.walk);
  await page.locator("#days button").nth(2).click();
  assert.ok(await page.locator("#empty").isVisible());
  for (const app of ["week", "shop", "habits"]) {
    await selectPage(page, app);
    assert.doesNotMatch(await page.locator("#items").innerText(), /Wednesday|Baguette|Cycling/);
  }
});

test("old guest records survive the upgrade and reset propagates between tabs", async t => {
  const page = await open(t);
  await page.evaluate(() => localStorage.setItem("airoppean.guest.tasks.v1",
    JSON.stringify([{ title: "Keep me", done: true }])));
  await page.goto(url + "/index.html#showcase");
  await selectPage(page, "week");
  assert.ok(await page.getByLabel("Keep me", { exact: true }).isChecked());
  const second = await page.context().newPage();
  second.setDefaultTimeout(8000);
  await second.goto(url);
  await add(page, "Shared");
  await second.getByText("Shared", { exact: true }).waitFor();
  second.once("dialog", dialog => dialog.accept());
  await second.click("#reset");
  await page.getByText("Shared", { exact: true }).waitFor({ state: "detached" });
  await selectPage(page, "shop");
  await second.reload();
  await selectPage(second, "week");
  assert.doesNotMatch(await second.locator("#items").innerText(), /Shared|Keep me/);
  await second.close();
});

test("copy matches the local app instructions, with a manual fallback", async t => {
  const page = await open(t);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.copied = text; } },
    });
  });
  await page.click(".step [data-copy]");
  const text = await page.evaluate(() => window.copied);
  await page.click("#preview");
  assert.equal(await page.locator("dialog textarea").inputValue(), text);
  await page.click("#manual button");
  for (const part of ["AGENTS.md", "apps/<id>/", "manifest.json", "index.html",
    "data/<id>.json", "window.projectData", "localStorage"]) assert.ok(text.includes(part));
  assert.doesNotMatch(text, /Personal Task List|electron|github/i);
  await page.evaluate(() => { navigator.clipboard.writeText = undefined; });
  await page.click(".step [data-copy]");
  assert.equal(await page.locator("dialog textarea").inputValue(), text);
});

test("blocked storage still allows temporary edits", async t => {
  const page = await open(t);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("Storage blocked", "SecurityError"); },
    });
  });
  await page.reload();
  assert.ok(await page.locator("#window-foot").isHidden());
  await selectPage(page, "week");
  assert.ok(await page.locator("#window-foot").isVisible());
  assert.equal(await page.locator("#storage").innerText(), messages.en.temporary);
  await page.locator("#items input").first().uncheck();
  assert.match(await page.locator("#count").innerText(), /0 \/ 3/);
});

test("tutorial, keyboard navigation and copyable template prompts work on desktop and phone", async t => {
  for (const width of [390, 1440]) {
    const page = await open(t, { viewport: { width, height: 844 } });
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async text => { window.copied = text; } },
      });
    });
    await page.click('.intro [href="#workspace"]');
    assert.ok(await page.isVisible("#tutorial"));
    assert.deepEqual(await page.locator("#start-folder > summary, #examples-folder > summary").allTextContents(), ["Get started", "Examples"]);
    assert.equal((await page.locator('#files [aria-current="page"]').textContent()).trim(), "start-here.html");
    assert.equal(await page.isVisible("#files"), width > 640);
    assert.equal(await page.locator(".flow-diagram .flow-node").count(), 3);
    assert.equal(await page.locator(".anatomy-tree li").count(), 4);
    await page.click("#browse");
    assert.ok(await page.isVisible("#files"));
    assert.equal(await page.locator("#examples-folder").evaluate(el => el.open), true);
    const examples = page.locator("#examples-folder > summary");
    await examples.press("Enter");
    assert.equal(await page.locator("#examples-folder").evaluate(el => el.open), false);
    await examples.press("Space");
    assert.equal(await page.locator("#examples-folder").evaluate(el => el.open), true);
    for (const app of ["week", "shop", "habits"]) {
      await selectPage(page, app);
      assert.ok(await page.isHidden("#template-text"));
      await page.click("#recipe summary");
      await page.click("[data-copy=template]");
      const text = await page.locator("#template-text").innerText();
      assert.equal(await page.evaluate(() => window.copied), text);
      assert.ok(text.includes(messages.en["recipe." + app]));
    }
    await page.click("#back-to-guide");
    assert.ok(await page.isVisible("#tutorial"));
    assert.ok(await page.locator("#window-foot").isHidden());
    await page.click('[data-copy="gather"]');
    const gatherText = await page.evaluate(() => window.copied);
    assert.ok(gatherText.includes("airoppean-workspace"));
    assert.ok(gatherText.includes("https://airoppean.com/workspace-agents.md"));
    await selectPage(page, "shop");
    assert.equal(await page.locator("#workspace").getAttribute("data-app"), "shop");
    await page.locator("#items input").first().check();
    await page.reload();
    assert.ok(await page.locator("#items input").first().isChecked());
    await selectPage(page, "learn");
    assert.ok(await page.locator("#window-foot").isHidden());
    await page.click('#tutorial [href="#start"]');
    await page.waitForFunction(() => document.activeElement.id === "start");
    assert.ok(await page.isVisible(".step [data-copy]"));
    assert.equal(await page.locator(".benefit-cards article").count(), 8);
    assert.equal(await page.locator(".install-way .demo-target").count(), 3);
    const steps = await page.locator(".step").evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().toJSON()));
    assert.equal(steps.length, 3);
    assert.ok(steps[0].bottom <= steps[1].top && steps[1].bottom <= steps[2].top);
  }
});

test("records from the previous three-tab release survive the tutorial and offline reload", async t => {
  const page = await open(t, { viewport: { width: 390, height: 844 } });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const existing = {
    app: "shop", day: 3,
    week: [{ title: "Keep Thursday", done: true, day: 3 }],
    shop: [{ title: "Keep bread", done: false, category: "bakery" }],
    habits: [{ title: "Keep Sunday", checks: [6] }],
  };
  await page.evaluate(data => localStorage.setItem("airoppean.guest.workspace.v1", JSON.stringify(data)), existing);
  await page.context().setOffline(true);
  await page.reload();
  assert.ok(await page.isVisible("#tutorial"));
  await selectPage(page, "week");
  assert.ok(await page.getByLabel("Keep Thursday", { exact: true }).isChecked());
  await selectPage(page, "shop");
  await page.getByLabel("Keep bread", { exact: true }).check();
  await page.reload();
  assert.ok(await page.getByLabel("Keep bread", { exact: true }).isChecked());
  await selectPage(page, "habits");
  assert.equal(await page.getByRole("button", { name: "Keep Sunday · Su" }).getAttribute("aria-pressed"), "true");
});

test("distinct landing bands, full-screen Workspace shell, heading wrap, and sync preview work", async t => {
  const page = await open(t, { viewport: { width: 1440, height: 900 } });
  await page.click("[data-lang=ru]");
  const h1Style = await page.locator("h1").evaluate(el => getComputedStyle(el).overflowWrap);
  assert.notEqual(h1Style, "anywhere");
  const bands = await page.evaluate(() => [".hero", ".band-story", ".band-benefits", ".band-steps", ".band-install", ".band-mcp"].map(sel => {
    const cs = getComputedStyle(document.querySelector(sel));
    return cs.backgroundColor + "|" + cs.backgroundImage;
  }));
  assert.equal(new Set(bands).size, 6);
  assert.equal(await page.locator(".story-path .story-row").count(), 4);
  assert.equal(await page.locator(".mcp-grid .mcp-card").count(), 3);
  assert.equal(await page.locator("#examples-folder").evaluate(el => el.open), false);

  // Verify 4 benefit cards fit across the track at 1440px desktop width.
  const firstFour = await page.locator("#benefit-track article").evaluateAll(nodes => {
    const trackRight = document.querySelector("#benefit-track").getBoundingClientRect().right;
    return nodes.slice(0, 4).every(n => n.getBoundingClientRect().right <= trackRight + 2);
  });
  assert.equal(firstFour, true);

  // Verify MCP copy buttons and preview dialog work.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.copied = text; } },
    });
  });
  await page.click('[data-copy="mcp-url"]');
  assert.equal(await page.evaluate(() => window.copied), "https://airoppean.com/mcp");
  await page.click('[data-copy="mcp"]');
  assert.match(await page.evaluate(() => window.copied), /https:\/\/airoppean\.com\/mcp/);
  await page.click("#preview-mcp");
  assert.match(await page.locator("#manual textarea").inputValue(), /get_workspace_rules/);
  await page.click("#manual form button");

  await page.click("#auth-btn");
  assert.ok(await page.locator("#sync-dialog").isVisible());
  assert.match(await page.locator("#sync-dialog").innerText(), /Google/);
  await page.click("#sync-dialog form button");
  assert.ok(await page.locator("#sync-dialog").isHidden());

  await page.click("#benefits-next");
  await page.waitForFunction(() =>
    document.querySelector("#benefit-track").scrollLeft > 10 &&
    !document.querySelector("#benefits-prev").disabled);
  assert.equal(await page.locator("#benefits-prev").isDisabled(), false);

  await page.click('.intro [href="#workspace"]');
  await page.locator("main.full").waitFor();
  const wsBox = await page.locator("#workspace").boundingBox();
  assert.ok(wsBox.width >= 1430, "expected full-bleed Workspace width, got " + wsBox.width);
  const wsRadius = await page.locator("#workspace").evaluate(el => getComputedStyle(el).borderRadius);
  assert.equal(wsRadius, "0px");

  await page.click("#sync-btn");
  assert.ok(await page.locator("#sync-dialog").isVisible());
  assert.match(await page.locator("#sync-dialog").innerText(), /Google/);
  await page.click("#sync-dialog form button");
  assert.ok(await page.locator("#sync-dialog").isHidden());
});
