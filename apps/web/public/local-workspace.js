import { mountIsolatedApp } from "./runner.js";
import { createAppIcon } from "./icons.js";

const PROJECT_ID = /^[a-z0-9-]+$/;
const MAX_MANIFEST_BYTES = 64 * 1024;
const MAX_ENTRY_BYTES = 4 * 1024 * 1024;
const VALID_SCHEMAS = new Set(["task-list-v1", "json-v1"]);
const $ = selector => document.querySelector(selector);

export function detectEnvironment() {
  const narrow = typeof matchMedia === "function" && matchMedia("(max-width: 640px)").matches;
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const mobile = narrow || coarse;
  const canPickFolder = !mobile && typeof window.showDirectoryPicker === "function";
  return { mobile, canPickFolder };
}

async function readManifest(projectDir, id) {
  const handle = await projectDir.getFileHandle("manifest.json");
  const file = await handle.getFile();
  if (file.size > MAX_MANIFEST_BYTES) throw new Error("Manifest exceeds 64 KiB");
  const fields = JSON.parse(await file.text());
  if (
    fields?.schemaVersion !== 1 ||
    fields.id !== id ||
    fields.entry !== "index.html" ||
    typeof fields.name !== "string" ||
    !fields.name.trim() ||
    (fields.dataSchema !== undefined && !VALID_SCHEMAS.has(fields.dataSchema))
  ) {
    throw new Error("Invalid project manifest");
  }
  return {
    id,
    name: fields.name.trim(),
    icon: typeof fields.icon === "string" ? fields.icon.trim() : "",
    dataSchema: fields.dataSchema,
  };
}

async function readLocalProjects(dirHandle) {
  let appsDir;
  try {
    appsDir = await dirHandle.getDirectoryHandle("apps");
  } catch (error) {
    if (error?.name === "NotFoundError") return [];
    throw error;
  }
  const projects = [];
  for await (const [name, handle] of appsDir.entries()) {
    if (handle.kind !== "directory" || !PROJECT_ID.test(name)) continue;
    try {
      projects.push(await readManifest(handle, name));
    } catch {
      // Skip invalid or incomplete project folders.
    }
  }
  return projects.sort((a, b) => a.name.localeCompare(b.name));
}

async function readLocalProjectEntry(dirHandle, id) {
  if (!PROJECT_ID.test(id)) throw new Error("Invalid project ID");
  const appsDir = await dirHandle.getDirectoryHandle("apps");
  const projectDir = await appsDir.getDirectoryHandle(id);
  const manifest = await readManifest(projectDir, id);
  const entryHandle = await projectDir.getFileHandle("index.html");
  const entryFile = await entryHandle.getFile();
  if (entryFile.size > MAX_ENTRY_BYTES) throw new Error("HTML entry exceeds 4 MiB");
  return { ...manifest, html: await entryFile.text() };
}

export function setupLocalWorkspace(t, onSelectGuest, onOpenLocal) {
  let dirHandle = null;
  let projects = [];
  let activeId = null;
  let unmountRunner = null;
  let folderMessageKey = "";
  let runnerStatusKey = "";
  let requestedApp = "";
  let connectIntent = null;

  const group = $("#local-folder-group");
  const list = $("#local-app-list");
  const folderName = $("#local-folder-name");
  const openBtn = $("#open-folder");
  const refreshBtn = $("#refresh-folder");
  const closeBtn = $("#close-folder");
  const folderHint = $("#local-folder-hint");
  const fallbackNote = $("#local-fallback-note");
  const mobileNote = $("#mobile-sync-note");
  const runnerPane = $("#local-runner");
  const runnerHost = $("#runner-host");
  const runnerTitle = $("#runner-title");
  const runnerStatus = $("#runner-status");
  const runnerActions = $("#runner-actions");
  const workspaceMode = $("#workspace-mode");
  const startFolder = $("#start-folder");
  const examplesFolder = $("#examples-folder");
  const connectBanner = $("#connect-banner");
  const connectTitle = $("#connect-title");
  const connectNote = $("#connect-note");
  const connectOpenBtn = $("#connect-open");
  const connectDismissBtn = $("#connect-dismiss");
  const windowFoot = $("#window-foot");

  function clearRunner() {
    if (unmountRunner) {
      unmountRunner();
      unmountRunner = null;
    }
    if (activeId && runnerPane) runnerPane.hidden = true;
    activeId = null;
    runnerStatusKey = "";
  }

  function updateRunnerStatus(key) {
    runnerStatusKey = key;
    if (runnerStatus) runnerStatus.textContent = key ? t(key) : "";
  }

  async function openProject(id) {
    if (!dirHandle) return;
    try {
      const project = await readLocalProjectEntry(dirHandle, id);
      onOpenLocal?.();
      clearRunner();
      activeId = project.id;
      $("#tutorial").hidden = true;
      $("#template").hidden = true;
      if (windowFoot) windowFoot.hidden = true;
      if (runnerActions) runnerActions.hidden = true;
      runnerPane.hidden = false;
      runnerTitle.textContent = project.name;
      updateRunnerStatus(project.dataSchema ? "local.autoSave" : "local.isolated");
      $("#workspace").dataset.app = "local";
      for (const node of document.querySelectorAll('#files [aria-current="page"]')) {
        node.removeAttribute("aria-current");
      }
      const btn = list.querySelector(`[data-local-app="${project.id}"]`);
      if (btn) btn.setAttribute("aria-current", "page");
      group.open = true;
      unmountRunner = mountIsolatedApp(runnerHost, dirHandle, project, state => {
        if (state === "saved") updateRunnerStatus("local.savedDisk");
        if (state === "error") updateRunnerStatus("local.saveError");
      });
      $("#workspace").classList.remove("files-open");
      $("#folders").setAttribute("aria-expanded", "false");
      runnerTitle.focus({ preventScroll: true });
      return true;
    } catch {
      folderMessageKey = "local.openError";
      render();
      return false;
    }
  }

  async function scanFolder() {
    if (!dirHandle) return;
    folderMessageKey = "";
    try {
      projects = await readLocalProjects(dirHandle);
      if (projects.length === 0) folderMessageKey = "local.empty";
      if (activeId) {
        if (projects.some(p => p.id === activeId)) {
          await openProject(activeId);
        } else {
          clearRunner();
          onSelectGuest?.();
        }
      }
    } catch {
      projects = [];
      folderMessageKey = "local.readError";
      render();
      return false;
    }
    render();
    return true;
  }

  function renderConnectBanner(canPickFolder) {
    if (!connectBanner) return;
    if (!connectIntent) {
      connectBanner.hidden = true;
      return;
    }
    const folder = connectIntent.folder || "airoppean-workspace";
    const app = connectIntent.app || "";
    connectBanner.hidden = false;
    if (connectTitle) connectTitle.textContent = t("connect.title");
    if (connectOpenBtn) connectOpenBtn.hidden = !canPickFolder;
    connectBanner.querySelector("[data-folder-help]").hidden = !canPickFolder;
    if (connectNote) {
      let template;
      if (!canPickFolder) template = t("connect.unsupported");
      else template = app ? t("connect.noteApp") : t("connect.note");
      connectNote.textContent = template.replace("{folder}", folder).replace("{app}", app);
    }
  }

  function render() {
    const { mobile, canPickFolder } = detectEnvironment();
    renderConnectBanner(canPickFolder);
    if (mobile) {
      if (group) group.hidden = true;
      if (fallbackNote) fallbackNote.hidden = true;
      if (mobileNote) mobileNote.hidden = false;
      clearRunner();
      return;
    }

    if (mobileNote) mobileNote.hidden = true;
    if (!canPickFolder) {
      if (group) group.hidden = true;
      if (fallbackNote) fallbackNote.hidden = false;
      clearRunner();
      return;
    }

    if (fallbackNote) fallbackNote.hidden = true;
    if (group) group.hidden = false;

    const connected = Boolean(dirHandle);
    $("#workspace")?.classList.toggle("has-local", connected);
    if (workspaceMode) {
      workspaceMode.textContent = connected
        ? `${t("local.modePrefix")} · ${dirHandle.name}`
        : t("guest");
    }
    $("#local-folder-label").hidden = connected;
    if (folderName) {
      folderName.hidden = !connected;
      folderName.textContent = connected ? dirHandle.name : "";
    }
    if (refreshBtn) refreshBtn.hidden = !connected;
    if (closeBtn) closeBtn.hidden = !connected;
    if (openBtn) openBtn.textContent = t(connected ? "local.switch" : "local.open");
    if (folderHint) {
      const key = folderMessageKey || (connected ? "" : "local.hint");
      folderHint.hidden = !key;
      folderHint.textContent = key ? t(key).replace("{app}", requestedApp) : "";
    }

    if (list) {
      list.replaceChildren();
      for (const project of projects) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.localApp = project.id;
        if (project.id === activeId) button.setAttribute("aria-current", "page");
        const label = document.createElement("span");
        label.textContent = project.name;
        button.append(createAppIcon(project.icon, project.id, project.name), label);
        button.onclick = () => openProject(project.id);
        list.append(button);
      }
    }
    if (activeId && runnerStatus) {
      runnerStatus.textContent = runnerStatusKey ? t(runnerStatusKey) : "";
    }
  }

  async function pickAndOpenFolder() {
    try {
      const handle = await window.showDirectoryPicker({ mode: "readwrite" });
      clearRunner();
      dirHandle = handle;
      requestedApp = connectIntent?.app || "";
      group.open = true;
      if (startFolder) startFolder.open = false;
      if (examplesFolder) examplesFolder.open = false;
      if (!await scanFolder()) return;
      const target = requestedApp ? projects.find(p => p.id === requestedApp) : projects[0];
      if (requestedApp && !target) {
        folderMessageKey = "local.appMissing";
        onSelectGuest?.();
        render();
      } else if (target && await openProject(target.id)) {
        connectIntent = null;
        render();
      }
    } catch (error) {
      if (error?.name === "AbortError") return;
      folderMessageKey = "local.readError";
      render();
    }
  }

  if (openBtn) openBtn.onclick = pickAndOpenFolder;
  if (connectOpenBtn) connectOpenBtn.onclick = pickAndOpenFolder;
  if (connectDismissBtn) {
    connectDismissBtn.onclick = () => {
      connectIntent = null;
      render();
    };
  }

  if (refreshBtn) refreshBtn.onclick = async () => {
    if (!await scanFolder()) return;
    const target = projects.find(project => project.id === connectIntent?.app);
    if (target && await openProject(target.id)) {
      connectIntent = null;
      render();
    }
  };
  if (closeBtn) {
    closeBtn.onclick = () => {
      clearRunner();
      dirHandle = null;
      projects = [];
      folderMessageKey = "";
      if (startFolder) startFolder.open = true;
      onSelectGuest?.();
      render();
    };
  }

  const mobileMedia = typeof matchMedia === "function" ? matchMedia("(max-width: 640px)") : null;
  mobileMedia?.addEventListener("change", () => render());

  return {
    render,
    async setConnectIntent(intent) {
      if (!intent) {
        connectIntent = null;
        render();
        return;
      }
      const folder = typeof intent.folder === "string" ? intent.folder.trim().slice(0, 80) : "";
      const app = typeof intent.app === "string" && PROJECT_ID.test(intent.app) ? intent.app : "";
      if (dirHandle && app && dirHandle.name === folder) {
        await scanFolder();
        if (projects.some(p => p.id === app)) {
          connectIntent = null;
          await openProject(app);
          render();
          return;
        }
      }
      connectIntent = { folder: folder || "airoppean-workspace", app };
      render();
    },
    deactivate() {
      if (!activeId) return;
      clearRunner();
      for (const node of list?.querySelectorAll('[aria-current="page"]') ?? []) {
        node.removeAttribute("aria-current");
      }
    },
    isActive() {
      return Boolean(activeId);
    },
  };
}
