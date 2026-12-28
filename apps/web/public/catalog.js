import { mountIsolatedApp } from "./runner.js";

const BUILTIN_TOOLS = new Set(["learn", "week", "shop", "habits"]);
const SVG_NS = "http://www.w3.org/2000/svg";
const $ = selector => document.querySelector(selector);

function makeSidebarIcon(category) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  if (category === "learning") {
    path.setAttribute("d", "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5ZM8 7h8M8 11h6");
  } else {
    path.setAttribute("d", "M5 3h9l5 5v13H5zM14 3v6h5M9 14h6M9 17h4");
  }
  svg.append(path);
  return svg;
}

export function setupCatalog(t, onOpenCatalog) {
  const workspace = $("#workspace");
  const learningFolder = $("#files details:nth-of-type(1)");
  const templatesFolder = $("#files details:nth-of-type(2)");
  const runnerPane = $("#local-runner");
  const runnerHost = $("#runner-host");
  const runnerTitle = $("#runner-title");
  const runnerStatus = $("#runner-status");

  let activeSlug = null;
  let statusKey = "";
  let unmountRunner = null;

  function updateStatus(key) {
    statusKey = key;
    if (runnerStatus) runnerStatus.textContent = key ? t(key) : "";
  }

  function clearRunner() {
    if (unmountRunner) {
      unmountRunner();
      unmountRunner = null;
    }
    activeSlug = null;
    statusKey = "";
  }

  function deactivate() {
    if (!activeSlug) return;
    clearRunner();
    if (runnerPane) runnerPane.hidden = true;
    for (const node of document.querySelectorAll('#files [data-catalog-app][aria-current="page"]')) {
      node.removeAttribute("aria-current");
    }
  }

  async function openCatalogExample(slug) {
    try {
      const response = await fetch("/api/examples/" + encodeURIComponent(slug), {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) return;
      const detail = await response.json();
      if (typeof detail?.html !== "string" || typeof detail?.name !== "string") return;

      onOpenCatalog?.();
      clearRunner();
      activeSlug = slug;
      $("#tutorial").hidden = true;
      $("#template").hidden = true;
      const windowFoot = $("#window-foot");
      if (windowFoot) windowFoot.hidden = true;
      if (runnerPane) runnerPane.hidden = false;
      if (runnerTitle) runnerTitle.textContent = detail.name;
      updateStatus("local.isolated");
      if (workspace) workspace.dataset.app = "catalog";

      for (const node of document.querySelectorAll('#files [aria-current="page"]')) {
        node.removeAttribute("aria-current");
      }
      const btn = document.querySelector(`#files [data-catalog-app="${slug}"]`);
      if (btn) {
        btn.closest("details")?.setAttribute("open", "");
        btn.setAttribute("aria-current", "page");
      }

      unmountRunner = mountIsolatedApp(
        runnerHost,
        null,
        {
          id: detail.slug,
          name: detail.name,
          dataSchema: detail.dataSchema || undefined,
          html: detail.html,
          sampleData: detail.sampleData ?? null,
        },
        state => {
          if (state === "saved") updateStatus("local.savedBrowser");
          if (state === "error") updateStatus("local.saveError");
        },
      );
      workspace?.classList.remove("files-open");
      $("#folders")?.setAttribute("aria-expanded", "false");
      runnerTitle?.focus({ preventScroll: true });
    } catch {
      // Keep the existing view if the network request fails offline.
    }
  }

  function applyCatalog(examples) {
    if (!workspace) return;
    workspace.dataset.catalogSource = "api";
    workspace.dataset.catalogCount = String(examples.length);

    for (const folder of [learningFolder, templatesFolder]) {
      if (!folder) continue;
      for (const stale of folder.querySelectorAll("[data-catalog-app]")) {
        stale.remove();
      }
    }

    for (const example of examples) {
      if (typeof example?.slug !== "string") continue;
      const builtin = document.querySelector(`#files [data-tool="${example.slug}"]`);
      if (builtin) {
        builtin.dataset.catalogVersion = String(example.version || "");
        builtin.dataset.catalogSha256 = String(example.sha256 || "");
        if (typeof example.summary === "string" && example.summary) {
          builtin.title = example.summary;
        }
        continue;
      }

      if (BUILTIN_TOOLS.has(example.slug)) continue;
      const targetFolder = example.category === "learning" ? learningFolder : templatesFolder;
      if (!targetFolder) continue;

      const button = document.createElement("button");
      button.type = "button";
      button.dataset.catalogApp = example.slug;
      button.dataset.catalogCategory = String(example.category || "template");
      button.dataset.catalogVersion = String(example.version || "");
      if (typeof example.summary === "string" && example.summary) {
        button.title = example.summary;
      }
      const label = document.createElement("span");
      label.textContent = (example.name || example.slug) + ".html";
      button.append(makeSidebarIcon(example.category), label);
      button.onclick = () => openCatalogExample(example.slug);
      targetFolder.append(button);
    }
  }

  async function refresh() {
    try {
      const response = await fetch("/api/examples", {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error("Catalog HTTP " + response.status);
      const payload = await response.json();
      if (!payload || !Array.isArray(payload.examples)) throw new Error("Invalid catalog response");
      applyCatalog(payload.examples);
    } catch {
      if (workspace) workspace.dataset.catalogSource = "fallback";
    }
  }

  refresh();
  return {
    refresh,
    deactivate,
    render() {
      if (activeSlug && runnerStatus) {
        runnerStatus.textContent = statusKey ? t(statusKey) : "";
      }
    },
    isActive() {
      return Boolean(activeSlug);
    },
  };
}
