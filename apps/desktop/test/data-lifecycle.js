const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const projectName = 'Personal Task List';
const taskId = 'plan-next-session';
const projectFiles = ['apps/task-list/manifest.json', 'apps/task-list/index.html', 'data/task-list.json'];

async function waitFor(check) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Timed out waiting for the desktop data workflow');
}

async function setup() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'airoppean-data-'));
  const workspace = path.join(temp, 'source');
  try {
    await fs.cp(path.resolve(__dirname, '../../../examples/workspace'), workspace, { recursive: true });
    for (const name of ['profile', 'exports', 'import', 'invalid-target', 'orphan-target']) {
      await fs.mkdir(path.join(temp, name));
    }
    await fs.writeFile(path.join(temp, 'profile', 'workspace.json'), JSON.stringify({ folder: workspace }));
    const data = await loadJSON(path.join(workspace, projectFiles[2]));
    data.tasks[1].extra = 'preserve this existing field on disk';
    await fs.writeFile(path.join(workspace, projectFiles[2]), JSON.stringify(data));
    await fs.writeFile(path.join(workspace, 'data', 'neighbor.json'), JSON.stringify({
      schemaVersion: 1, tasks: [{ id: 'neighbor', title: 'Neighbor records stay private', done: false }],
    }));
    for (const phase of ['save', 'transfer']) {
      const code = await new Promise((resolve, reject) => {
        const child = spawn(require('electron'), [__filename, phase, temp], { stdio: 'inherit' });
        child.once('error', reject);
        child.once('exit', resolve);
      });
      assert.equal(code, 0, 'Electron phase ' + phase);
    }
  } finally {
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

async function loadJSON(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

async function run(phase, temp) {
  const { app, BrowserWindow, dialog } = require('electron');
  require('../project-window'); // Register the scheme before Electron is ready.
  const workspace = path.join(temp, 'source');
  const dataFile = path.join(workspace, projectFiles[2]);
  let chosenFolder;
  app.setPath('userData', path.join(temp, 'profile'));
  dialog.showOpenDialog = async (window, options) => {
    assert.equal(window.getTitle(), 'AIroppean');
    assert.deepEqual(options.properties, ['openDirectory']);
    assert.ok(chosenFolder, options.title);
    return { canceled: false, filePaths: [chosenFolder] };
  };
  require('../main');

  const shell = await waitFor(() => BrowserWindow.getAllWindows()[0]);
  const evaluate = (code) => shell.webContents.executeJavaScript(code);
  const click = (id) => evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
  const status = (message) => waitFor(() => evaluate(
    `!document.querySelector('#choose').disabled &&
      document.querySelector('#status').textContent.includes(${JSON.stringify(message)})`,
  ));

  async function openTaskList() {
    await waitFor(() => evaluate('!!document.querySelector("#projects button")'));
    await evaluate(`[...document.querySelectorAll('#projects button')]
      .find((button) => button.textContent === ${JSON.stringify(projectName)}).click()`);
    const preview = await waitFor(() => BrowserWindow.getAllWindows().find((win) => win !== shell && win.isVisible()));
    await waitFor(() => preview.webContents.executeJavaScript('document.querySelectorAll("#tasks input").length === 3'));
    return preview;
  }

  async function choose(folder) {
    chosenFolder = folder;
    await click('choose');
    await waitFor(() => evaluate(
      `document.querySelector('#folder').textContent === ${JSON.stringify(folder)} &&
        !document.querySelector('#choose').disabled`,
    ));
  }

  let preview = await openTaskList();
  let projectJS = (code) => preview.webContents.executeJavaScript(code);
  const checked = () => projectJS('document.querySelectorAll("#tasks input")[1].checked');
  const toggle = () => projectJS('document.querySelectorAll("#tasks input")[1].click()');
  const projectStatus = (message) => waitFor(() => projectJS(
    `document.querySelector('#status').textContent.includes(${JSON.stringify(message)})`,
  ));

  if (phase === 'save') {
    assert.equal(await checked(), false);
    await toggle();
    await projectStatus('Saved to this workspace');
    assert.equal(await checked(), true);
    assert.deepEqual((await loadJSON(dataFile)).tasks[1], {
      id: taskId, title: 'Plan the next work session', done: true, extra: 'preserve this existing field on disk',
    });

    const goodData = await fs.readFile(dataFile);
    const originalRename = fs.rename;
    fs.rename = async (source, destination) => {
      if (destination.endsWith('/task-list.json')) throw Object.assign(new Error('Fixture write failure'), { code: 'EIO' });
      return originalRename(source, destination);
    };
    try {
      await toggle();
      await projectStatus('Could not save your change');
      assert.equal(await checked(), true);
      assert.deepEqual(await fs.readFile(dataFile), goodData);
      assert.deepEqual((await fs.readdir(path.join(workspace, 'data'))).sort(), ['neighbor.json', 'task-list.json']);
    } finally {
      fs.rename = originalRename;
    }

    assert.equal(await projectJS('typeof require + ":" + typeof window.workspace'), 'undefined:undefined');
    assert.equal(await projectJS('self.origin'), 'null');
    assert.equal(preview.webContents.getLastWebPreferences().sandbox, true);
    assert.deepEqual(await projectJS('Object.keys(window.projectData).sort()'), ['read', 'setDone']);
    assert.equal(await projectJS(`projectData.read().then((tasks) => tasks.some((task) => 'extra' in task))`), false);
    for (const expression of [
      'projectData.read("../neighbor.json")',
      'projectData.setDone("neighbor", true)',
      'projectData.setDone("plan-next-session", "true")',
      'projectData.setDone("plan-next-session", false, "../neighbor.json")',
    ]) {
      assert.equal(await projectJS(`${expression}.then(() => false, () => true)`), true, expression);
    }
    const neighborFile = path.join(workspace, 'data', 'neighbor.json');
    for (const target of [pathToFileURL(neighborFile).href, pathToFileURL(dataFile).href, 'http://127.0.0.1:1/']) {
      assert.equal(await projectJS(`fetch(${JSON.stringify(target)}).then(() => false, () => true)`), true);
    }
    assert.deepEqual(await fs.readFile(dataFile), goodData);
    const neighbor = await fs.readFile(neighborFile);
    const originalDataFile = dataFile + '.original';
    await fs.rename(dataFile, originalDataFile);
    await fs.symlink(neighborFile, dataFile);
    try {
      assert.equal(await projectJS('projectData.read().then(() => false, () => true)'), true);
      assert.equal(await projectJS('projectData.setDone("neighbor", true).then(() => false, () => true)'), true);
      assert.deepEqual(await fs.readFile(neighborFile), neighbor);
    } finally {
      await fs.unlink(dataFile);
      await fs.rename(originalDataFile, dataFile);
    }
    await projectJS(`Promise.all([
      projectData.setDone("prepare-workspace", false),
      projectData.setDone("export-a-copy", true),
    ])`);
    assert.deepEqual((await loadJSON(dataFile)).tasks.map((task) => task.done), [false, true, true]);
    console.log('PASS automatic save, error recovery, serialized updates, and project-only record access');
    return;
  }

  assert.equal(await checked(), true);
  console.log('PASS task state survives a full Electron process restart');
  preview.close();
  await waitFor(() => preview.isDestroyed());
  const entryFile = path.join(workspace, projectFiles[1]);
  const before = await fs.readFile(dataFile);
  await fs.writeFile(entryFile, (await fs.readFile(entryFile, 'utf8'))
    .replace('<h1>Personal Task List</h1>', '<h1>Personal Task List (updated)</h1>'));
  preview = await openTaskList();
  assert.equal(await projectJS('document.querySelector("h1").textContent'), 'Personal Task List (updated)');
  assert.equal(await checked(), true);
  assert.deepEqual(await fs.readFile(dataFile), before);
  console.log('PASS compatible HTML replacement preserves the accumulated records');

  chosenFolder = path.join(temp, 'exports');
  const exportClick = () => evaluate('document.querySelector(\'[aria-label="Export Personal Task List"]\').click()');
  await exportClick();
  await status('Project exported to task-list-export');
  const bundle = path.join(chosenFolder, 'task-list-export');
  for (const filename of projectFiles) {
    assert.deepEqual(await fs.readFile(path.join(bundle, filename)), await fs.readFile(path.join(workspace, filename)));
  }
  assert.deepEqual(await fs.readdir(path.join(bundle, 'data')), ['task-list.json']);
  await exportClick();
  await status('An export folder with this name already exists');
  assert.deepEqual(await fs.readFile(path.join(bundle, projectFiles[2])), before);

  const destination = path.join(temp, 'import');
  await choose(destination);
  chosenFolder = bundle;
  await click('import');
  await status('Imported Personal Task List');
  preview = await openTaskList();
  assert.equal(await checked(), true);
  assert.equal(await projectJS('document.querySelector("h1").textContent'), 'Personal Task List (updated)');
  for (const filename of projectFiles) {
    assert.deepEqual(await fs.readFile(path.join(destination, filename)), await fs.readFile(path.join(bundle, filename)));
  }
  const exportData = await loadJSON(path.join(bundle, projectFiles[2]));
  exportData.tasks[1].done = false;
  await fs.writeFile(path.join(bundle, projectFiles[2]), JSON.stringify(exportData));
  await click('import');
  await status('A project or data file with this ID already exists');
  assert.deepEqual(await fs.readFile(path.join(destination, projectFiles[2])), before);

  const orphan = path.join(temp, 'orphan-target');
  await fs.mkdir(path.join(orphan, 'data'));
  await fs.writeFile(path.join(orphan, projectFiles[2]), 'Existing user file');
  await choose(orphan);
  chosenFolder = bundle;
  await click('import');
  await status('A project or data file with this ID already exists');
  assert.equal(await fs.readFile(path.join(orphan, projectFiles[2]), 'utf8'), 'Existing user file');
  assert.deepEqual(await fs.readdir(path.join(orphan, 'apps')), []);

  const invalid = path.join(temp, 'invalid-target');
  await choose(invalid);
  await fs.writeFile(path.join(bundle, projectFiles[2]), '{"schemaVersion":1,"tasks":[{"done":"true"}]}');
  chosenFolder = bundle;
  await click('import');
  await status('Cannot import this project');
  assert.deepEqual(await fs.readdir(invalid), []);
  await fs.writeFile(path.join(bundle, projectFiles[2]), before);
  const manifest = await loadJSON(path.join(bundle, projectFiles[0]));
  manifest.entry = '../../data/task-list.json';
  await fs.writeFile(path.join(bundle, projectFiles[0]), JSON.stringify(manifest));
  await click('import');
  await status('Cannot import this project');
  assert.deepEqual(await fs.readdir(invalid), []);
  console.log('PASS project and data transfer, conflict protection, and rejection before writes for invalid exports');
}

if (process.versions.electron) {
  const { app } = require('electron');
  const timeout = setTimeout(() => app.exit(1), 30_000);
  run(process.argv[2], process.argv[3]).then(() => {
    clearTimeout(timeout);
    app.exit(0);
  }, (error) => {
    console.error(error);
    app.exit(1);
  });
} else {
  setup().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
