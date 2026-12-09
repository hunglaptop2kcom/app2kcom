const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronApp', {
  isElectron: true,
  platform: process.platform,
  getUpdateStatus: () => ipcRenderer.invoke('app-updates:get-status'),
  checkForUpdates: () => ipcRenderer.invoke('app-updates:check'),
  installUpdate: () => ipcRenderer.invoke('app-updates:install'),
  onUpdateStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('app-updates:status', listener);
    return () => ipcRenderer.removeListener('app-updates:status', listener);
  },
});
