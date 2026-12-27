import { mountIsolatedApp } from "./runner.js";

const BUILTIN_TOOLS = new Set(["learn", "week", "shop", "habits"]);
const $ = selector => document.querySelector(selector);

export function setupCatalog(t, onOpenCatalog) {
  const workspace = $("#workspace");
  const templatesFolder = $("#files details:nth-of-type(2)");
  const runnerPane = $("#local-runner");
  const runnerHost = $("#runner-host");
  const runnerTitle = $("#runner-title");
  const runnerStatus = $("#runner-status");

  let activeSlug = null;
  let unmountRunner = null;

  function clearRunner() {
    if (unmountRunner) {
      unmountRunner();
      unmountRunner = null;
    }
    activeSlug = null;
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
      if (runnerStatus) runnerStatus.textContent = t("local.isolated");
      if (workspace) workspace.dataset.app = "catalog";

      for (const node of document.querySelectorAll('#files [aria-current="page"]')) {
        node.removeAttribute("aria-current");
      }
      const btn = document.querySelector(`#files [data-catalog-app="${slug}"]`);
      if (btn) btn.setAttribute("aria-current", "page");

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
        null,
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

    if (templatesFolder) {
      for (const stale of templatesFolder.querySelectorAll("[data-catalog-app]")) {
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

      if (BUILTIN_TOOLS.has(example.slug) || !templatesFolder) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.catalogApp = example.slug;
      button.dataset.catalogVersion = String(example.version || "");
      if (typeof example.summary === "string" && example.summary) {
        button.title = example.summary;
      }
      const label = document.createElement("span");
      label.textContent = (example.name || example.slug) + ".html";
      button.append(label);
      button.onclick = () => openCatalogExample(example.slug);
      templatesFolder.append(button);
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
    isActive() {
      return Boolean(activeSlug);
    },
  };
}
