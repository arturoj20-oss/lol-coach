// Entrena lo de adaptarse a las fichas (src/tft/main/flex.js) con las partidas leidas por tools/tft/vod.js y lo mide con
// grabaciones que no ha visto: node tools/tft/flex.js <carpeta de datos> <carpeta con los .json>...
// Guarda solo pesos en <carpeta de datos>/pro/flex.json. Sin nombres ni partidas
const fs = require('fs');
const path = require('path');
const { TftData } = require('../../src/tft/main/data');
const { Tiers } = require('../../src/tft/main/tiers');
const { Insight } = require('../../src/tft/main/insight');
const { suggest } = require('../../src/tft/main/advisor');
const { roundIndex } = require('../../src/tft/main/tracker');
const { synergy, cardFeatures, routeRows, learn, choose, soft, dot, sigmoid, shopsOf } = require('../../src/tft/main/flex');

const [dir, ...dirs] = process.argv.slice(2);
const FOLDS = 6, MARK = 0.3, STRONG = 0.5;
const pct = (a, f) => (a.length ? `${Math.round(a.filter(f).length / a.length * 100)} % de ${a.length}` : '-');

// Composicion con la que acaba la partida, por las fichas compradas; [] si no esta clara
function ended(decks, owned) {
  const sc = decks.map(d => d.units.reduce((n, u) => { const k = Math.min(3, owned.get(u.id) || 0); return n + (k ? 0.5 + k / 6 + (u.core ? 0.5 : 0) : 0); }, 0));
  const top = Math.max(...sc), good = sc.flatMap((x, i) => (x >= top - 0.5 ? [i] : []));
  return top >= 4 && good.length <= 5 ? good : [];
}

(async () => {
  const data = new TftData(dir), tiers = new Tiers(dir), insight = new Insight(dir);
  await data.load();
  await Promise.all([data.loadDecks(), tiers.load()]);
  tiers.link(data); insight.link(data.decks);
  const { decks } = data, cost = id => data.champions.get(id)?.cost || 1, syn = synergy(insight.db.boards);
  const cards = [], routes = [];
  let games = 0;
  for (const f of dirs.flatMap(d => fs.readdirSync(d).filter(n => n.endsWith('.json')).map(n => path.join(d, n)))) {
    for (const g of shopsOf(JSON.parse(fs.readFileSync(f, 'utf8')).rows, id => data.champions.get(id)?.cost ?? null)) {
      games++;
      const y = roundIndex(g.last.stage) >= roundIndex('5-1') ? ended(decks, g.owned) : [];
      const at = new Map(), done = new Set();
      let prev = new Map(), leader = null;
      for (const s of g.shops) {
        const { hud, owned } = s, round = roundIndex(hud.stage), shop = s.ids.filter(Boolean);
        for (const [id, n] of owned) if (n > (prev.get(id) || 0)) at.set(id, round);
        prev = owned;
        const ctx = { hud, owned, shop: s.ids, cost, age: id => round - (at.get(id) ?? round) };
        const comps = suggest({ ...ctx, decks, leader, level: hud.level });
        leader = comps[0].id;
        for (const id of new Set(shop)) if (cost(id) <= hud.gold) cards.push({ f, y: s.bought.has(id) ? 1 : 0, x: cardFeatures(id, { hud, owned, shop, comps, cost, syn }) });
        if (!y.length || !owned.size || done.has(hud.stage)) continue;
        done.add(hud.stage);
        routes.push({ f, y, stage: hud.stage, rules: decks.findIndex(d => d.id === leader), xs: routeRows(decks, ctx, syn) });
      }
    }
  }
  const files = [...new Set(cards.map(c => c.f))];
  for (let k = 0; k < FOLDS; k++) {
    const out = new Set(files.filter((_, i) => i % FOLDS === k)), a = learn(cards.filter(c => !out.has(c.f))), b = choose(routes.filter(r => !out.has(r.f)));
    for (const c of cards) if (out.has(c.f)) c.p = sigmoid(dot(a, c.x));
    for (const r of routes) if (out.has(r.f)) { r.p = soft(r.xs.map(x => dot(b, x))); r.order = r.p.map((_, i) => i).sort((m, n) => r.p[n] - r.p[m]); }
  }
  const marked = cards.filter(c => c.p >= MARK), bought = cards.filter(c => c.y);
  console.log(`${games} partidas, ${cards.length} cartas, ${bought.length} compradas`);
  console.log(`marcadas: compran el ${pct(marked, c => c.y)}; de lo que compran, marcada el ${pct(bought, c => c.p >= MARK)}; claras: ${pct(cards.filter(c => c.p >= STRONG), c => c.y)}`);
  for (const [a, b] of [['2-1', '2-7'], ['3-1', '3-7'], ['4-1', '4-3'], ['4-5', '4-7'], ['5-1', '5-3'], ['5-5', '7-7']]) {
    const l = routes.filter(r => r.stage >= a && r.stage <= b);
    console.log(`${a} a ${b}: reglas ${pct(l, r => r.y.includes(r.rules))}, modelo ${pct(l, r => r.y.includes(r.order[0]))}, entre las tres ${pct(l, r => r.order.slice(0, 3).some(i => r.y.includes(i)))}`);
  }
  for (const [a, b] of [[0, 0.15], [0.15, 0.3], [0.3, 0.45], [0.45, 0.6], [0.6, 0.8], [0.8, 1.01]]) { const l = routes.filter(r => r.p[r.order[0]] >= a && r.p[r.order[0]] < b); console.log(`seguridad ${a}-${b}: acierta el ${pct(l, r => r.y.includes(r.order[0]))}`); }
  const short = w => w.map(v => Number(v.toFixed(5)));
  fs.writeFileSync(path.join(dir, 'pro', 'flex.json'), JSON.stringify({ at: Date.now(), games, card: short(learn(cards)), route: short(choose(routes)), mark: MARK, strong: STRONG }));
})();
