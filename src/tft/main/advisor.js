// Composiciones que mejor encajan con tus fichas, tu tienda y tus componentes. Sin red
const FIT_MAX = 6, GOLD = 12, REUSE = 1;   // tus fichas pesan mas cuanto mas oro llevas invertido
const START = 4;     // peso de los inicios que recomienda la guia
const FIT = 3, STRENGTH = 0.8, SHOP = 0.35, ITEM = 0.3, MAX_ITEMS = 3, AUGMENT = 0.6, NEEDS = 1.2;
const STAY = 0.25;   // ventaja de la que ya iba primera, para que no bailen con cada compra
const SWITCH = Math.log(2);   // con lo aprendido de la elite, otra tiene que ser el doble de probable para quitarle el sitio
const OLD = 8;       // rondas sin comprar mas copias: es probable que ya no la tengas
const copies = stars => 3 ** (Math.max(1, stars) - 1);

// Objetos que se pueden fabricar con los componentes que tienes (Map id -> cantidad)
function craftable(items, components) {
  return items.filter(i => {
    if (i.category !== 'core' || i.from.length !== 2) return false;
    const [a, b] = i.from, n = id => components.get(id) || 0;
    return a === b ? n(a) >= 2 : n(a) && n(b);
  });
}

// Composicion del meta que mas fichas comparte con un tablero, o null
function closest(decks, ids) {
  const has = new Set(ids);
  const best = decks.map(d => ({ d, n: d.units.filter(u => has.has(u.id)).length / d.units.length })).sort((a, b) => b.n - a.n || a.d.avg - b.d.avg)[0];
  return best && best.n >= 0.5 ? best.d : null;
}

// Cuanto ayuda un aumento a una composicion: 0 nada, 1 nombra uno de sus rasgos o una ficha clave, 2 es el que necesita
function augmentFit(augment, deck) {
  if (!augment) return 0;
  if (deck.needs?.some(n => n.id === augment.id)) return 2;
  const trait = augment.traits?.some(t => deck.traits?.some(d => d.id === t && d.n >= 2));
  return trait || augment.units?.some(id => deck.units.some(u => u.id === id && u.core)) ? 1 : 0;
}

// Parte de tus fichas (por su coste) que sale en alguna de las formas de empezar la composicion, segun su guia
function opening(deck, owned, cost, level) {
  const starts = deck.guide?.starts || [], total = [...owned].reduce((n, [id, k]) => n + Math.min(k, 3) * cost(id), 0);
  if (!starts.length || !total) return 0;
  return Math.max(...starts.map(s => {
    const ids = new Set(Object.entries(s).filter(([n]) => Number(n) <= Math.max(5, level + 1)).flatMap(([, l]) => l));
    return [...owned].reduce((n, [id, k]) => n + (ids.has(id) ? Math.min(k, 3) * cost(id) : 0), 0) / total;
  }));
}

// decks: [{ id, name, tier, avg, top4, units: [{ id, stars, core, items }] }]; owned: Map(id -> copias)
// shop: [id|null]; crafts: ids de objetos que puedes fabricar; cost: id -> coste; picked: aumentos elegidos;
// age: id -> rondas desde la ultima compra. Devuelve las mejores, de mas a menos
function suggest({ decks, owned, shop = [], crafts = [], cost = () => 1, picked = [], age = () => 0, pinned = null, leader = null, level = null, odds = null, max = 3 }) {
  const visible = shop.filter(Boolean), can = new Set(crafts);
  // Una copia suelta de hace muchas rondas pesa la mitad: seguramente la has vendido
  const sure = id => ((owned.get(id) || 0) < 3 && age(id) >= OLD ? 0.5 : 1);
  const total = [...owned.entries()].reduce((n, [id, k]) => n + k * cost(id) * sure(id), 0);
  return decks.map(d => {
    let have = 0, all = 0, used = 0;
    const units = d.units.map(u => {
      const need = copies(u.stars), got = Math.min(need, owned.get(u.id) || 0);
      const w = u.core ? 2 : 1;
      // Tener ya una copia vale mas que la tercera: la ficha se puede jugar
      have += w * (got ? 0.5 + 0.5 * got / need : 0) * sure(u.id);
      all += w;
      used += got * cost(u.id) * sure(u.id);
      return { ...u, need, got };
    });
    const wanted = new Set(units.filter(u => u.got < u.need).map(u => u.id));
    const buy = [...new Set(visible.filter(id => wanted.has(id)))];
    const fit = all ? have / all : 0;
    // Parte de lo que llevas invertido que aprovecha la composicion
    const reuse = total ? used / total : 0;
    const make = [...new Set(d.units.flatMap(u => u.items))].filter(i => can.has(i));
    const help = picked.reduce((n, a) => n + augmentFit(a, d), 0);
    const lacks = (d.needs || []).filter(n => n.type === 'augment' && !picked.some(a => a.id === n.id));
    // Al principio cuenta como se empieza; desde el nivel 8, solo el tablero final
    const start = level ? START * Math.min(1, Math.max(0, (8 - level) / 3)) * opening(d, owned, cost, level) : 0;
    const score = start + (FIT + Math.min(FIT_MAX, total / GOLD)) * (fit + reuse * REUSE) + STRENGTH * (4.6 - (d.pro?.strength ?? d.avg)) + SHOP * buy.length + ITEM * Math.min(MAX_ITEMS, make.length) + AUGMENT * help - NEEDS * lacks.length + (d.id === leader ? STAY : 0);
    // Lo aprendido de la elite decide el camino; aumentos y requisitos lo corrigen
    const p = odds?.get(d.id) ?? null, rank = p == null ? score : Math.log(p + 1e-6) + AUGMENT * help - NEEDS * lacks.length + (d.id === leader ? SWITCH : 0);
    return { id: d.id, name: d.name, odds: p, tier: d.tier, avg: d.avg, top4: d.top4, traits: d.traits, roll: d.roll, level: d.level, reroll: d.reroll, needs: d.needs || [], units, buy, make, fit, score: rank };
  }).sort((a, b) => (b.id === pinned) - (a.id === pinned) || b.score - a.score).slice(0, max);
}

// Que marcar en cada carta de la tienda: la composicion a la que sirve (0-2), copias que llevas y si completa estrella
// buys: probabilidad de que la elite compre cada carta; con ella, mark y strong son los minimos para marcarla
// keep: ya vas a la primera composicion (o la has fijado), asi que lo que le falta se marca siempre
function cardMarks(shop, owned, comps, buys = null, { mark = 0, strong = 1, keep = false } = {}) {
  return shop.map((id, i) => {
    if (!id) return null;
    const comp = comps.findIndex(c => c.buy.includes(id));
    // La misma carta dos veces en la tienda: la segunda cuenta con la primera
    const got = (owned.get(id) || 0) + shop.slice(0, i).filter(o => o === id).length;
    const up = got % 3 === 2 && got < 9 ? (got === 8 ? 3 : 2) : 0;
    if (buys ? buys[i] < mark && !up && !(keep && comp === 0) : comp < 0 && !(up && got < 3)) return null;
    const need = comp < 0 ? 3 : comps[comp].units.find(u => u.id === id).need;
    return { comp: comp < 0 ? null : comp, got, need, up, ...(buys && { strong: buys[i] >= strong }) };
  });
}

// Deja solo las marcas que caben en el oro sin contradecir el consejo: ahorrando, sin bajar de tramo de interes; al
// subir, sin quedarte sin la experiencia. Primero lo que completa estrella, luego lo de tu composicion.
// open: aun no hay camino, valen los comodines; si lo hay, solo tu composicion, estrellas y lo que la elite compraria seguro
function afford(marks, shop, { gold, act, up, full }, cost, open) {
  if (gold == null || !act || act === 'roll') return marks;
  const spare = gold >= 50 ? gold - 50 : gold % 10;
  let left = act === 'level' ? (full ? gold - up : Math.min(spare, 3)) : spare;
  const value = m => (m.up ? 4 : 0) + (m.comp === 0 ? 2 : 0) + (m.strong ? 1 : 0), keep = new Set();
  for (const { m, i } of marks.map((m, i) => ({ m, i })).filter(({ m }) => m && (open || m.up || m.comp === 0 || m.strong)).sort((a, b) => value(b.m) - value(a.m))) {
    if (cost(shop[i]) <= left) { keep.add(i); left -= cost(shop[i]); }
  }
  return marks.map((m, i) => (keep.has(i) ? m : null));
}

module.exports = { afford, opening, suggest, cardMarks, augmentFit, craftable, closest };
