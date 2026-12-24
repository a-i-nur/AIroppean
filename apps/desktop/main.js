const { app, BrowserWindow, clipboard, dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { agentPrompt, listProjects, prepareWorkspace, readProjectEntry } = require('./workspace');
const { openProjectWindow } = require('./project-window');
const { exportProject, importProject, pendingStorage, trackTransfer } = require('./project-storage');

async function openWorkspace(folder) {
  try {
    return { folder, projects: await listProjects(folder) };
  } catch {
    return {
      folder,
      projects: [],
      message: 'Cannot read this workspace. Check the folder and its apps directory, or choose another folder.',
    };
  }
}

function createWindow() {
  const statePath = path.join(app.getPath('userData'), 'workspace.json');
  const window = new BrowserWindow({
    title: 'AIroppean',
    width: 640,
    height: 620,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  const contents = window.webContents;
  let activeWorkspace;
  let projectWindow;

  async function activateWorkspace(folder) {
    const workspace = await openWorkspace(folder);
    activeWorkspace = workspace;
    if (projectWindow && !projectWindow.isDestroyed()) projectWindow.destroy();
    return workspace;
  }
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));

  ipcMain.handle('workspace:restore', async (event) => {
    if (event.senderFrame !== contents.mainFrame) return null;
    let folder;
    try {
      ({ folder } = JSON.parse(await fs.readFile(statePath, 'utf8')));
      if (typeof folder !== 'string' || !path.isAbsolute(folder)) {
        throw new Error('Invalid workspace path');
      }
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      return { projects: [], message: 'Cannot restore the last workspace. Choose a folder to continue.' };
    }
    return activateWorkspace(folder);
  });

  ipcMain.handle('workspace:choose', async (event) => {
    if (event.senderFrame !== contents.mainFrame) return null;
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'Choose a workspace folder',
      properties: ['openDirectory'],
    });
    if (canceled) return null;

    const [folder] = filePaths;
    const workspace = await activateWorkspace(folder);
    try {
      const temporaryPath = statePath + '.tmp';
      await fs.writeFile(temporaryPath, JSON.stringify({ folder }));
      await fs.rename(temporaryPath, statePath);
    } catch {
      workspace.warning = 'Cannot remember this folder for the next launch.';
    }
    return workspace;
  });

  async function refreshWorkspace(workspace) {
    const refreshed = await openWorkspace(workspace.folder);
    if (activeWorkspace !== workspace || window.isDestroyed()) return null;
    activeWorkspace = refreshed;
    return refreshed;
  }

  ipcMain.handle('workspace:refresh', (event) => {
    if (event.senderFrame !== contents.mainFrame || !activeWorkspace) return null;
    return refreshWorkspace(activeWorkspace);
  });

  ipcMain.handle('workspace:prepare', async (event) => {
    if (event.senderFrame !== contents.mainFrame || !activeWorkspace) return null;
    const workspace = activeWorkspace;
    try {
      await prepareWorkspace(workspace.folder);
    } catch {
      return { message: 'Cannot prepare this workspace. Check write access, the apps and data directories, and the AGENTS.md and README.md instruction files.' };
    }
    const refreshed = await refreshWorkspace(workspace);
    if (!refreshed) return null;
    return { workspace: refreshed, message: refreshed.message ?? 'Workspace prepared. See README.md for the quick start.' };
  });

  ipcMain.handle('workspace:copy-for-agent', async (event, task) => {
    if (event.senderFrame !== contents.mainFrame || !activeWorkspace) return null;
    if (typeof task !== 'string' || !task.trim()) return { message: 'Enter a task for your agent.' };
    await clipboard.writeText(agentPrompt(activeWorkspace.folder, task));
    return { message: 'Copied for agent. Paste into your coding agent, then refresh projects when it finishes.' };
  });

  ipcMain.handle('workspace:export-project', async (event, id) => {
    if (event.senderFrame !== contents.mainFrame) return null;
    const workspace = activeWorkspace;
    if (!workspace?.projects.some((project) => project.id === id)) return null;
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'Choose a destination for the project export',
      properties: ['openDirectory'],
    });
    if (canceled || workspace !== activeWorkspace || window.isDestroyed()) return null;

    try {
      const folderName = await trackTransfer(exportProject(workspace.folder, id, filePaths[0]));
      return { message: 'Project exported to ' + folderName + '.' };
    } catch (error) {
      return { message: error.code === 'EEXIST'
        ? 'An export folder with this name already exists. Choose another destination.'
        : 'Cannot export this project. Check its files, task data and the destination folder.' };
    }
  });

  ipcMain.handle('workspace:import-project', async (event) => {
    if (event.senderFrame !== contents.mainFrame || !activeWorkspace) return null;
    const workspace = activeWorkspace;
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'Choose an exported project folder',
      properties: ['openDirectory'],
    });
    if (canceled || workspace !== activeWorkspace || window.isDestroyed()) return null;

    try {
      const name = await trackTransfer(importProject(filePaths[0], workspace.folder));
      return { workspace: await refreshWorkspace(workspace), message: 'Imported ' + name + '.' };
    } catch (error) {
      return { message: error.code === 'EEXIST'
        ? 'A project or data file with this ID already exists. Import into another workspace.'
        : 'Cannot import this project. Choose a valid export folder and check workspace write access.' };
    }
  });

  ipcMain.handle('workspace:open-project', async (event, id) => {
    if (event.senderFrame !== contents.mainFrame) return null;
    const workspace = activeWorkspace;
    if (!workspace?.projects.some((project) => project.id === id)) {
      return { message: 'This project is unavailable. Refresh the project list and try again.' };
    }
    try {
      const project = await readProjectEntry(workspace.folder, id);
      if (workspace !== activeWorkspace || window.isDestroyed()) return null;
      const preview = await openProjectWindow(window, project).catch(() => null);
      if (!preview) return { message: 'Cannot start the isolated project window. Try opening the project again.' };
      if (workspace !== activeWorkspace || window.isDestroyed()) {
        if (!preview.isDestroyed()) preview.destroy();
        return null;
      }
      if (projectWindow && !projectWindow.isDestroyed()) projectWindow.destroy();
      projectWindow = preview;
      preview.show();
      return {};
    } catch {
      return { message: 'Cannot open this project. Check that its manifest and index.html are regular files in the project folder, and that index.html is at most 4 MiB.' };
    }
  });

  window.loadFile(path.join(__dirname, 'index.html'));
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', (event) => {
    const pending = pendingStorage();
    if (pending.length === 0) return;
    event.preventDefault();
    Promise.allSettled(pending).then(() => app.quit());
  });
} else {
  app.quit();
}
