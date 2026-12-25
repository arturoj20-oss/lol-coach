const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('init'),
  action: (name, args) => ipcRenderer.invoke('action', name, args),
  on: (channel, fn) => { if (['live', 'data', 'history', 'ui'].includes(channel)) ipcRenderer.on(channel, (_, d) => fn(d)); },
});
