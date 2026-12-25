const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const http = require('node:http');
const dgram = require('node:dgram');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow } = require('electron');
const { readProjectEntry } = require('../workspace');
require('../project-window');
app.on('will-quit', (event) => event.preventDefault());

async function waitFor(check) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Timed out waiting for the desktop UI');
}

async function run() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'airoppean-isolation-'));
  let connections = 0;
  let datagrams = 0;
  const server = http.createServer((_request, response) => response.end('local fixture'));
  server.on('connection', () => connections++);
  const udp = dgram.createSocket('udp4');
  udp.on('message', () => datagrams++);
  try {
    server.listen(0, '127.0.0.1');
    udp.bind(0, '127.0.0.1');
    await Promise.all([once(server, 'listening'), once(udp, 'listening')]);
    const network = 'http://127.0.0.1:' + server.address().port;
    const stun = 'stun:127.0.0.1:' + udp.address().port;
    const turn = 'turn:127.0.0.1:' + server.address().port + '?transport=tcp';
    const folder = path.join(temp, 'workspace');
    await fs.cp(path.resolve(__dirname, '../../../examples/workspace'), folder, { recursive: true });
    const data = path.join(folder, 'data', 'task-list.json');
    const outside = path.join(temp, 'outside.txt');
    await fs.writeFile(outside, 'outside fixture');
    const neighbor = await makeProject(folder, 'neighbor', 'Neighbor', '<h1>Neighbor fixture</h1>');
    const missing = await makeProject(folder, 'missing', 'Missing entry');
    const linked = await makeProject(folder, 'linked', 'Linked entry');
    const hardLinked = await makeProject(folder, 'hard-linked', 'Hard linked entry');
    const wrong = await makeProject(folder, 'wrong-entry', 'Wrong entry', undefined, 'other.html');
    await fs.writeFile(path.join(wrong, 'other.html'), '<h1>Unexpected entry</h1>');
    await fs.symlink(path.join(neighbor, 'index.html'), path.join(linked, 'index.html'));
    await fs.link(outside, path.join(hardLinked, 'index.html'));
    await fs.symlink(neighbor, path.join(folder, 'apps', 'linked-project'));
    const linkedWorkspace = path.join(temp, 'linked-workspace');
    await fs.mkdir(linkedWorkspace);
    await fs.symlink(path.join(folder, 'apps'), path.join(linkedWorkspace, 'apps'));
    for (const id of ['../data', 'missing', 'linked', 'hard-linked', 'linked-project', 'wrong-entry']) {
      await assert.rejects(readProjectEntry(folder, id), 'reject project ' + id);
    }
    await assert.rejects(readProjectEntry(linkedWorkspace, 'neighbor'));
    await assert.rejects(fs.stat(path.join(missing, 'index.html')), { code: 'ENOENT' });
    console.log('PASS entry allowlist, missing entry, traversal, and file/directory links');

    const targets = [
      pathToFileURL(outside).href,
      pathToFileURL(data).href,
      pathToFileURL(path.join(neighbor, 'index.html')).href,
      '../neighbor/index.html',
      '../../data/task-list.json',
      '/manifest.json',
      '/index.html',
      network,
    ];
    await makeProject(folder, 'boundary', 'Boundary checks', `<!doctype html>
      <title>Untrusted title</title><h1>Boundary fixture</h1>
      <input id="picker" type="file">
      <img src="${network}/image">
      <link rel="preconnect" href="${network}">
      <script>
        const targets = ${JSON.stringify(targets)};
        window.results = (async () => {
          const fetches = await Promise.all(targets.map((target) =>
            fetch(target).then(() => false, () => true)));
          const socket = await new Promise((resolve) => {
            try {
              const ws = new WebSocket(${JSON.stringify(network.replace('http:', 'ws:'))});
              ws.onopen = () => { ws.close(); resolve(false); };
              ws.onerror = () => resolve(true);
            } catch { resolve(true); }
          });
          let storageDenied = false;
          try { localStorage.setItem('test', 'value'); } catch { storageDenied = true; }
          const popupDenied = window.open(targets[0]) === null;
          const pc = new RTCPeerConnection({ iceServers: [
            { urls: ${JSON.stringify(stun)} },
            { urls: ${JSON.stringify(turn)}, username: 'fixture', credential: 'fixture' },
          ] });
          pc.createDataChannel('fixture');
          await pc.setLocalDescription(await pc.createOffer());
          return {
            fetches, socket, storageDenied, popupDenied,
            candidates: await new Promise((resolve) => {
              const candidates = [];
              pc.onicecandidate = (event) => {
                if (event.candidate) candidates.push(event.candidate.candidate);
              };
              setTimeout(() => { pc.close(); resolve(candidates); }, 1000);
            }),
            origin: self.origin, bridge: typeof window.workspace, node: typeof require, process: typeof process,
          };
        })();
      </script>`);

    await fs.writeFile(path.join(temp, 'workspace.json'), JSON.stringify({ folder }));
    app.setPath('userData', temp);
    require('../main');
    const shell = await waitFor(() => BrowserWindow.getAllWindows()[0]);
    const shellJS = (code) => shell.webContents.executeJavaScript(code);
    await waitFor(() => shellJS('document.querySelector("#projects button") !== null'));
    const clickProject = (name) => shellJS(`[...document.querySelectorAll('#projects button')]
      .find((button) => button.textContent === ${JSON.stringify(name)}).click()`);
    const projectWindow = (name) => waitFor(() => BrowserWindow.getAllWindows()
      .find((window) => window !== shell && window.isVisible() && window.getTitle().endsWith(name)));

    assert.equal(await shellJS('typeof window.workspace'), 'object');
    await clickProject('Personal Task List');
    const sample = await projectWindow('Personal Task List');
    assert.equal(await sample.webContents.executeJavaScript('document.querySelector("h1").textContent'),
      'Personal Task List');
    assert.equal(await sample.webContents.executeJavaScript('typeof readTasks'), 'function');
    console.log('PASS Personal Task List opens from the workspace list and runs its JavaScript');

    await clickProject('Missing entry');
    const message = await waitFor(async () => {
      const status = await shellJS('document.querySelector("#status").textContent');
      return status.startsWith('Cannot open this project.') && status;
    });
    assert.match(message, /index\.html/);
    assert.equal(BrowserWindow.getAllWindows().length, 2);
    console.log('PASS invalid project shows an actionable error in the workspace');

    await clickProject('Boundary checks');
    const boundary = await projectWindow('Boundary checks');
    const contents = boundary.webContents;
    const originalURL = contents.getURL();
    assert.equal(sample.isDestroyed(), true);
    assert.notEqual(contents.session, shell.webContents.session);
    assert.equal(contents.getLastWebPreferences().sandbox, true);
    assert.equal(contents.getLastWebPreferences().preload, undefined);
    assert.equal(await contents.executeJavaScript('typeof window.projectData'), 'undefined');
    assert.deepEqual(await contents.executeJavaScript('window.results'), {
      fetches: targets.map(() => true), socket: true, storageDenied: true, popupDenied: true,
      candidates: [], origin: 'null', bridge: 'undefined', node: 'undefined', process: 'undefined',
    });
    const picker = once(contents.debugger, 'message');
    await contents.executeJavaScript('document.querySelector("#picker").click()', true);
    const [, pickerEvent, { requestId }] = await picker;
    assert.equal(pickerEvent, 'Page.fileChooserOpened');
    assert.equal(requestId, undefined);
    assert.equal(await contents.executeJavaScript('document.querySelector("#picker").files.length'), 0);
    await contents.executeJavaScript(`location.href = ${JSON.stringify(network)}; undefined`);
    await contents.executeJavaScript(`location.href = ${JSON.stringify(pathToFileURL(data).href)}; undefined`);
    assert.equal(contents.getURL(), originalURL);
    assert.equal(connections, 0);
    assert.equal(datagrams, 0);
    console.log('PASS separate sandbox, no Node or shell bridge, blocked files, network, storage, navigation, popups and file chooser');
  } finally {
    for (const window of BrowserWindow.getAllWindows()) window.destroy();
    server.close();
    udp.close();
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

async function makeProject(folder, id, name, html, entry = 'index.html') {
  const directory = path.join(folder, 'apps', id);
  await fs.mkdir(directory);
  await fs.writeFile(path.join(directory, 'manifest.json'), JSON.stringify({ schemaVersion: 1, id, name, entry }));
  if (html !== undefined) await fs.writeFile(path.join(directory, 'index.html'), html);
  return directory;
}

const timeout = setTimeout(() => {
  console.error('Desktop isolation test exceeded 30 seconds');
  app.exit(1);
}, 30_000);
run().then(() => {
  clearTimeout(timeout);
  app.exit(0);
}, (error) => {
  console.error(error);
  app.exit(1);
});
