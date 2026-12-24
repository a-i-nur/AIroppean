const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { listProjects } = require('./workspace');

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
    height: 480,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  const contents = window.webContents;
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
    return openWorkspace(folder);
  });

  ipcMain.handle('workspace:choose', async (event) => {
    if (event.senderFrame !== contents.mainFrame) return null;
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: 'Choose a workspace folder',
      properties: ['openDirectory'],
    });
    if (canceled) return null;

    const [folder] = filePaths;
    const workspace = await openWorkspace(folder);
    try {
      const temporaryPath = statePath + '.tmp';
      await fs.writeFile(temporaryPath, JSON.stringify({ folder }));
      await fs.rename(temporaryPath, statePath);
    } catch {
      workspace.warning = 'Cannot remember this folder for the next launch.';
    }
    return workspace;
  });

  window.loadFile('index.html');
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
} else {
  app.quit();
}
