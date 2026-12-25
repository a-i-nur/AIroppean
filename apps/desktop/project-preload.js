const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('projectData', {
  read: (...args) => {
    if (args.length !== 0) return Promise.reject(new Error('Read takes no arguments'));
    return ipcRenderer.invoke('project-data:read');
  },
  setDone: (...args) => {
    const [id, done] = args;
    if (args.length !== 2 || typeof id !== 'string' || id.length > 1024 * 1024 || typeof done !== 'boolean') {
      return Promise.reject(new Error('Expected a task ID and a Boolean'));
    }
    return ipcRenderer.invoke('project-data:set-done', id, done);
  },
});
