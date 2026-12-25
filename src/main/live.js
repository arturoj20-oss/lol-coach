// Coach en directo: captura la pantalla mientras juegas, lee la tienda y sugiere composiciones.
// Solo mira tu tienda: ni lee la memoria del juego, ni pulsa nada, ni mira a los rivales. Los componentes de objeto se marcan a mano
const { EventEmitter } = require('events');
const { Worker } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const { Tracker } = require('./tracker');
const { suggest, craftable } = require('./advisor');
const { log } = require('./log');

const EVERY = 700;         // ms entre lecturas
const WIDTH = 1280;        // ancho de la captura que se analiza
const MAX_SHOTS = 5;       // capturas guardadas en el equipo si no se encuentra la tienda
const SHOT_EVERY = 45000;

class LiveCoach extends EventEmitter {
  // capture(ancho) -> Promise<NativeImage|null>; focused(): TFT en primer plano; decode(file) -> { w, h, data }
  constructor({ data, tiers, dir, capture, focused, decode, eogFile }) {
    super();
    Object.assign(this, { data, tiers, dir, capture, focused, decode, eogFile });
    this.tracker = new Tracker();
    this.layoutFile = path.join(dir, 'layout.json');
    this.playing = false;
    this.located = false;
    this.shots = 0;
    this.shotAt = 0;
  }

  async start() {
    const load = files => files.map(f => ({ id: f.id, img: this.decode(f.file) })).filter(t => t.img.w > 0);
    const [templates, augments] = (await Promise.all([this.data.splashes(), this.data.augmentIcons()])).map(load);
    if (templates.length < 20) throw new Error('No se han podido descargar las ilustraciones de los campeones');
    let layout = null;
    try { layout = JSON.parse(fs.readFileSync(this.layoutFile, 'utf8')); } catch { }
    this.located = !!layout;
    this.worker = new Worker(path.join(__dirname, 'vision-worker.js'), { workerData: { templates, augments, layout } });
    this.worker.on('message', m => this.onRead(m));
    this.worker.on('error', e => { log(`lector de la tienda: ${e.message}`); this.worker = null; this.fail('El lector de la tienda se ha parado. Reinicia la app.'); });
    log(`lector listo: ${templates.length} campeones, ${augments.length} aumentos, tienda ${layout ? 'ya localizada' : 'por localizar'}`);
    this.timer = setInterval(() => this.tick().catch(e => { this.busy = false; log(`captura: ${e.message}`); }), EVERY);
    // El juego escribe este archivo al terminar una partida: las fichas dejan de valer
    if (this.eogFile) fs.watchFile(this.eogFile, { interval: 5000 }, (a, b) => { if (a.mtimeMs > b.mtimeMs) { this.reset(); this.emit('game-over'); } });
    this.push();
  }

  stop() {
    clearInterval(this.timer);
    if (this.eogFile) fs.unwatchFile(this.eogFile);
    this.worker?.terminate();
  }

  async tick() {
    const playing = this.focused();
    if (playing !== this.playing) { this.playing = playing; this.push(); }
    if (!playing || this.busy || !this.worker) return;
    this.busy = true;
    const img = await this.capture(WIDTH);
    if (!img || !this.focused()) { this.busy = false; return; }
    const { width, height } = img.getSize();
    this.last = img;
    this.worker.postMessage({ w: width, h: height, data: img.toBitmap() });
  }

  onRead({ slots, offer, layout, located, error }) {
    this.busy = false;
    if (error) return log(`lector de la tienda: ${error}`);
    if (layout) {
      log(`tienda localizada: ${JSON.stringify(layout)}`);
      try { fs.writeFileSync(this.layoutFile, JSON.stringify(layout)); } catch { }
    }
    const was = this.located;
    this.located = located;
    if (!located) this.saveShot();
    this.last = null;
    const offered = JSON.stringify(offer || null) !== JSON.stringify(this.offer || null);
    this.offer = offer || null;
    if (offered && offer) log(`aumentos: ${offer.map(o => o.map(id => this.data.augments.get(id)?.name).join(' / ')).join(' | ')}`);
    if ((slots && this.tracker.update(slots)) || was !== located || offered) this.push();
  }

  // Captura para poder ajustar el lector si no encuentra la tienda. Se queda en este equipo
  saveShot() {
    if (this.shots >= MAX_SHOTS || Date.now() - this.shotAt < SHOT_EVERY || !this.last) return;
    this.shotAt = Date.now();
    try {
      const dir = path.join(this.dir, 'capturas');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `tienda-${++this.shots}.png`), this.last.toPNG());
    } catch (e) { log(`captura de diagnostico: ${e.message}`); }
  }

  adjust(id, n) {
    if (!this.data.champions.has(id)) return;
    this.tracker.add(id, n);
    this.push();
  }

  // Componentes de objeto que marcas en el overlay
  part(id, n) {
    if (!this.tiers.items.some(i => i.id === id && i.category === 'component')) return;
    this.tracker.add(id, n, this.tracker.parts);
    this.push();
  }

  reset() { this.tracker.reset(); this.push(); }

  fail(text) { this.error = text; this.push(); }

  get state() {
    const { owned, shop, parts } = this.tracker;
    const crafts = craftable(this.tiers.items, parts).map(i => i.id);
    return {
      ready: !!this.worker, playing: this.playing, located: this.located, error: this.error || null,
      shop: shop || [], owned: [...owned.entries()].map(([id, n]) => ({ id, n })),
      parts: Object.fromEntries(parts), crafts, offer: this.offer || null,
      comps: suggest({ decks: this.data.decks, owned, shop: shop || [], crafts, cost: id => this.data.champions.get(id)?.cost || 1 }),
    };
  }

  push() { this.emit('change', this.state); }
}

module.exports = { LiveCoach };
