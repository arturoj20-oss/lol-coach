// Decisiones ronda a ronda (en que se gasta el oro, cuando se sube, cuando se renueva), sacadas de las lecturas
// del marcador. Lo usan el coach en directo (tus partidas) y tools/vod.js (partidas de jugadores de elite)
const { roundIndex, Tracker, Board } = require('./tracker');
const { features, did } = require('./model');

// Experiencia acumulada al llegar a cada nivel
const TOTAL = { 1: 0, 2: 0, 3: 2, 4: 8, 5: 18, 6: 38, 7: 74, 8: 134, 9: 202, 10: 270 };
const xpOf = h => (h.xp == null ? null : TOTAL[h.level] + h.xp);

class Recorder {
  constructor() { this.reset(); }

  reset() { this.rounds = []; this.last = null; this.queue = []; }

  // hud: lectura ya filtrada; newShop: han salido otras cartas; bought: compras nuevas
  // Va una lectura por detras: el oro es la mediana de tres seguidas, y asi una cifra mal leida no cuenta
  update(hud, { newShop = false, bought = 0 } = {}) {
    if (!hud?.stage) return;
    this.queue.push({ hud, newShop, bought });
    if (this.queue.length > 3) this.queue.shift();
    if (this.queue.length === 3) this.step(...this.queue);
    else if (this.queue.length === 2) this.step(this.queue[0], this.queue[0], this.queue[1]);
  }

  // La ultima lectura, al acabar la partida
  end() { const [, b, c] = this.queue; if (c) this.step(b, c, c); this.queue = []; }

  step(before, { hud: read, newShop, bought }, after) {
    const same = [before.hud, read, after.hud].filter(h => h.stage === read.stage).map(h => h.gold);
    const hud = { ...read, gold: same.length === 3 ? median(same) : read.gold };
    let r = this.rounds.at(-1);
    if (!r || r.stage !== hud.stage) {
      if (r && roundIndex(hud.stage) < roundIndex(r.stage)) return;
      r = { stage: hud.stage, level: hud.level, xp: hud.xp, gold: hud.gold, health: hud.health, streak: hud.streak, items: hud.bag.length, xpGold: 0, shopGold: 0, rolls: 0, buys: 0 };
      this.rounds.push(r);
      this.last = null;
    }
    const p = this.last;
    if (p) {
      const spent = Math.max(0, p.gold - hud.gold), a = xpOf(p), b = xpOf(hud);
      const xp = a != null && b != null && b > a ? Math.min(spent, Math.round((b - a) / 4) * 4) : 0;
      r.xpGold += xp;
      r.shopGold += spent - xp;
      if (newShop && spent - xp >= 1) r.rolls++;
      r.buys += bought;
    }
    // El oro de la ronda es el mayor antes de gastar: los ingresos entran poco a poco
    if (!r.xpGold && !r.shopGold) r.gold = Math.max(r.gold, hud.gold);
    Object.assign(r, { levelEnd: hud.level, goldEnd: hud.gold, itemsEnd: hud.bag.length });
    if (r.health == null) r.health = hud.health;
    this.last = hud;
  }
}

const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

// Han salido otras cartas: se ha renovado
const fresh = (before, slots) => !!before && slots.filter((id, i) => id && id !== before[i]).length >= 3;

// Partidas de una grabacion. rows: [{ hud, slots, chosen } | { offer }] en orden, como las lee la app en directo
function extract(rows, cost) {
  const games = [], board = new Board(), rec = new Recorder(), tracker = new Tracker(cost);
  let count = 0, offers = [], chosen = new Map();
  const add = tracker.add.bind(tracker);
  tracker.add = (id, n = 1, map) => { if (n > 0 && !map) count++; return map ? add(id, n, map) : add(id, n); };
  const close = () => {
    rec.end();
    if (rec.rounds.length > 8) games.push({ rounds: rec.rounds, augments: [...chosen].filter(([, n]) => n >= 3).map(([id]) => id), offers, owned: Object.fromEntries(tracker.owned) });
    rec.reset(); tracker.reset(); offers = []; chosen = new Map();
  };
  for (const r of rows) {
    if (r.offer) { offers.push({ stage: board.now?.stage || null, cards: r.offer }); continue; }
    const { hud, newGame } = board.update(r.hud);
    if (newGame) close();
    for (const id of r.chosen || []) chosen.set(id, (chosen.get(id) || 0) + 1);
    if (!hud) continue;
    const before = tracker.shop, n = count;
    tracker.update(r.slots, hud);
    rec.update(hud, { newShop: fresh(before, r.slots), bought: count - n });
    // La situacion antes de gastar nada, para aprender de ella
    const now = rec.rounds.at(-1);
    if (now?.stage === hud.stage && !now.xpGold && !now.shopGold) now.x = features(hud, tracker.owned, rec.rounds.slice(0, -1), id => cost(id) || 1);
  }
  close();
  return games;
}

// Rondas de una partida, listas para comparar. Repetir tienda: seguir a nivel 7 o menos en 4-5 y haber renovado
function toRows(game, g, place) {
  const at = game.rounds.find(r => r.stage === '4-5') || game.rounds.at(-1);
  const early = game.rounds.filter(r => roundIndex(r.stage) < roundIndex('4-2')).reduce((n, r) => n + r.rolls, 0);
  const reroll = at.level <= 7 && early >= 5;
  return game.rounds.filter(r => r.levelEnd != null).map(({ x, stage, level, xp, levelEnd, gold, goldEnd, health, streak, xpGold, shopGold, rolls }) => ({ g, place, reroll, stage, level, xp, levelEnd, gold, goldEnd, health, streak, xpGold, shopGold, rolls, x: x || null, y: did({ xpGold, shopGold, rolls }) }));
}

const NEAR = 1;   // rondas de diferencia que se admiten

// Que hicieron jugadores de elite en una situacion parecida.
// rows: [{ stage, level, gold, health, streak, reroll, place, levelEnd, goldEnd, xpGold, shopGold }]
function similar(rows, now, { max = 9 } = {}) {
  const at = roundIndex(now.stage);
  const near = rows.filter(r => Math.abs(roundIndex(r.stage) - at) <= NEAR && r.levelEnd != null).map(r => {
    // Las rondas de al lado valen, pero menos
    let d = Math.abs(roundIndex(r.stage) - at) * 1.2 + Math.abs(r.level - now.level) * 1.5 + Math.abs(r.gold - now.gold) / 14;
    if (r.health != null && now.health != null) d += Math.abs(r.health - now.health) / 28;
    if (r.streak != null && now.streak != null) d += Math.min(2, Math.abs(r.streak - now.streak) / 4);
    if (now.reroll != null && r.reroll != null && r.reroll !== now.reroll) d += 1;
    return { r, d };
  }).filter(x => x.d < 3.2).sort((a, b) => a.d - b.d).slice(0, max).map(x => x.r);
  if (near.length < 4) return null;
  const up = near.filter(r => r.xpGold >= 4);   // compraron experiencia: subir solo no es una decision
  const rolled = near.filter(r => r.shopGold >= 10);
  return {
    n: near.length, up: up.length, rolled: rolled.length, spend: rolled.length ? median(rolled.map(r => r.shopGold)) : 0,
    keep: median(near.map(r => r.goldEnd)), top4: near.filter(r => r.place && r.place <= 4).length, known: near.filter(r => r.place).length,
  };
}

module.exports = { Recorder, fresh, extract, toRows, similar, median };
