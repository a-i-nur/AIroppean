const choose = document.querySelector('#choose');
const folder = document.querySelector('#folder');
const status = document.querySelector('#status');
const controls = document.querySelector('#workspace-controls');
const prepare = document.querySelector('#prepare');
const task = document.querySelector('#task');
const copy = document.querySelector('#copy');
const refresh = document.querySelector('#refresh');
const importProject = document.querySelector('#import');
const projects = document.querySelector('#projects');

function showWorkspace(workspace) {
  const selectedFolder = workspace.folder ?? '';
  if (folder.textContent !== selectedFolder) {
    task.value = '';
    copy.disabled = true;
  }
  folder.textContent = selectedFolder;
  folder.hidden = !selectedFolder;
  controls.hidden = !selectedFolder;

  const count = workspace.projects.length;
  const summary = count === 0 ? 'No projects found.' : `${count} ${count === 1 ? 'project' : 'projects'}`;
  projects.replaceChildren();
  for (const { id, name } of workspace.projects) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.addEventListener('click', () => runAction(async () => {
      const result = await window.workspace.openProject(id);
      status.textContent = result?.message ?? summary;
    }, 'Cannot open this project. Refresh projects and try again.'));
    const exportButton = document.createElement('button');
    exportButton.type = 'button';
    exportButton.textContent = 'Export';
    exportButton.setAttribute('aria-label', 'Export ' + name);
    exportButton.addEventListener('click', () => runAction(async () => {
      const result = await window.workspace.exportProject(id);
      if (result?.message) status.textContent = result.message;
    }, 'Cannot export this project. Try again.'));
    item.append(button, exportButton);
    projects.append(item);
  }
  projects.hidden = count === 0;
  status.textContent = [workspace.message ?? summary, workspace.warning].filter(Boolean).join(' ');
}

async function runAction(action, failureMessage) {
  choose.disabled = true;
  controls.disabled = true;
  try {
    await action();
  } catch {
    status.textContent = failureMessage;
  } finally {
    choose.disabled = false;
    controls.disabled = false;
  }
}

choose.addEventListener('click', () => runAction(async () => {
  const workspace = await window.workspace.choose();
  if (workspace) showWorkspace(workspace);
}, 'Cannot open the folder chooser. Try again.'));

prepare.addEventListener('click', () => runAction(async () => {
  const result = await window.workspace.prepare();
  if (result?.workspace) showWorkspace(result.workspace);
  if (result?.message) status.textContent = result.message;
}, 'Cannot prepare this workspace. Try again.'));

task.addEventListener('input', () => {
  copy.disabled = !task.value.trim();
});
copy.addEventListener('click', () => runAction(async () => {
  const result = await window.workspace.copyForAgent(task.value);
  if (result?.message) status.textContent = result.message;
}, 'Cannot copy to the clipboard. Try again.'));

refresh.addEventListener('click', () => runAction(async () => {
  const workspace = await window.workspace.refresh();
  if (workspace) showWorkspace(workspace);
}, 'Cannot refresh the project list. Try again.'));

importProject.addEventListener('click', () => runAction(async () => {
  const result = await window.workspace.importProject();
  if (result?.workspace) showWorkspace(result.workspace);
  if (result?.message) status.textContent = result.message;
}, 'Cannot import this project. Try again.'));

runAction(async () => {
  const workspace = await window.workspace.restore();
  if (workspace) {
    showWorkspace(workspace);
  } else {
    status.textContent = 'Choose a workspace folder to see its projects.';
  }
}, 'Cannot restore the last workspace. Choose a folder to continue.');
