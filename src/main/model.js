// Modelo de decisiones: aprende de las rondas de jugadores de elite si toca ahorrar, comprar experiencia o renovar.
// Bosque de arboles pequeños: lo entrena tools/decisions.js y la app solo lo consulta. Sin red
const { roundIndex } = require('./tracker');

const ACTS = ['save', 'level', 'roll'];
const NEED = { 2: 2, 3: 6, 4: 10, 5: 20, 6: 36, 7: 60, 8: 68, 9: 68 };
const TREES = 100, DEPTH = 7, LEAF = 4, USE = 0.45;   // USE: parte de los datos que mira cada corte
const WEIGHT = [1, 1.3, 1.4];                          // para que no diga siempre «ahorra», que es lo mas frecuente

// Lo que hizo de verdad en la ronda
const did = r => (r.xpGold >= 4 ? 1 : r.shopGold >= 10 && r.rolls >= 2 ? 2 : 0);

// Situacion al empezar a gastar. owned: Map(id -> copias); before: rondas anteriores (Recorder)
function features(hud, owned, before, cost) {
  const t = roundIndex(hud.stage), up = Math.ceil(((NEED[hud.level] || 99) - (hud.xp ?? 0)) / 4) * 4;
  const list = [...owned], last = before.at(-1), stop = Number(hud.stage[2]);
  let since = 0;
  for (const r of before) since = r.levelEnd > r.level ? 0 : since + 1;
  return [t, hud.level, hud.gold, up, hud.gold - up, hud.streak ?? 0, hud.health ?? 100, hud.level * 7 - t, +(stop === 1), +(stop === 2), +(stop === 5),
    list.filter(([, n]) => n % 3 === 2).length, list.filter(([, n]) => n >= 3).length, list.filter(([id]) => cost(id) >= 4).length, list.reduce((s, [id, n]) => s + n * cost(id), 0),
    last?.xpGold ?? 0, last?.shopGold ?? 0, last?.goldEnd ?? 0, since, before.filter(r => did(r) === 2).length, before.filter(r => r.xpGold >= 4 && r.goldEnd >= 48).length];
}

const leaf = c => { const n = c[0] + c[1] + c[2]; return c.map(v => (v + 0.3) / (n + 0.9)); };
const impurity = c => { const n = c[0] + c[1] + c[2]; return n ? n - (c[0] * c[0] + c[1] * c[1] + c[2] * c[2]) / n : 0; };

function grow(data, idx, depth, rand) {
  const c = [0, 0, 0];
  for (const i of idx) c[data[i].y]++;
  if (!depth || idx.length < 2 * LEAF || Math.max(...c) === idx.length) return leaf(c);
  const base = impurity(c);
  let best = null;
  for (let f = 0; f < data[0].x.length; f++) {
    if (rand() > USE) continue;
    const sorted = [...idx].sort((a, b) => data[a].x[f] - data[b].x[f]), l = [0, 0, 0], r = [...c];
    for (let k = 0; k < sorted.length - 1; k++) {
      const { y, x } = data[sorted[k]], next = data[sorted[k + 1]].x[f];
      l[y]++; r[y]--;
      if (x[f] === next || k + 1 < LEAF || sorted.length - k - 1 < LEAF) continue;
      const gain = base - impurity(l) - impurity(r);
      if (gain > (best?.gain ?? 1e-6)) best = { gain, f, at: (x[f] + next) / 2 };
    }
  }
  if (!best) return leaf(c);
  const side = low => grow(data, idx.filter(i => (data[i].x[best.f] <= best.at) === low), depth - 1, rand);
  return { f: best.f, at: best.at, l: side(true), r: side(false) };
}

// data: [{ x: [numeros], y: 0|1|2 }]. Devuelve los arboles, o null si hay pocos datos
function train(data) {
  if (data.length < 150) return null;
  let seed = 5;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: TREES }, () => grow(data, Array.from(data, () => Math.floor(rand() * data.length)), DEPTH, rand));
}

// Arboles -> funcion que da { save, level, roll, act, part } para una situacion
function use(trees) {
  return trees && (x => {
    const p = [0, 0, 0];
    for (let t of trees) { while (!Array.isArray(t)) t = x[t.f] <= t.at ? t.l : t.r; t.forEach((v, i) => { p[i] += v / TREES; }); }
    const w = p.map((v, i) => v * WEIGHT[i]), best = w.indexOf(Math.max(...w));
    return { save: p[0], level: p[1], roll: p[2], act: ACTS[best], part: p[best] };
  });
}

module.exports = { train, use, features, did, ACTS, WEIGHT };
