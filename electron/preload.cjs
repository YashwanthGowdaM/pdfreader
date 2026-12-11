const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('folioDesktop', {
  isDesktop: true,
  consumePendingFiles: () => ipcRenderer.invoke('folio:consume-pending-files'),
  onOpenFile: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('folio:open-file', handler);
    return () => {
      ipcRenderer.removeListener('folio:open-file', handler);
    };
  },
});
