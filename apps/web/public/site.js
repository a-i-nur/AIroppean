import { messages } from "./messages.js";
import { setupWorkspace } from "./workspace.js";
import { setupInstall } from "./install.js";
import { setupLocalWorkspace } from "./local-workspace.js";
import { setupCatalog } from "./catalog.js";

const $ = selector => document.querySelector(selector);
const root = document.documentElement;
let language = navigator.language.slice(0, 2);
let theme = "dark";
try {
  language = localStorage.getItem("airoppean.language") || language;
  if (localStorage.getItem("airoppean.theme") === "light") theme = "light";
} catch {
  // Preferences still work for this visit when browser storage is blocked.
}
if (!Object.hasOwn(messages, language)) language = "en";
const t = key => messages[language][key];
let localWorkspace;
let catalog;
const renderWorkspace = setupWorkspace(t, () => {
  localWorkspace?.deactivate();
  catalog?.deactivate();
});
localWorkspace = setupLocalWorkspace(
  t,
  () => {
    catalog?.deactivate();
    renderWorkspace();
  },
  () => catalog?.deactivate(),
);
catalog = setupCatalog(t, () => localWorkspace?.deactivate(), copyRawText);
const renderInstall = setupInstall(t);

function promptText() {
  return [
    t("prompt.start"),
    t("prompt.rules"),
    "Canonical workspace rules: https://airoppean.com/workspace-agents.md",
    'apps/<id>/manifest.json\n{"schemaVersion":1,"id":"<id>","name":"<App Name>","icon":"<calendar|cart|leaf|checklist|wallet|book|timer|suitcase|note|chart|heart|film|music|home|code|star|tooth|trophy|brain|file|app>","entry":"index.html","dataSchema":"json-v1"}',
    t("prompt.end"),
    t("prompt.reply"),
  ].join("\n\n");
}

function render() {
  root.lang = language;
  root.dataset.theme = theme;
  $('meta[name="theme-color"]').content = theme === "dark" ? "#0d0f14" : "#ffffff";
  for (const item of document.querySelectorAll("[data-i18n]")) {
    item.textContent = t(item.dataset.i18n);
  }
  for (const item of document.querySelectorAll("[data-label]")) {
    item.setAttribute("aria-label", t(item.dataset.label));
  }
  for (const button of document.querySelectorAll("[data-lang]")) {
    button.ariaPressed = String(button.dataset.lang === language);
  }
  const target = t(theme === "dark" ? "light" : "dark");
  $("#theme-label").textContent = target;
  $("#theme-btn").setAttribute("aria-label", target);
  if (!localWorkspace.isActive() && !catalog.isActive()) renderWorkspace();
  localWorkspace.render();
  catalog.render();
  renderInstall();
}

function savePreferences() {
  render();
  try {
    localStorage.setItem("airoppean.language", language);
    localStorage.setItem("airoppean.theme", theme);
  } catch {
    // Browser storage is optional.
  }
}

$("#theme-btn").onclick = () => {
  theme = theme === "dark" ? "light" : "dark";
  savePreferences();
};
for (const button of document.querySelectorAll("[data-lang]")) {
  button.onclick = () => {
    language = button.dataset.lang;
    savePreferences();
  };
}

function showPrompt(text, title) {
  const field = $("#manual textarea");
  $("#manual-title").textContent = t(title);
  field.value = text;
  $("#manual").showModal();
  field.select();
}

$("#preview").onclick = () => showPrompt(promptText(), "preview");
$("#preview-mcp").onclick = () => showPrompt(t("mcp.prompt"), "mcp.title");
$("#sync-btn").onclick = () => $("#sync-dialog").showModal();
$("#auth-btn").onclick = () => $("#sync-dialog").showModal();
let toastTimer;
async function copyRawText(text) {
  try {
    await navigator.clipboard.writeText(text);
    const toast = $("#toast");
    toast.textContent = t("copied");
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2500);
  } catch {
    showPrompt(text, "manual");
  }
}
async function copyPrompt(event) {
  const target = event.currentTarget.dataset.copy;
  let text = promptText();
  if (target === "template") text = $("#template-text").textContent;
  if (target === "gather") {
    text = [
      t("prompt.gather"),
      "Canonical workspace rules: https://airoppean.com/workspace-agents.md",
    ].join("\n\n");
  }
  if (target === "mcp") text = t("mcp.prompt");
  if (target === "mcp-url") text = "https://airoppean.com/mcp";
  await copyRawText(text);
}
for (const button of document.querySelectorAll("[data-copy]")) button.onclick = copyPrompt;

function setupBenefitsCarousel() {
  const track = $("#benefit-track");
  const prev = $("#benefits-prev");
  const next = $("#benefits-next");
  const pos = $("#benefits-pos");
  if (!track || !prev || !next) return;
  const cards = Array.from(track.querySelectorAll("article"));

  function stepSize() {
    const first = cards[0];
    if (!first) return track.clientWidth;
    const gap = parseFloat(getComputedStyle(track).columnGap || getComputedStyle(track).gap || "0") || 0;
    return first.getBoundingClientRect().width + gap;
  }

  function update() {
    const max = Math.max(0, track.scrollWidth - track.clientWidth);
    const current = track.scrollLeft;
    prev.disabled = current <= 2;
    next.disabled = current >= max - 2;
    if (pos && cards.length) {
      const step = stepSize() || 1;
      const index = Math.min(cards.length, Math.max(1, Math.round(current / step) + 1));
      pos.textContent = `${index} / ${cards.length}`;
    }
  }

  function move(direction) {
    const delta = stepSize();
    track.scrollBy({ left: direction * delta, behavior: "smooth" });
  }

  prev.onclick = () => move(-1);
  next.onclick = () => move(1);
  track.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  track.addEventListener("keydown", event => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      move(1);
    }
  });
  update();
}
setupBenefitsCarousel();

for (const button of document.querySelectorAll("[data-folder-help]")) {
  button.onclick = () => $("#folder-help").showModal();
}

function parseHash() {
  let raw = location.hash || "";
  const launch = new URL(location.href);
  if (launch.searchParams.get("workspace") === "1") {
    // Only the generic view flag reaches the server. Folder/app names stay in the fragment.
    if (!raw || raw === "#" || raw === "#workspace") raw = "#workspace?connect=airoppean-workspace";
    launch.searchParams.delete("workspace");
    launch.hash = raw;
    history.replaceState(null, "", launch.pathname + launch.search + launch.hash);
  }
  const [base, query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  return { base, params };
}

function navigate() {
  // Retain bookmarks created before the Workspace rename.
  const { base, params } = parseHash();
  const full = ["#workspace", "#showcase"].includes(base);
  $("main").classList.toggle("full", full);
  for (const link of document.querySelectorAll("nav a")) {
    link.setAttribute("aria-current", (link.hash === "#workspace") === full ? "page" : "false");
  }
  if (full) {
    const examplesFolder = $("#examples-folder");
    if (examplesFolder && !$("#workspace").classList.contains("has-local")) {
      examplesFolder.open = true;
    }
    const connect = params.get("connect");
    const app = params.get("app");
    localWorkspace.setConnectIntent(connect || app
      ? { folder: connect || "airoppean-workspace", app: app || "" }
      : null);
    $("#workspace-title").focus({ preventScroll: true });
  }
  if (!full) localWorkspace.setConnectIntent(null);
  if (full || !location.hash) window.scrollTo(0, 0);
  if (base === "#start") {
    $("#start").focus({ preventScroll: true });
    $("#start").scrollIntoView();
  }
}

window.addEventListener("hashchange", navigate);
render();
navigate();
