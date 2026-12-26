// Puente seguro entre la interfaz y el proceso principal (contrato en docs/ui-contract.md)
const { contextBridge, ipcRenderer } = require('electron');

// Un canal nuevo va aqui, en CHANNELS de main.js y en la lista de app.js: si falta aqui, no llega a la ventana.
// 'tab': true/false mientras se mantiene Tab en el juego (solo lo usa el overlay)
const CHANNELS = ['config', 'state', 'champions', 'recs', 'draft', 'scouting', 'live', 'profile', 'postgame', 'tab', 'otp', 'training', 'draftCoach'];

// La pestaña TFT es un marco dentro de la ventana y tiene su propio contrato (el de src/tft/main/preload.js)
if (location.pathname.includes('/tft/renderer/')) contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('tft:init'),
  action: (name, args) => ipcRenderer.invoke('tft:action', name, args),
  on: (channel, fn) => { if (['live', 'data', 'history', 'ui', 'theme'].includes(channel)) ipcRenderer.on(`tft:${channel}`, (_e, d) => fn(d)); },
});
else contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('init'),
  on: (channel, fn) => {
    if (!CHANNELS.includes(channel)) console.error(`preload: canal sin declarar: ${channel}`);
    else ipcRenderer.on(channel, (_e, data) => fn(data));
  },
  setConfig: patch => ipcRenderer.send('set-config', patch),
  setSecret: (name, value) => ipcRenderer.invoke('set-secret', name, value),
  // Las acciones fallidas se lanzan como Error con el mensaje en espanol
  action: async (name, args) => {
    const res = await ipcRenderer.invoke('action', name, args);
    if (!res.ok) throw new Error(res.error);
    return res.result;
  },
  window: cmd => ipcRenderer.send('window', cmd),
});
