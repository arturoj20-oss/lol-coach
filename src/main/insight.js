// Lo que se aprende de Challenger, junto: tableros finales por composicion, decisiones por ronda y guias
const fs = require('fs');
const path = require('path');
const { ProDb } = require('./pro');
const { Guides, phase } = require('./guides');
const { similar } = require('./decisions');
const { use, features } = require('./model');
const { Flex } = require('./flex');

const MIN = 8;          // partidas para decir algo de una composicion
const WEIGHT = 40;      // cuantas partidas de Challenger pesan tanto como la media general

// A que composicion se parece cada tablero y como les va: Map id -> { n, avg, top4, items: { ficha: [[objeto, veces]] } }
function deckStats(decks, boards) {
  const sets = decks.map(d => ({ d, ids: new Set(d.units.map(u => u.id)), core: d.units.filter(u => u.core).map(u => u.id) }));
  const found = new Map();
  for (const b of boards) {
    const has = new Set(b.units.map(u => u[0]));
    let best = null, top = 0.6;
    for (const s of sets) {
      if (!s.core.every(id => has.has(id))) continue;
      const same = [...s.ids].filter(id => has.has(id)).length / Math.max(s.ids.size, Math.min(has.size, s.ids.size + 2));
      if (same > top) { top = same; best = s.d; }
    }
    if (!best) continue;
    if (!found.has(best.id)) found.set(best.id, []);
    found.get(best.id).push(b);
  }
  const used = [...found.values()].flat(), all = used.reduce((n, b) => n + b.place, 0) / (used.length || 1);
  const out = new Map();
  for (const d of decks) {
    const list = found.get(d.id) || [];
    if (list.length < MIN) continue;
    const avg = list.reduce((n, b) => n + b.place, 0) / list.length;
    const items = {};
    for (const u of d.units.filter(x => x.items.length)) {
      const count = new Map();
      for (const b of list) for (const x of b.units) if (x[0] === u.id && x[2].length === 3) for (const i of new Set(x[2])) count.set(i, (count.get(i) || 0) + 1);
      items[u.id] = [...count].sort((p, q) => q[1] - p[1]).slice(0, 6);
    }
    // En Challenger el puesto medio de la muestra no es 4,5: se compara con el de todos los reconocidos
    out.set(d.id, { n: list.length, avg, top4: list.filter(b => b.place <= 4).length / list.length, items, strength: (d.avg * WEIGHT + (4.5 + avg - all) * list.length) / (WEIGHT + list.length) });
  }
  return out;
}

class Insight {
  constructor(dir) {
    this.dir = path.join(dir, 'pro');
    fs.mkdirSync(this.dir, { recursive: true });
    this.db = new ProDb(this.dir);
    this.guides = new Guides(this.dir);
    this.stats = new Map();
    this.rows = [];
    try { const d = JSON.parse(fs.readFileSync(path.join(this.dir, 'decisions.json'), 'utf8')); this.rows = d.rows; this.model = use(d.trees); } catch { this.model = null; }
  }

  // Añade a cada composicion como le va en Challenger y su guia
  link(decks) {
    this.stats = deckStats(decks, this.db.boards.filter(b => b.units.some(u => decks.some(d => d.units.some(x => x.id === u[0])))));
    for (const d of decks) { d.pro = this.stats.get(d.id) || null; d.guide = this.guides.match(d); }
    try { this.flex = new Flex(JSON.parse(fs.readFileSync(path.join(this.dir, 'flex.json'), 'utf8')), this.db.boards); } catch { this.flex = null; }
  }

  get due() { return this.db.due || this.guides.due; }

  async update(stop) {
    if (this.guides.due && !stop()) await this.guides.update({ stop });
    if (this.db.due && !stop()) await this.db.update({ stop });
  }

  // Lo que hicieron en rondas parecidas a esta
  now(hud, comp) { return hud?.stage && this.rows.length ? similar(this.rows, { ...hud, reroll: comp ? !!(comp.reroll && comp.roll <= 7) : null }) : null; }

  // Que haria la elite: { save, level, roll, act } o null. before: rondas anteriores de esta partida
  guess(hud, owned, before, cost) { return this.model && hud?.stage && hud.level < 10 ? this.model(features(hud, owned, before, cost)) : null; }

  why(deck, stage) { return deck?.guide ? deck.guide[phase(stage)] || deck.guide.key : ''; }
}

module.exports = { Insight, deckStats };
