// La lectura de la tienda va en otro hilo: buscarla tarda unos segundos
const { parentPort, workerData } = require('worker_threads');
const { ShopReader } = require('./vision');

const reader = new ShopReader(workerData.templates);
reader.layout = workerData.layout || null;
let misses = 0;

parentPort.on('message', img => {
  try {
    let slots = reader.read(img);
    // Mucho rato sin reconocer nada: puede haber cambiado la resolucion o la escala
    misses = slots?.some(Boolean) ? 0 : misses + 1;
    let found = null;
    if (!slots || (misses && misses % 15 === 0)) {
      found = reader.locate(img);
      if (found) { misses = 0; slots = reader.read(img); }
    }
    parentPort.postMessage({ slots, layout: found, located: !!reader.layout });
  } catch (e) {
    parentPort.postMessage({ error: e.message });
  }
});
