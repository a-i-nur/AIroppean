const choose = document.querySelector('#choose');
const folder = document.querySelector('#folder');
const status = document.querySelector('#status');
const projects = document.querySelector('#projects');

function showWorkspace(workspace) {
  folder.textContent = workspace.folder ?? '';
  folder.hidden = !workspace.folder;
  projects.replaceChildren();
  for (const name of workspace.projects) {
    const item = document.createElement('li');
    item.textContent = name;
    projects.append(item);
  }
  projects.hidden = workspace.projects.length === 0;
  const count = workspace.projects.length;
  const summary = count === 0 ? 'No projects found.' : `${count} ${count === 1 ? 'project' : 'projects'}`;
  status.textContent = [workspace.message ?? summary, workspace.warning].filter(Boolean).join(' ');
}

async function restoreWorkspace() {
  try {
    const workspace = await window.workspace.restore();
    if (workspace) {
      showWorkspace(workspace);
    } else {
      status.textContent = 'Choose a workspace folder to see its projects.';
    }
  } catch {
    status.textContent = 'Cannot restore the last workspace. Choose a folder to continue.';
  } finally {
    choose.disabled = false;
  }
}

choose.addEventListener('click', async () => {
  choose.disabled = true;
  try {
    const workspace = await window.workspace.choose();
    if (workspace) showWorkspace(workspace);
  } catch {
    status.textContent = 'Cannot open the folder chooser. Try again.';
  } finally {
    choose.disabled = false;
  }
});

restoreWorkspace();
