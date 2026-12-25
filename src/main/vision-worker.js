// La lectura de la pantalla va en otro hilo: buscar la tienda tarda unos segundos
const { parentPort, workerData } = require('worker_threads');
const { ShopReader, AugmentReader } = require('./vision');

const reader = new ShopReader(workerData.templates);
const augments = new AugmentReader(workerData.augments || []);
reader.layout = workerData.layout || null;
let misses = 0, turn = 0, offer = null, offerMisses = 0;

parentPort.on('message', img => {
  try {
    // Los aumentos, una de cada tres veces: estan a la vista bastantes segundos
    if (turn++ % 3 === 0) {
      const seen = augments.read(img);
      if (seen) { offer = seen; offerMisses = 0; } else if (offer && ++offerMisses >= 3) offer = null;
    }
    let slots = reader.read(img), found = null;
    // Mucho rato sin reconocer nada: puede haber cambiado la resolucion o la escala
    misses = slots?.some(Boolean) ? 0 : misses + 1;
    if (!slots ? turn % 2 === 0 : misses && misses % 15 === 0) {
      found = reader.locate(img);
      if (found) { misses = 0; slots = reader.read(img); }
    }
    parentPort.postMessage({ slots, offer, layout: found, located: !!reader.layout });
  } catch (e) {
    parentPort.postMessage({ error: e.message });
  }
});
