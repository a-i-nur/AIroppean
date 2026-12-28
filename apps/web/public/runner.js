const MAX_DATA_BYTES = 1024 * 1024;
const VALID_SCHEMAS = new Set(["task-list-v1", "json-v1"]);
const CHANNEL = "airoppean-project-data";

const SANDBOX_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "media-src 'none'",
  "frame-src 'none'",
].join("; ");

export function validateTaskData(raw) {
  if (!raw || raw.schemaVersion !== 1 || !Array.isArray(raw.tasks)) {
    throw new Error("Invalid task data");
  }
  const seen = new Set();
  for (const task of raw.tasks) {
    if (
      typeof task?.id !== "string" || !task.id.trim() || seen.has(task.id) ||
      typeof task.title !== "string" || !task.title.trim() ||
      typeof task.done !== "boolean"
    ) {
      throw new Error("Invalid task record");
    }
    seen.add(task.id);
  }
  return raw;
}

function serializeJson(value) {
  const text = JSON.stringify(value) + "\n";
  if (typeof text !== "string") throw new Error("Data is not JSON-serializable");
  const bytes = new TextEncoder().encode(text);
  if (bytes.byteLength > MAX_DATA_BYTES) throw new Error("Data exceeds 1 MiB limit");
  return text;
}

function createBridgeScript(schema, token) {
  const serializedToken = JSON.stringify(token);
  const serializedChannel = JSON.stringify(CHANNEL);
  const methods = schema === "task-list-v1"
    ? `{
      read(...args) {
        if (args.length !== 0) return Promise.reject(new Error("Read takes no arguments"));
        return call("read", []);
      },
      setDone(...args) {
        const [taskId, done] = args;
        if (args.length !== 2 || typeof taskId !== "string" || taskId.length > 1048576 || typeof done !== "boolean") {
          return Promise.reject(new Error("Expected a task ID and a Boolean"));
        }
        return call("setDone", [taskId, done]);
      }
    }`
    : `{
      read(...args) {
        if (args.length !== 0) return Promise.reject(new Error("Read takes no arguments"));
        return call("read", []);
      },
      save(...args) {
        if (args.length !== 1 || args[0] === undefined) {
          return Promise.reject(new Error("Expected one JSON-serializable value"));
        }
        return call("save", [args[0]]);
      }
    }`;

  return `<script>(() => {
    const token = ${serializedToken};
    const channel = ${serializedChannel};
    const post = window.parent.postMessage.bind(window.parent);
    const pending = new Map();
    let seq = 0;
    window.addEventListener("message", event => {
      if (event.source !== window.parent) return;
      const msg = event.data;
      if (!msg || msg.channel !== channel || msg.token !== token || !pending.has(msg.reqId)) return;
      const { resolve, reject } = pending.get(msg.reqId);
      pending.delete(msg.reqId);
      if (msg.ok) resolve(msg.result);
      else reject(new Error(msg.error || "Storage request failed"));
    });
    function call(op, args) {
      const reqId = "r" + (++seq);
      return new Promise((resolve, reject) => {
        pending.set(reqId, { resolve, reject });
        post({ channel, token, reqId, op, args }, "*");
      });
    }
    Object.defineProperty(window, "projectData", {
      value: Object.freeze(${methods}),
      writable: false,
      configurable: false,
    });
  })();</script>`;
}

export function buildSandboxedSrcdoc(html, dataSchema, token) {
  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}">`;
  const bridge = dataSchema && VALID_SCHEMAS.has(dataSchema)
    ? createBridgeScript(dataSchema, token)
    : "";
  // In srcdoc, relative fragment URLs otherwise resolve against the Workspace URL.
  const fragments = `<script>
    window.addEventListener("click", event => {
      const link = event.target.closest?.('a[href^="#"]');
      if (!link || event.defaultPrevented) return;
      event.preventDefault();
      const id = link.getAttribute("href").slice(1);
      const target = id ? document.getElementById(id) : document.documentElement;
      target?.scrollIntoView();
    });
  </script>`;
  const injection = cspMeta + fragments + bridge;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, match => match + injection);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, match => match + "<head>" + injection + "</head>");
  }
  return "<!doctype html><html><head>" + injection + "</head><body>" + html + "</body></html>";
}

function createProjectStorage(dirHandle, projectId, dataSchema) {
  const filename = projectId + ".json";
  let queue = Promise.resolve();

  function enqueue(fn) {
    const next = queue.catch(() => {}).then(fn);
    queue = next;
    return next;
  }

  async function readRawFile() {
    let dataDir;
    try {
      dataDir = await dirHandle.getDirectoryHandle("data");
    } catch (error) {
      if (error?.name === "NotFoundError") return null;
      throw error;
    }
    let fileHandle;
    try {
      fileHandle = await dataDir.getFileHandle(filename);
    } catch (error) {
      if (error?.name === "NotFoundError") return null;
      throw error;
    }
    const file = await fileHandle.getFile();
    if (file.size > MAX_DATA_BYTES) throw new Error("Data file exceeds 1 MiB");
    return JSON.parse(await file.text());
  }

  async function writeRawFile(text) {
    const dataDir = await dirHandle.getDirectoryHandle("data", { create: true });
    const fileHandle = await dataDir.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(text);
      await writable.close();
    } catch (error) {
      await writable.abort?.().catch(() => {});
      throw error;
    }
  }

  if (dataSchema === "task-list-v1") {
    return {
      async read() {
        await queue.catch(() => {});
        const data = validateTaskData(await readRawFile());
        return data.tasks.map(({ id, title, done }) => ({ id, title, done }));
      },
      setDone(taskId, done) {
        if (typeof taskId !== "string" || !taskId.trim() || taskId.length > MAX_DATA_BYTES || typeof done !== "boolean") {
          return Promise.reject(new Error("Invalid task change"));
        }
        return enqueue(async () => {
          const data = validateTaskData(await readRawFile());
          const task = data.tasks.find(item => item.id === taskId);
          if (!task) throw new Error("Unknown task");
          if (task.done === done) return;
          task.done = done;
          await writeRawFile(serializeJson(data));
        });
      },
    };
  }

  return {
    async read() {
      await queue.catch(() => {});
      return readRawFile();
    },
    save(value) {
      if (value === undefined) return Promise.reject(new Error("Missing data value"));
      let serialized;
      try {
        serialized = serializeJson(value);
      } catch (error) {
        return Promise.reject(error);
      }
      return enqueue(() => writeRawFile(serialized));
    },
  };
}

function createGuestStorage(projectId, dataSchema, sampleData) {
  const storageKey = "airoppean.guest.catalog." + projectId + ".v1";
  function readRaw() {
    let text;
    try {
      text = localStorage.getItem(storageKey);
    } catch {
      // The app can still display samples when storage is disabled.
      return sampleData ?? null;
    }
    // A malformed record must reach the app as a read error, not an empty project.
    return text === null ? sampleData ?? null : JSON.parse(text);
  }

  function writeRaw(value) {
    localStorage.setItem(storageKey, serializeJson(value));
  }

  if (dataSchema === "task-list-v1") {
    return {
      async read() {
        const data = validateTaskData(readRaw());
        return data.tasks.map(({ id, title, done }) => ({ id, title, done }));
      },
      async setDone(taskId, done) {
        if (typeof taskId !== "string" || !taskId.trim() || taskId.length > MAX_DATA_BYTES || typeof done !== "boolean") {
          throw new Error("Invalid task change");
        }
        const data = validateTaskData(structuredClone(readRaw()));
        const task = data.tasks.find(item => item.id === taskId);
        if (!task) throw new Error("Unknown task");
        task.done = done;
        writeRaw(data);
      },
    };
  }

  return {
    async read() {
      return readRaw();
    },
    async save(value) {
      if (value === undefined) throw new Error("Missing data value");
      writeRaw(value);
    },
  };
}

export function mountIsolatedApp(container, dirHandle, project, onStatus) {
  const iframe = document.createElement("iframe");
  iframe.className = "runner-frame";
  iframe.title = project.name;
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.setAttribute("referrerpolicy", "no-referrer");

  const hasBridge = project.dataSchema && VALID_SCHEMAS.has(project.dataSchema);
  const token = hasBridge ? crypto.randomUUID() : "";
  const storage = hasBridge
    ? (dirHandle
      ? createProjectStorage(dirHandle, project.id, project.dataSchema)
      : createGuestStorage(project.id, project.dataSchema, project.sampleData))
    : null;

  let active = true;
  async function onMessage(event) {
    if (!active || !hasBridge) return;
    if (event.source !== iframe.contentWindow) return;
    if (event.origin !== "null") return;
    const msg = event.data;
    if (!msg || msg.channel !== CHANNEL || msg.token !== token || typeof msg.reqId !== "string") return;
    if (!Array.isArray(msg.args)) return;

    const reply = (ok, payload) => {
      if (!active || !iframe.contentWindow) return;
      iframe.contentWindow.postMessage(
        ok ? { channel: CHANNEL, token, reqId: msg.reqId, ok: true, result: payload }
          : { channel: CHANNEL, token, reqId: msg.reqId, ok: false, error: payload },
        "*",
      );
    };

    try {
      if (msg.op === "read" && msg.args.length === 0) {
        reply(true, await storage.read());
        return;
      }
      if (project.dataSchema === "task-list-v1" && msg.op === "setDone" && msg.args.length === 2) {
        await storage.setDone(msg.args[0], msg.args[1]);
        onStatus?.("saved");
        reply(true, null);
        return;
      }
      if (project.dataSchema === "json-v1" && msg.op === "save" && msg.args.length === 1) {
        await storage.save(msg.args[0]);
        onStatus?.("saved");
        reply(true, null);
        return;
      }
      reply(false, "Invalid project data request");
    } catch {
      onStatus?.("error");
      reply(false, msg.op === "read" ? "Cannot read this project's data" : "Cannot save this project's data");
    }
  }

  const currentHostTheme = () =>
    document.documentElement.dataset.theme === "light" ? "light" : "dark";
  const currentHostLang = () =>
    (document.documentElement.lang || "en").slice(0, 2);

  function syncHostContext() {
    const theme = currentHostTheme();
    const lang = currentHostLang();
    iframe.style.colorScheme = theme;
    iframe.contentWindow?.postMessage({ channel: "airoppean-host-theme", theme, lang }, "*");
  }

  iframe.style.colorScheme = currentHostTheme();
  iframe.addEventListener("load", syncHostContext);
  const themeObserver = typeof MutationObserver === "function"
    ? new MutationObserver(syncHostContext)
    : null;
  themeObserver?.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "lang"],
  });

  if (hasBridge) window.addEventListener("message", onMessage);
  iframe.srcdoc = buildSandboxedSrcdoc(project.html, project.dataSchema, token);
  container.replaceChildren(iframe);

  return () => {
    active = false;
    themeObserver?.disconnect();
    iframe.removeEventListener("load", syncHostContext);
    if (hasBridge) window.removeEventListener("message", onMessage);
    iframe.srcdoc = "";
    iframe.remove();
  };
}
