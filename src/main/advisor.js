// Composiciones que mejor encajan con tus fichas, tu tienda y tus componentes. Sin red
const FIT = 3, STRENGTH = 0.8, SHOP = 0.35, ITEM = 0.3, MAX_ITEMS = 3;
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

// decks: [{ id, name, tier, avg, top4, units: [{ id, stars, core, items }] }]; owned: Map(id -> copias)
// shop: [id|null]; crafts: ids de objetos que puedes fabricar; cost: id -> coste. Devuelve las mejores, de mas a menos
function suggest({ decks, owned, shop = [], crafts = [], cost = () => 1, max = 3 }) {
  const visible = shop.filter(Boolean), can = new Set(crafts);
  const total = [...owned.entries()].reduce((n, [id, k]) => n + k * cost(id), 0);
  return decks.map(d => {
    let have = 0, all = 0, used = 0;
    const units = d.units.map(u => {
      const need = copies(u.stars), got = Math.min(need, owned.get(u.id) || 0);
      const w = u.core ? 2 : 1;
      // Tener ya una copia vale mas que la tercera: la ficha se puede jugar
      have += w * (got ? 0.5 + 0.5 * got / need : 0);
      all += w;
      used += got * cost(u.id);
      return { ...u, need, got };
    });
    const wanted = new Set(units.filter(u => u.got < u.need).map(u => u.id));
    const buy = [...new Set(visible.filter(id => wanted.has(id)))];
    const fit = all ? have / all : 0;
    // Parte de lo que llevas invertido que aprovecha la composicion
    const reuse = total ? used / total : 0;
    const make = [...new Set(d.units.flatMap(u => u.items))].filter(i => can.has(i));
    const score = FIT * (fit + reuse * 0.5) + STRENGTH * (4.6 - d.avg) + SHOP * buy.length + ITEM * Math.min(MAX_ITEMS, make.length);
    return { id: d.id, name: d.name, tier: d.tier, avg: d.avg, top4: d.top4, traits: d.traits, units, buy, make, fit, score };
  }).sort((a, b) => b.score - a.score).slice(0, max);
}

module.exports = { suggest, craftable, closest };
