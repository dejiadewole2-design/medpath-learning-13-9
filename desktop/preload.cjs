const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('medpathDesktop', {
  saveBackup: (payload) => ipcRenderer.invoke('medpath:save-backup', payload),
  openBackup: () => ipcRenderer.invoke('medpath:open-backup')
});
ipcRenderer.on('medpath:command-palette', () => window.dispatchEvent(new Event('medpath:open-command-palette')));
