import { messages } from "./messages.js";
import { setupTasks } from "./tasks.js";
import { setupInstall } from "./install.js";

const $ = selector => document.querySelector(selector);
const root = document.documentElement;
const mobile = matchMedia("(max-width: 820px), (pointer: coarse)");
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
const renderTasks = setupTasks(t);
const renderInstall = setupInstall(t);

function promptText() {
  const data = { schemaVersion: 1, tasks: [{ id: "first", title: t("sample1"), done: false }] };
  return [
    t("prompt.start"),
    t("prompt.rules"),
    'apps/task-list/manifest.json\n{"schemaVersion":1,"id":"task-list","name":"Personal Task List","entry":"index.html","dataSchema":"task-list-v1"}',
    "data/task-list.json\n" + JSON.stringify(data),
    t("prompt.end"),
  ].join("\n\n");
}

function updateDevice() {
  const picker = !mobile.matches && typeof window.showDirectoryPicker === "function";
  $("#device").textContent = t(picker ? "detected" : "guest");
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
  $("#prompt").textContent = promptText();
  updateDevice();
  renderTasks();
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

let toastTimer;
async function copyPrompt() {
  const text = promptText();
  try {
    await navigator.clipboard.writeText(text);
    const toast = $("#toast");
    toast.textContent = t("copied");
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2500);
  } catch {
    const field = $("#manual textarea");
    field.value = text;
    $("#manual").showModal();
    field.select();
  }
}
for (const button of document.querySelectorAll("[data-copy]")) button.onclick = copyPrompt;

function navigate() {
  const full = location.hash === "#showcase";
  $(".landing").classList.toggle("full", full);
  for (const link of document.querySelectorAll("nav a")) {
    link.setAttribute("aria-current", (link.hash === "#showcase") === full ? "page" : "false");
  }
  if (full) $("#task-title").focus({ preventScroll: true });
  if (full || !location.hash) window.scrollTo(0, 0);
}

mobile.addEventListener("change", updateDevice);
window.addEventListener("hashchange", navigate);
render();
navigate();
