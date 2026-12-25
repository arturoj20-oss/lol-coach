// Composiciones que mejor encajan con tus fichas y tu tienda. Sin red
const FIT = 3, STRENGTH = 0.8, SHOP = 0.35;
const copies = stars => 3 ** (Math.max(1, stars) - 1);

// decks: [{ id, name, tier, avg, top4, units: [{ id, stars, core, items }] }]; owned: Map(id -> copias)
// shop: [id|null]; cost: id -> coste. Devuelve las mejores, de mas a menos
function suggest({ decks, owned, shop = [], cost = () => 1, max = 3 }) {
  const visible = shop.filter(Boolean);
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
    const score = FIT * (fit + reuse * 0.5) + STRENGTH * (4.6 - d.avg) + SHOP * buy.length;
    return { id: d.id, name: d.name, tier: d.tier, avg: d.avg, top4: d.top4, traits: d.traits, units, buy, fit, score };
  }).sort((a, b) => b.score - a.score).slice(0, max);
}

module.exports = { suggest };
