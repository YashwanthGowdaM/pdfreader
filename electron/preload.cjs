const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('readMyFileDesktop', {
  isDesktop: true,
  consumePendingFiles: () => ipcRenderer.invoke('readmyfile:consume-pending-files'),
  onOpenFile: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('readmyfile:open-file', handler);
    return () => {
      ipcRenderer.removeListener('readmyfile:open-file', handler);
    };
  },
  cacheLoadAll: () => ipcRenderer.invoke('readmyfile:cache-load-all'),
  cacheSave: (item) => ipcRenderer.invoke('readmyfile:cache-save', item),
  cacheDelete: (id) => ipcRenderer.invoke('readmyfile:cache-delete', id),
  cacheClear: () => ipcRenderer.invoke('readmyfile:cache-clear'),
});
