import { mountIsolatedApp } from "./runner.js";
import { createAppIcon } from "./icons.js";

const $ = selector => document.querySelector(selector);

export function setupCatalog(t, onOpenCatalog, onCopyText) {
  const workspace = $("#workspace");
  const learningFolder = $("#start-folder");
  const examplesFolder = $("#examples-folder");
  const runnerPane = $("#local-runner");
  const runnerHost = $("#runner-host");
  const runnerTitle = $("#runner-title");
  const runnerStatus = $("#runner-status");
  const runnerActions = $("#runner-actions");
  const copyAgentBtn = $("#runner-copy-agent");
  const downloadBtn = $("#runner-download");

  const displayName = example => t("example." + example.slug) || example.name || example.slug;

  function localizeRunner() {
    const name = displayName(activeDetail);
    runnerTitle.textContent = name;
    const frame = runnerHost.querySelector("iframe");
    if (frame) frame.title = name;
  }

  let activeDetail = null;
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
    activeDetail = null;
    statusKey = "";
    if (runnerActions) runnerActions.hidden = true;
  }

  function deactivate() {
    if (!activeDetail) return;
    clearRunner();
    if (runnerPane) runnerPane.hidden = true;
    for (const node of document.querySelectorAll('#files [data-catalog-app][aria-current="page"]')) {
      node.removeAttribute("aria-current");
    }
  }

  if (copyAgentBtn) {
    copyAgentBtn.onclick = () => {
      if (!activeDetail) return;
      const origin = location.origin === "null" ? "https://airoppean.com" : location.origin;
      const apiUrl = `${origin}/api/examples/${encodeURIComponent(activeDetail.slug)}`;
      const prompt = t("runner.agentPrompt")
        .replaceAll("{name}", displayName(activeDetail))
        .replaceAll("{slug}", activeDetail.slug)
        .replaceAll("{url}", apiUrl);
      onCopyText?.(prompt);
    };
  }

  if (downloadBtn) {
    downloadBtn.onclick = () => {
      if (!activeDetail) return;
      const blob = new Blob([activeDetail.html], { type: "text/html;charset=utf-8" });
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = `${activeDetail.slug}.html`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    };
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
      activeDetail = detail;
      $("#tutorial").hidden = true;
      $("#template").hidden = true;
      const windowFoot = $("#window-foot");
      if (windowFoot) windowFoot.hidden = true;
      if (runnerPane) runnerPane.hidden = false;
      if (runnerActions) runnerActions.hidden = false;
      runnerTitle.textContent = displayName(detail);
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
          name: displayName(detail),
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

    for (const folder of [learningFolder, examplesFolder]) {
      if (!folder) continue;
      for (const stale of folder.querySelectorAll("[data-catalog-app]")) {
        stale.remove();
      }
    }

    for (const example of examples) {
      if (typeof example?.slug !== "string") continue;
      const targetFolder = example.category === "learning" ? learningFolder : examplesFolder;
      if (!targetFolder) continue;

      const button = document.createElement("button");
      button.type = "button";
      button.dataset.catalogApp = example.slug;
      button.dataset.catalogCategory = String(example.category || "template");
      button.dataset.catalogVersion = String(example.version || "");
      button.dataset.name = example.name || example.slug;
      const label = document.createElement("span");
      label.textContent = displayName(example) + ".html";
      button.append(createAppIcon(example.icon, example.slug, example.name), label);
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
      for (const button of workspace.querySelectorAll("[data-catalog-app]")) {
        const name = displayName({ slug: button.dataset.catalogApp, name: button.dataset.name });
        button.querySelector("span").textContent = name + ".html";
      }
      if (activeDetail && runnerStatus) {
        localizeRunner();
        runnerStatus.textContent = statusKey ? t(statusKey) : "";
      }
    },
    isActive() {
      return Boolean(activeDetail);
    },
  };
}
