// Coach en directo: captura la pantalla mientras juegas, lee tu tienda y tu marcador y sugiere composiciones.
// Solo mira tu tienda: ni lee la memoria del juego, ni pulsa nada, ni mira a los rivales
const { EventEmitter } = require('events');
const { Worker } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const { Tracker, Board } = require('./tracker');
const { afford, suggest, craftable, augmentFit, cardMarks } = require('./advisor');
const { Recorder, fresh } = require('./decisions');
const { plan, agree } = require('./plan');
const { log } = require('./log');

const EVERY = 500;         // ms entre lecturas
const WIDTH = 1280;        // ancho de la captura que se analiza
const MAX_SHOTS = 5;       // capturas guardadas en el equipo si no se encuentra la tienda
const SHOT_EVERY = 45000;
const SET = 0.6, LEAN = 0.3;   // probabilidad de la primera composicion para darla por decidida o por probable

class LiveCoach extends EventEmitter {
  // capture(ancho) -> Promise<NativeImage|null>; focused(): TFT en primer plano; decode(file) -> { w, h, data }
  constructor({ data, tiers, insight = null, dir, capture, focused, decode, eogFile }) {
    super();
    Object.assign(this, { data, tiers, insight, dir, capture, focused, decode, eogFile });
    this.tracker = new Tracker(id => this.data.champions.get(id)?.cost ?? null);
    this.board = new Board();
    this.rec = new Recorder();   // tus rondas, para comparar con la elite
    this.pinned = null;        // composicion que ha fijado el jugador
    this.leader = null;        // la que iba primera: hace falta algo mas que un empate para cambiarla
    this.picked = [];          // aumentos elegidos
    this.round = null;         // ultima oferta de aumentos: { ids, done }. Se elige uno, y de los que habia al final
    this.offerFile = path.join(dir, 'offer.json');
    this.seen = new Map();     // elegidos que se ven en el tablero: id -> lecturas (al llegar a 2 se marcan, una sola vez)
    this.layoutFile = path.join(dir, 'layout.json');
    this.playing = false;
    this.located = false;
    this.shots = 0;
    this.shotAt = 0;
  }

  async start() {
    const load = files => files.map(f => ({ id: f.id, img: this.decode(f.file) })).filter(t => t.img.w > 0);
    const [templates, augments, items] = (await Promise.all([this.data.splashes(), this.data.augmentIcons(), this.data.itemIcons()])).map(load);
    if (templates.length < 20) throw new Error('No se han podido descargar las ilustraciones de los campeones');
    let layout = null;
    try { layout = JSON.parse(fs.readFileSync(this.layoutFile, 'utf8')); } catch { }
    let spots = null;
    try { spots = JSON.parse(fs.readFileSync(this.offerFile, 'utf8')); } catch { }
    this.located = !!layout;
    this.savedLayout = layout;
    this.worker = new Worker(path.join(__dirname, 'vision-worker.js'), { workerData: { templates, augments, items, layout, offerAt: spots } });
    this.worker.on('message', m => this.onRead(m));
    this.worker.on('error', e => { log(`lector de la tienda: ${e.message}`); this.worker = null; this.fail('El lector de la tienda se ha parado. Reinicia la app.'); });
    log(`lector listo: ${templates.length} campeones, ${augments.length} aumentos, tienda ${layout ? 'ya localizada' : 'por localizar'}`);
    this.timer = setInterval(() => this.tick().catch(e => { this.busy = false; log(`captura: ${e.message}`); }), EVERY);
    // El juego escribe este archivo al terminar una partida, y tambien a mitad: 'eog' lo mira y llama a gameOver si ha acabado
    if (this.eogFile) fs.watchFile(this.eogFile, { interval: 5000 }, (a, b) => { if (a.mtimeMs > b.mtimeMs) this.emit('eog'); });
    this.push();
  }

  // Partida terminada: las fichas dejan de valer
  gameOver() { this.reset(); }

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
    this.worker.postMessage({ w: width, h: height, data: img.toBitmap(), offered: this.round && !this.round.done ? this.round.ids : [] });
  }

  // Los tres ofrecidos son del mismo nivel: sirve para separar los que comparten icono
  narrow(offer) {
    const tier = id => this.tiers.augments.find(a => a.id === id)?.rarity;
    const sure = new Set(offer.map(ids => new Set(ids.map(tier))).filter(s => s.size === 1).map(s => [...s][0]).filter(Boolean));
    if (sure.size !== 1) return offer;
    return offer.map(ids => { const same = ids.filter(id => sure.has(tier(id))); return same.length ? same : ids; });
  }

  onRead({ slots, offer: rawOffer, offerAt, chosen = [], hud: raw, layout, located, error }) {
    this.busy = false;
    if (error) return log(`lector de la tienda: ${error}`);
    const offer = rawOffer && this.narrow(rawOffer);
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
    if (offered) this.offerAt = offerAt || null;
    if (offered && offer) {
      this.round = { ids: offer.flat(), done: false };
      this.seen.clear();
      if (offerAt) try { fs.writeFileSync(this.offerFile, JSON.stringify(offerAt)); } catch { }
    }
    const visible = !!raw, turned = visible !== this.visible;
    this.visible = visible;
    if (layout || !this.layout) this.layout = layout || this.layout || this.savedLayout;
    if (offered && offer) log(`aumentos: ${offer.map(o => o.map(id => this.data.augments.get(id)?.name).join(' / ') || 'sin reconocer').join(' | ')}`);
    const before = JSON.stringify(this.board.now);
    const { hud, newGame } = this.board.update(raw);
    if (newGame) { this.going = this.left = null; this.rec.reset(); log('partida nueva'); this.tracker.reset(); this.forget(); }
    let took = false;
    for (const id of chosen) {
      if (!this.round || this.round.done || !this.round.ids.includes(id)) continue;
      this.seen.set(id, (this.seen.get(id) || 0) + 1);
      if (this.seen.get(id) === 2) { this.round.done = true; if (this.picked.includes(id)) continue; this.picked.push(id); took = true; log(`aumento elegido: ${this.data.augments.get(id)?.name}`); }
    }
    if (hud) this.setBag(hud.bag);
    const cards = this.tracker.shop;
    const read = slots && this.tracker.update(slots, hud);
    if (hud && slots) this.rec.update(hud, { newShop: fresh(cards, slots) });
    if (read || turned || newGame || took || was !== located || offered || JSON.stringify(this.board.now) !== before) this.push();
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

  // Componentes sin equipar que se ven en la pantalla. Solo si cambian, para no pisar lo que marques a mano
  setBag(bag) {
    const parts = bag.filter(id => this.tiers.items.some(i => i.id === id && i.category === 'component')).sort();
    if (parts.join() === this.bagKey) return;
    this.bagKey = parts.join();
    this.tracker.parts = new Map();
    for (const id of parts) this.tracker.add(id, 1, this.tracker.parts);
  }

  // Aumento elegido: se marca y se desmarca con un clic
  pick(id) {
    if (!this.tiers.augments.some(a => a.id === id)) return;
    if (this.round?.ids.includes(id)) this.round.done = true;   // lo marcado a mano manda
    this.picked = this.picked.includes(id) ? this.picked.filter(p => p !== id) : [...this.picked, id].slice(-6);
    this.push();
  }

  // Composicion que quieres seguir, o ninguna si ya lo era
  pin(id) {
    this.pinned = this.pinned === id || !this.data.decks.some(d => d.id === id) ? null : id;
    this.push();
  }

  // Componentes de objeto que marcas en el overlay
  part(id, n) {
    if (!this.tiers.items.some(i => i.id === id && i.category === 'component')) return;
    this.tracker.add(id, n, this.tracker.parts);
    this.push();
  }

  forget() { this.picked = []; this.pinned = null; this.leader = null; this.round = null; this.seen.clear(); this.bagKey = null; }

  reset() { this.going = this.left = null; this.rec.reset(); this.tracker.reset(); this.board.reset(); this.forget(); this.push(); }

  fail(text) { this.error = text; this.push(); }

  // Lo decidido que esta tu camino: open (aun no toca cerrarse), lean (apunta a una) o set (ya vas a esa), y si conviene cambiar
  way(comps, hud, turns) {
    const top = comps[0], state = top.odds >= SET ? 'set' : top.odds >= LEAN ? 'lean' : 'open';
    // Composicion a la que ya ibas y que tus fichas han dejado atras
    if (state === 'set' && this.going !== top.id) { this.left = this.going ? { name: this.data.decks.find(d => d.id === this.going)?.name, stage: hud.stage } : null; this.going = top.id; }
    return { state, turns: state === 'set' ? [] : turns, left: this.left?.name && this.left.stage === hud.stage ? this.left.name : null };
  }

  get state() {
    const { owned, shop, parts } = this.tracker;
    const crafts = craftable(this.tiers.items, parts).map(i => i.id);
    const cost = id => this.data.champions.get(id)?.cost || 1, augment = id => this.tiers.augments.find(a => a.id === id);
    const hud = this.board.now, flex = owned.size && hud?.stage ? this.insight?.flex : null;
    const ctx = { hud, owned, shop: shop || [], cost, age: id => this.tracker.age(id) };
    const comps = suggest({ decks: this.data.decks, owned, shop: shop || [], crafts, cost, picked: this.picked.map(augment).filter(Boolean), age: id => this.tracker.age(id), pinned: this.pinned, leader: this.leader, level: hud?.level, odds: flex?.routes(this.data.decks, { ...ctx, shop: [] }) });   // sin la tienda: cambia con cada renovacion y haria bailar el camino
    this.leader = owned.size ? comps[0]?.id : null;
    this.tracker.keep = new Set(owned.size ? comps.flatMap((c, i) => (i && c.id !== this.pinned ? [] : c.units.map(u => u.id))) : []);
    const way = flex ? this.way(comps, hud, flex.turns(this.data.decks, ctx, comps)) : null;
    const buys = flex && shop ? shop.map(id => (id && cost(id) <= hud.gold ? flex.buy(id, { ...ctx, shop: shop.filter(Boolean), comps }) : 0)) : null;
    const guess = this.insight?.guess(hud, owned, this.rec.rounds.filter(r => r.stage !== hud?.stage), cost) || null;
    const elite = this.insight?.now(hud, owned.size ? comps[0] : null) || null;
    // Por que se juega asi en esta fase, segun la guia de la composicion
    for (const c of comps) c.why = this.insight?.why(this.data.decks.find(d => d.id === c.id), hud?.stage) || '';
    // Aumentos ofrecidos que ayudan a alguna de las tres composiciones: id -> posicion
    const helps = {};
    for (const id of (this.offer || []).flat()) { const i = comps.findIndex(c => augmentFit(augment(id), c)); if (i >= 0) helps[id] = i; }
    const advice = agree(plan({ hud, comp: owned.size ? comps[0] : null, cost, name: id => this.data.champions.get(id)?.name || id }), elite, hud, guess);
    const marks = afford(cardMarks(shop || [], owned, comps, buys, flex ? { mark: flex.mark, strong: flex.strong, keep: !!this.pinned || way.state !== 'open' } : {}), shop || [],
      { gold: hud?.gold, act: advice?.act, up: advice?.up, full: advice?.act === 'level' && /^Sube/.test(advice.tip) && hud.gold >= advice.up }, cost, !this.pinned && (!way || way.state === 'open'));
    return {
      ready: !!this.worker, playing: this.playing, located: this.located, error: this.error || null,
      visible: !!this.visible, layout: this.layout || null, offerAt: this.offerAt || null, pinned: this.pinned,
      marks, way, shop: shop || [], owned: [...owned.entries()].map(([id, n]) => ({ id, n })),
      parts: Object.fromEntries(parts), crafts, offer: this.offer || null, helps, picked: this.picked,
      elite,
      hud: hud && { level: hud.level, xp: hud.xp, need: hud.need, gold: hud.gold, stage: hud.stage },
      plan: advice, comps,
    };
  }

  push() { this.emit('change', this.state); }
}

module.exports = { LiveCoach };
