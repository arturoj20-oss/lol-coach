// Adaptarse a las fichas que salen, aprendido de la elite: que cartas compran de cada tienda segun lo que ya tienen
// y hacia que composicion van. Regresiones pequeñas: se entrenan con tools/flex.js y la app solo usa los pesos. Sin red
const { roundIndex, Tracker, Board } = require('./tracker');
const { opening, suggest } = require('./advisor');

// Que fichas van juntas en los tableros de Challenger: (a, b) -> cuanto mas de lo normal (logaritmo, 0 = lo normal)
function synergy(boards) {
  const one = new Map(), two = new Map(), N = boards.length || 1;
  for (const b of boards) {
    const ids = [...new Set(b.units.map(u => u[0]))].sort();
    ids.forEach((a, i) => { one.set(a, (one.get(a) || 0) + 1); for (const c of ids.slice(i + 1)) two.set(`${a} ${c}`, (two.get(`${a} ${c}`) || 0) + 1); });
  }
  const lift = (a, b) => {
    const pa = one.get(a) || 0, pb = one.get(b) || 0, both = two.get(a < b ? `${a} ${b}` : `${b} ${a}`) || 0;
    return pa && pb ? Math.log((both + 5) / (pa * pb / N + 5)) : 0;
  };
  return { lift, share: id => (one.get(id) || 0) / N };
}

// Lo que se mira de una carta. ctx: { hud, owned: Map, shop, comps, cost, syn }
function cardFeatures(id, { hud, owned, shop, comps, cost, syn }) {
  const n = owned.get(id) || 0, c = cost(id), t = (roundIndex(hud.stage) || 14) / 7, gold = hud.gold;
  const early = Math.max(0, 4 - t), late = Math.max(0, t - 4), pair = n % 3 === 2 && n < 9 ? 1 : 0;
  let w = 0, s = 0, top = 0;
  for (const [o, k] of owned) { if (o === id) continue; const v = Math.min(k, 3) * cost(o), l = syn.lift(id, o); w += v; s += v * l; top = Math.max(top, l); }
  const mean = w ? s / w : 0, at = comps.findIndex(d => d.units.some(u => u.id === id && u.got < u.need));
  const mine = comps[0]?.units.find(u => u.id === id), routes = comps.filter(d => d.units.some(u => u.id === id)).length;
  const lost = Math.floor(Math.min(gold, 50) / 10) - Math.floor(Math.min(gold - c, 50) / 10);
  return [1, n === 1, pair, n >= 3, c, c >= 4, early, late, early * c, late * c, pair * early, (n > 0) * late, mean, mean * early, mean * late, top,
    at === 0, at === 0 && !!mine?.core, at > 0, routes / 3, (at === 0) * late, lost, gold >= 50, gold < 10, Math.log(syn.share(id) + 0.005), shop.filter(x => x === id).length > 1, hud.level >= 8, (hud.level >= 8) * c, n >= 9].map(Number);
}

// Lo que se mira de una composicion para saber si vas hacia ella. ctx: { hud, owned, shop, cost, syn, age }
// score: puntuacion de las reglas (advisor.suggest)
// open: parte de tus fichas que sale en sus inicios (advisor.opening)
function routeFeatures(d, { hud, owned, shop, cost, syn, open = 0, score = 0, age = () => 0 }) {
  const t = (roundIndex(hud?.stage) || 14) / 7, early = Math.max(0, 4.3 - t), late = Math.max(0, t - 3);
  let have = 0, all = 0, used = 0, total = 0, pull = 0, stars = 0, core = 0, cores = 0;
  const units = new Map(d.units.map(u => [u.id, u]));
  for (const u of d.units) {
    const need = 3 ** (Math.max(1, u.stars) - 1), n = Math.min(need, owned.get(u.id) || 0), w = u.core ? 2 : 1;
    have += w * (n ? 0.5 + 0.5 * n / need : 0); all += w;
    if (u.core) { cores++; core += n ? 1 : 0; }
    if (n >= 3) stars += 1;
  }
  for (const [id, n] of owned) {
    const v = Math.min(n, 9) * cost(id) * (n < 3 && age(id) >= 8 ? 0.5 : 1);
    total += v;
    if (units.has(id)) used += v;
    pull += v * d.units.reduce((s, u) => s + (u.id === id ? 0 : syn.lift(id, u.id)), 0) / d.units.length;
  }
  const fit = all ? have / all : 0, reuse = total ? used / total : 0, affinity = total ? pull / total : 0, invested = Math.min(1, total / 60);
  const sale = shop.filter(id => id && units.has(id)).length / 5;
  return [score, score * early, score * late, fit, fit * late, reuse, reuse * late, reuse * invested, affinity, affinity * late, open, open * early, sale, 4.6 - (d.pro?.strength ?? d.avg), Math.log((d.pro?.n ?? 4) + 4), cores ? core / cores : 0, cores ? late * core / cores : 0, stars / 3, d.reroll ? 1 : 0, d.reroll ? late : 0];
}

// Una fila por composicion, con la puntuacion de las reglas dentro
function routeRows(decks, ctx, syn) {
  const score = new Map(suggest({ ...ctx, decks, level: ctx.hud.level, max: decks.length }).map(c => [c.id, c.score]));
  return decks.map(d => routeFeatures(d, { ...ctx, syn, score: score.get(d.id), open: opening(d, ctx.owned, ctx.cost, ctx.hud.level) }));
}

const dot = (w, x) => w.reduce((s, v, i) => s + v * x[i], 0);
const sigmoid = z => 1 / (1 + Math.exp(-z));

// Escala de cada columna, para que el aprendizaje sea estable
const scales = xs => xs[0].map((_, i) => Math.sqrt(xs.reduce((s, x) => s + x[i] * x[i], 0) / xs.length) || 1);

// Regresion logistica. data: [{ x, y: 0|1 }] -> pesos
function learn(data, { steps = 400, rate = 0.6, decay = 0.002 } = {}) {
  const k = scales(data.map(d => d.x)), X = data.map(d => d.x.map((v, i) => v / k[i])), w = k.map(() => 0), m = k.map(() => 0);
  for (let s = 0; s < steps; s++) {
    const g = w.map(v => v * decay);
    X.forEach((x, j) => { const e = (sigmoid(dot(w, x)) - data[j].y) / X.length; for (let i = 0; i < x.length; i++) g[i] += e * x[i]; });
    for (let i = 0; i < w.length; i++) { m[i] = 0.9 * m[i] + g[i]; w[i] -= rate * m[i] * 0.3; }
  }
  return w.map((v, i) => v / k[i]);
}

// Lo mismo eligiendo una entre varias. data: [{ xs: [[..], ..], y: indices buenos }] -> pesos
function choose(data, { steps = 300, rate = 0.5, decay = 0.003 } = {}) {
  const k = scales(data.flatMap(d => d.xs)), F = k.length, w = new Float64Array(F), m = new Float64Array(F), g = new Float64Array(F);
  const D = data.map(d => { const X = new Float64Array(d.xs.length * F); d.xs.forEach((x, j) => x.forEach((v, i) => { X[j * F + i] = v / k[i]; })); return { X, p: new Float64Array(d.xs.length), ok: d.xs.map((_, j) => d.y.includes(j)) }; });
  for (let s = 0; s < steps; s++) {
    for (let i = 0; i < F; i++) g[i] = w[i] * decay;
    for (const { X, p, ok } of D) {
      let top = -Infinity, sum = 0, good = 1e-12;
      for (let j = 0, o = 0; j < p.length; j++) { let z = 0; for (let i = 0; i < F; i++) z += w[i] * X[o++]; p[j] = z; if (z > top) top = z; }
      for (let j = 0; j < p.length; j++) { p[j] = Math.exp(p[j] - top); sum += p[j]; if (ok[j]) good += p[j]; }
      for (let j = 0, o = 0; j < p.length; j++) { const e = (p[j] / sum - (ok[j] ? p[j] / good : 0)) / D.length; for (let i = 0; i < F; i++) g[i] += e * X[o++]; }
    }
    for (let i = 0; i < F; i++) { m[i] = 0.9 * m[i] + g[i]; w[i] -= rate * m[i] * 0.3; }
  }
  return [...w].map((v, i) => v / k[i]);
}

const soft = z => { const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0); return e.map(v => v / s); };

// Tiendas de una grabacion, partida a partida: [{ shops: [{ hud, ids, owned, bought: Set }], owned, last }]
function shopsOf(rows, cost) {
  const games = [], board = new Board(), tracker = new Tracker(cost);
  let list = [], cur = null, last = null;
  const add = tracker.add.bind(tracker);
  tracker.add = (id, n = 1, map) => {
    if (!map && cur) { if (n > 0) cur.bought.add(id); else cur.bought.delete(id); }
    return map ? add(id, n, map) : add(id, n);
  };
  const close = () => { if (list.length > 15) games.push({ shops: list, owned: new Map(tracker.owned), last }); list = []; cur = null; tracker.reset(); };
  for (const r of rows) {
    if (!r.hud) continue;
    const { hud, newGame } = board.update(r.hud);
    if (newGame) close();
    if (!hud?.stage) continue;
    tracker.update(r.slots, hud);
    last = hud;
    // Tienda nueva: alguna carta que no estaba. Si vuelve tras taparse, es la misma
    if (cur && r.slots.every((id, i) => !id || !cur.ids[i] || id === cur.ids[i])) { r.slots.forEach((id, i) => { cur.ids[i] ??= id; }); continue; }
    if (r.slots.filter(Boolean).length < 3) continue;
    list.push(cur = { hud, ids: [...r.slots], owned: new Map(tracker.owned), bought: new Set() });
  }
  close();
  return games;
}

// Lo aprendido, listo para usar en directo. weights: pro/flex.json (tools/flex.js); boards: tableros de Challenger
class Flex {
  constructor(weights, boards) { Object.assign(this, weights); this.syn = synergy(boards); this.key = ''; }

  // Probabilidad de acabar en cada composicion: Map id -> 0..1. ctx: { hud, owned, shop, cost, age }
  routes(decks, ctx) {
    const p = soft(routeRows(decks, ctx, this.syn).map(x => dot(this.route, x)));
    return new Map(decks.map((d, i) => [d.id, p[i]]));
  }

  // Probabilidad de que la elite compre esa carta. ctx: { hud, owned, shop, comps, cost }
  buy(id, ctx) { return sigmoid(dot(this.card, cardFeatures(id, { ...ctx, syn: this.syn }))); }

  // Fichas que, si salen, mas cambian el camino: [{ id, deck, p, from }]. Solo se recalcula al cambiar tus fichas o la ronda
  turns(decks, ctx, comps, max = 3) {
    const key = JSON.stringify([[...ctx.owned], ctx.hud.stage, comps.map(c => c.id)]);
    if (key === this.key) return this.last;
    const base = { ...ctx, shop: [] }, now = this.routes(decks, base), found = [];
    for (const id of new Set(comps.flatMap(c => c.units.filter(u => !u.got).map(u => u.id)))) {
      if (ctx.cost(id) > ctx.hud.level - 3) continue;   // aun no salen en la tienda
      const next = this.routes(decks, { ...base, owned: new Map([...ctx.owned, [id, 1]]) });
      const to = comps.map(c => ({ deck: c.id, p: next.get(c.id), gain: next.get(c.id) - now.get(c.id) })).sort((a, b) => b.gain - a.gain)[0];
      if (to.gain >= 0.05) found.push({ id, deck: to.deck, p: to.p, gain: to.gain });
    }
    this.key = key;
    return (this.last = found.sort((a, b) => b.gain - a.gain).slice(0, max));
  }
}

module.exports = { Flex, synergy, cardFeatures, routeRows, learn, choose, soft, dot, sigmoid, shopsOf };
