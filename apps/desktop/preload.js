const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workspace', {
  restore: () => ipcRenderer.invoke('workspace:restore'),
  choose: () => ipcRenderer.invoke('workspace:choose'),
});
