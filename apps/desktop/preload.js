const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('workspace', {
  restore: () => ipcRenderer.invoke('workspace:restore'),
  openProject: (id) => ipcRenderer.invoke('workspace:open-project', id),
  importProject: () => ipcRenderer.invoke('workspace:import-project'),
  exportProject: (id) => ipcRenderer.invoke('workspace:export-project', id),
  prepare: () => ipcRenderer.invoke('workspace:prepare'),
  refresh: () => ipcRenderer.invoke('workspace:refresh'),
  copyForAgent: (task) => ipcRenderer.invoke('workspace:copy-for-agent', task),
  choose: () => ipcRenderer.invoke('workspace:choose'),
});
