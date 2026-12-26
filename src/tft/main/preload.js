// Puente del overlay y las marcas de TFT. El de la pestaña esta en src/main/preload.js (mismo contrato)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('tft:init'),
  action: (name, args) => ipcRenderer.invoke('tft:action', name, args),
  on: (channel, fn) => { if (['live', 'data', 'history', 'ui', 'theme'].includes(channel)) ipcRenderer.on(`tft:${channel}`, (_, d) => fn(d)); },
});
