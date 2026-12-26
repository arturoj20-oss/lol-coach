// La lectura de la pantalla va en otro hilo: buscar la tienda tarda unos segundos
const { parentPort, workerData } = require('worker_threads');
const { ShopReader, AugmentReader } = require('./vision');
const { HudReader } = require('./hud');

const reader = new ShopReader(workerData.templates);
const augments = new AugmentReader(workerData.augments || []);
const hudReader = new HudReader(workerData.items || []);
reader.layout = workerData.layout || null;
augments.at = workerData.offerAt || null;
let misses = 0, turn = 0, offer = null, offerMisses = 0;

parentPort.on('message', ({ offered, ...img }) => {
  try {
    turn++;
    let chosen = [], slots = null, found = null;
    const spot = reader.layout && hudReader.find(img, reader.layout);
    let hud = spot?.hud || null;
    if (spot && spot.layout !== reader.layout) found = reader.layout = spot.layout;
    if (hud) {
      offer = null;
      slots = reader.read(img);
      misses = slots.some(Boolean) ? 0 : misses + 1;
      if (turn % 3 === 0 && offered?.length) chosen = augments.chosen(img, reader.layout, offered, hudReader.off);
    } else {
      // Con la tienda escondida pueden estar los aumentos en pantalla
      const seen = augments.read(img);
      if (seen) { offer = seen; offerMisses = 0; } else if (offer && ++offerMisses >= 3) offer = null;
      misses++;
      // Mucho rato sin tienda: puede haber cambiado la resolucion o la escala. El carrusel y los menus tambien la esconden
      if (!seen && (reader.layout ? misses % 40 === 0 : turn % 2 === 0)) {
        const old = reader.layout;
        found = reader.locate(img);
        if (found) { misses = 0; hud = hudReader.read(img, found); slots = reader.read(img); } else reader.layout = old;
      }
    }
    parentPort.postMessage({ slots, offer, offerAt: offer && augments.at, hud, chosen, layout: found, located: !!reader.layout });
  } catch (e) {
    parentPort.postMessage({ error: e.message });
  }
});
