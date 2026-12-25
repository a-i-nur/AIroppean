const { BrowserWindow, protocol, session } = require('electron');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { taskRecords } = require('./project-storage');
const { taskDataSchema } = require('./workspace');

const scheme = 'airoppean-project';
const entryURL = scheme + '://app/index.html';
// TCP port 0 cannot host a listener. Disable the implicit loopback bypass.
const proxy = '127.0.0.1:0';
protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true } },
]);
const policy = [
  "sandbox allow-scripts",
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

async function openProjectWindow(parent, project) {
  const { name, html, dataSchema } = project;
  const hasTaskData = dataSchema === taskDataSchema;
  const projectSession = session.fromPartition('project-' + randomUUID(), { cache: false });
  await projectSession.setProxy({
    mode: 'fixed_servers',
    proxyRules: 'http://' + proxy,
    proxyBypassRules: '<-loopback>',
  });
  if (await projectSession.resolveProxy('http://127.0.0.1/') !== 'PROXY ' + proxy) {
    throw new Error('Cannot enforce the offline proxy policy');
  }
  projectSession.setPermissionCheckHandler(() => false);
  projectSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  projectSession.setDevicePermissionHandler(() => false);
  projectSession.on('will-download', block);
  projectSession.webRequest.onBeforeRequest((request, callback) => {
    callback({ cancel: request.url !== entryURL || request.method !== 'GET' ||
      request.resourceType !== 'mainFrame' });
  });
  projectSession.protocol.handle(scheme, (request) => {
    if (request.url !== entryURL || request.method !== 'GET') return new Response(null, { status: 404 });
    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': policy,
        'X-Content-Type-Options': 'nosniff',
        'X-DNS-Prefetch-Control': 'off',
      },
    });
  });

  const window = new BrowserWindow({
    parent,
    title: 'AIroppean Project — ' + name,
    width: 800,
    height: 600,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      session: projectSession,
      ...(hasTaskData ? { preload: path.join(__dirname, 'project-preload.js') } : {}),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      devTools: false,
      navigateOnDragDrop: false,
      disableDialogs: true,
    },
  });
  window.removeMenu();
  window.on('page-title-updated', block);
  window.on('closed', () => {
    projectSession.protocol.unhandle(scheme);
    projectSession.removeListener('will-download', block);
  });

  const contents = window.webContents;
  if (hasTaskData) {
    const records = taskRecords(project);
    function validSender(event) {
      return event.sender === contents && event.senderFrame === contents.mainFrame &&
        event.senderFrame?.url === entryURL;
    }
    contents.ipc.handle('project-data:read', (event, ...args) => {
      if (!validSender(event) || args.length !== 0) throw new Error('Invalid project data request');
      return records.read().catch(() => { throw new Error('Cannot read this project’s task data'); });
    });
    contents.ipc.handle('project-data:set-done', async (event, ...args) => {
      if (!validSender(event) || args.length !== 2) throw new Error('Invalid project data request');
      try {
        await records.setDone(...args);
      } catch {
        throw new Error('Cannot save this project’s task data');
      }
    });
  }
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  contents.on('will-frame-navigate', block);
  contents.on('will-redirect', block);
  contents.on('will-attach-webview', block);
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const startupTimer = setTimeout(() => {
    if (!window.isDestroyed()) window.destroy();
  }, 5000);
  try {
    // Cancel legacy file input pickers as well as permission-gated file APIs.
    await window.loadURL('about:blank');
    contents.debugger.attach();
    contents.debugger.once('detach', () => {
      if (!window.isDestroyed()) window.destroy();
    });
    await contents.debugger.sendCommand('Page.enable');
    await contents.debugger.sendCommand('Page.setInterceptFileChooserDialog', { enabled: true, mode: 'cancel' });
    // The isolated world registers the listeners before any project script runs.
    await contents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', {
      worldName: 'project-input-policy',
      source: `for (const type of ['dragenter', 'dragover', 'drop', 'paste']) {
        window.addEventListener(type, (event) => {
          if (type === 'paste' && !event.clipboardData?.files.length) return;
          event.preventDefault();
          event.stopImmediatePropagation();
        }, { capture: true });
      }`,
    });
    await window.loadURL(entryURL);
    return window;
  } catch (error) {
    if (!window.isDestroyed()) window.destroy();
    throw error;
  } finally {
    clearTimeout(startupTimer);
  }
}

function block(event) {
  event.preventDefault();
}

module.exports = { openProjectWindow };
