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
localWorkspace = setupLocalWorkspace(t, () => {
  catalog?.deactivate();
  renderWorkspace();
});
catalog = setupCatalog(t, () => localWorkspace?.deactivate());
const renderInstall = setupInstall(t);

function promptText() {
  return [
    t("prompt.start"),
    t("prompt.rules"),
    "Canonical workspace rules: https://airoppean.com/workspace-agents.md",
    'apps/<id>/manifest.json\n{"schemaVersion":1,"id":"<id>","name":"<App Name>","entry":"index.html","dataSchema":"json-v1"}',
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
$("#sync-btn").onclick = () => $("#sync-dialog").showModal();
let toastTimer;
async function copyPrompt(event) {
  const target = event.currentTarget.dataset.copy;
  let text = promptText();
  if (target === "template") text = $("#template-text").textContent;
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
for (const button of document.querySelectorAll("[data-copy]")) button.onclick = copyPrompt;

function navigate() {
  // Retain bookmarks created before the Workspace rename.
  const full = ["#workspace", "#showcase"].includes(location.hash);
  $("main").classList.toggle("full", full);
  for (const link of document.querySelectorAll("nav a")) {
    link.setAttribute("aria-current", (link.hash === "#workspace") === full ? "page" : "false");
  }
  if (full) $("#workspace-title").focus({ preventScroll: true });
  if (full || !location.hash) window.scrollTo(0, 0);
  if (location.hash === "#start") {
    $("#start").focus({ preventScroll: true });
    $("#start").scrollIntoView();
  }
}

window.addEventListener("hashchange", navigate);
render();
navigate();
