const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workspace', {
  restore: () => ipcRenderer.invoke('workspace:restore'),
  openProject: (id) => ipcRenderer.invoke('workspace:open-project', id),
  choose: () => ipcRenderer.invoke('workspace:choose'),
});
