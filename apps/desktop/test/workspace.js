const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, clipboard, dialog } = require('electron');
const { prepareWorkspace } = require('../workspace');

require('../project-window'); // Register the scheme before Electron is ready.
app.on('will-quit', (event) => event.preventDefault());

async function waitFor(check) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Timed out waiting for the workspace UI');
}

async function run() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'airoppean-workspace-'));
  const folder = path.join(temp, 'workspace with spaces');
  const profile = path.join(temp, 'profile');
  let chosenFolder = folder;

  try {
    await Promise.all([fs.mkdir(folder), fs.mkdir(profile)]);
    app.setPath('userData', profile);
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosenFolder] });
    require('../main');

    const shell = await waitFor(() => BrowserWindow.getAllWindows()[0]);
    const evaluate = (code) => shell.webContents.executeJavaScript(code);
    const click = (id) => evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
    const statusIncludes = (message) => waitFor(() => evaluate(
      `document.querySelector('#status').textContent.includes(${JSON.stringify(message)})`,
    ));

    await statusIncludes('Choose a workspace folder');
    assert.equal(await evaluate('document.querySelector("#workspace-controls").hidden'), true);
    await click('choose');
    await statusIncludes('No projects found');
    assert.deepEqual(await fs.readdir(folder), [], 'choosing a folder does not write into it');
    await click('prepare');
    await statusIncludes('Workspace prepared');
    assert.deepEqual((await fs.readdir(folder)).sort(), ['AGENTS.md', 'README.md', 'apps', 'data']);
    assert.match(await fs.readFile(path.join(folder, 'AGENTS.md'), 'utf8'), /Workspace instructions/);
    assert.match(await fs.readFile(path.join(folder, 'README.md'), 'utf8'), /Refresh projects/);
    console.log('PASS explicit setup creates the workspace skeleton from an empty folder');

    const protectedFiles = {
      'AGENTS.md': 'My own workspace instructions.',
      'README.md': 'My own quick start.',
      'data/existing.json': '{"value":"synthetic-data-only"}',
      'apps/existing.txt': 'synthetic-neighbor-only',
    };
    for (const [file, contents] of Object.entries(protectedFiles)) {
      await fs.writeFile(path.join(folder, file), contents);
    }
    await click('prepare');
    await statusIncludes('Workspace prepared');
    const stored = JSON.parse(await fs.readFile(path.join(profile, 'workspace.json'), 'utf8'));
    assert.equal(stored.folder, folder);

    shell.reload();
    await statusIncludes('No projects found');
    await click('prepare');
    await statusIncludes('Workspace prepared');
    for (const [file, contents] of Object.entries(protectedFiles)) {
      assert.equal(await fs.readFile(path.join(folder, file), 'utf8'), contents);
    }

    const conflicting = path.join(temp, 'linked workspace fixtures');
    const outside = path.join(temp, 'outside');
    await Promise.all([fs.mkdir(conflicting), fs.mkdir(outside)]);
    await fs.symlink(outside, path.join(conflicting, 'apps'));
    await assert.rejects(prepareWorkspace(conflicting));
    assert.deepEqual(await fs.readdir(outside), []);
    assert.deepEqual(await fs.readdir(conflicting), ['apps']);
    const conflictingInstructions = path.join(temp, 'conflicting instructions');
    await fs.mkdir(conflictingInstructions);
    await fs.symlink(path.join(folder, 'AGENTS.md'), path.join(conflictingInstructions, 'AGENTS.md'));
    await assert.rejects(prepareWorkspace(conflictingInstructions));
    assert.equal(await fs.readlink(path.join(conflictingInstructions, 'AGENTS.md')), path.join(folder, 'AGENTS.md'));
    const concurrent = path.join(temp, 'concurrent setup');
    await fs.mkdir(concurrent);
    await Promise.all([prepareWorkspace(concurrent), prepareWorkspace(concurrent)]);
    assert.deepEqual((await fs.readdir(concurrent)).sort(), ['AGENTS.md', 'README.md', 'apps', 'data']);
    assert.match(await fs.readFile(path.join(concurrent, 'README.md'), 'utf8'), /reserved for user data/);
    console.log('PASS repeat and concurrent setup preserve files and reject linked entries');

    const task = 'Build a green checklist.\nUse three synthetic tasks.';
    assert.equal(await evaluate('document.querySelector("#copy").disabled'), true);
    await evaluate(`{
      const input = document.querySelector('#task');
      input.value = ${JSON.stringify(task)};
      input.dispatchEvent(new Event('input'));
    }`);
    await click('copy');
    await statusIncludes('Copied for agent');
    const prompt = await clipboard.readText();
    assert.equal(prompt.split('\n')[0], 'Work in this AIroppean workspace: ' + JSON.stringify(folder));
    assert.match(prompt, /schemaVersion: 1.*entry: "index.html"/);
    assert.match(prompt, /Read its AGENTS\.md before making changes/);
    assert.equal(prompt.split('\nTask:\n')[1], task);
    for (const contents of Object.values(protectedFiles)) assert.ok(!prompt.includes(contents));
    assert.ok(!prompt.includes(profile));
    console.log('PASS clipboard contains the task, selected path and instructions without workspace contents');

    const project = path.join(folder, 'apps', 'green-checklist');
    await fs.mkdir(project);
    await fs.writeFile(path.join(project, 'index.html'), '<h1>Green Checklist</h1>');
    await fs.writeFile(path.join(project, 'manifest.json'), JSON.stringify({
      schemaVersion: 1, id: 'green-checklist', name: 'Green Checklist', entry: 'index.html',
    }));
    assert.equal(await evaluate('document.querySelector("#projects button")'), null);
    await click('refresh');
    await statusIncludes('1 project');
    await evaluate('document.querySelector("#projects button").click()');
    const preview = await waitFor(() => BrowserWindow.getAllWindows().find((window) => window !== shell && window.isVisible()));
    assert.equal(await preview.webContents.executeJavaScript('document.querySelector("h1").textContent'), 'Green Checklist');
    assert.equal(await preview.webContents.executeJavaScript('typeof window.workspace'), 'undefined');
    assert.equal(preview.webContents.getLastWebPreferences().sandbox, true);

    chosenFolder = conflicting;
    await click('choose');
    await statusIncludes('Cannot read this workspace');
    assert.equal(await evaluate('document.querySelector("#task").value'), '');
    assert.equal(preview.isDestroyed(), true);
    await click('prepare');
    await statusIncludes('Cannot prepare this workspace');
    console.log('PASS refresh discovers the new project and opens it in isolation; switching clears the task');
  } finally {
    for (const window of BrowserWindow.getAllWindows()) window.destroy();
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

const timeout = setTimeout(() => {
  console.error('Workspace test exceeded 30 seconds');
  app.exit(1);
}, 30_000);
run().then(() => {
  clearTimeout(timeout);
  app.exit(0);
}, (error) => {
  console.error(error);
  app.exit(1);
});
