const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('music', {
  send: command => ipcRenderer.send('command', command),
  onState: callback => ipcRenderer.on('state', (_event, state) => callback(state)),
});
