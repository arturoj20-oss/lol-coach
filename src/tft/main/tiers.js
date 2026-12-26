// Tier lists y datos del parche, de las paginas publicas de OP.GG (los datos van dentro de la pagina):
//   aumentos: tier de OP.GG (sin porcentajes)   objetos y campeones: tier propio segun el puesto medio
const fs = require('fs');
const path = require('path');
const { log } = require('./log');

const PAGE = 'https://op.gg/es/tft/meta-trends/';
const TTL = 3 * 3600 * 1000;
const MIN_SHARE = 0.02;   // partidas minimas frente al mas usado de su grupo para darle tier
const CUTS = [['S', 0.12], ['A', 0.35], ['B', 0.7], ['C', 1]];

// Listas "key":[{...}] que hay en el contenido de la pagina
function arrays(text, key) {
  const out = [], mark = `"${key}":[{`;
  for (let i = text.indexOf(mark); i >= 0; i = text.indexOf(mark, i + mark.length)) {
    const from = i + mark.length - 2;
    let depth = 0, quoted = false, j = from;
    for (; j < text.length; j++) {
      const c = text[j];
      if (quoted) { if (c === '\\') j++; else if (c === '"') quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === '[') depth++;
      else if (c === ']' && !--depth) break;
    }
    try { out.push(JSON.parse(text.slice(from, j + 1))); } catch { }
  }
  return out;
}

// Contenido de la pagina: trozos self.__next_f.push([1,"..."])
const content = html => [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map(m => JSON.parse(m[1])).join('');

// Tier por posicion dentro de su grupo (los radiantes siempre ganarian a los normales, y los de coste 5 a los de 1)
function rank(rows, group) {
  const groups = new Map();
  for (const r of rows) { const g = group(r); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); }
  for (const list of groups.values()) {
    const top = Math.max(...list.map(r => r.games));
    const good = list.filter(r => r.games >= top * MIN_SHARE).sort((a, b) => a.avg - b.avg);
    good.forEach((r, i) => { r.tier = CUTS.find(([, cut]) => (i + 0.5) / good.length <= cut)[0]; });
  }
  return rows;
}

const stats = x => ({ avg: x.avgPlacement, top4: x.top4Rate, win: x.winRate, games: x.totalCount });

const PARSE = {
  augments(text) {
    const all = arrays(text, 'augments');
    const meta = all.find(a => a[0].name && a[0].tier), tiers = all.find(a => 'opTier' in a[0]);
    const tier = new Map(tiers.map(t => [t.key, t.opTier || '']));
    return meta.map(a => ({ id: a.key, name: a.name, desc: a.description || '', rarity: a.tier, image: a.imageUrl, tier: tier.get(a.key) || '' }));
  },
  item(text) {
    const all = arrays(text, 'items');
    const meta = all.find(a => a[0].category && a[0].name), rows = all.find(a => a[0].avgPlacement != null);
    const by = new Map(rows.map(r => [r.key, r]));
    return rank(meta.filter(m => by.has(m.key)).map(m => ({
      id: m.key, name: m.name, category: m.category, from: m.compositions || [], tier: '', ...stats(by.get(m.key)),
      users: (by.get(m.key).champions || []).slice(0, 4).map(c => c.key),
    })), r => r.category);
  },
  synergy(text) {
    const by = new Map();
    // Cada rasgo con cada numero de fichas; si se repite, el que tiene mas partidas
    for (const m of text.matchAll(/"traitId":"(\w+)","count":(\d+),"style":(\d+)[^{}]*?("totalCount":[^{}]*)\}/g)) {
      if (/UniqueTrait|IndieTrait/.test(m[1])) continue;
      const row = { id: m[1], count: Number(m[2]), style: Number(m[3]), tier: '', ...stats(JSON.parse(`{${m[4]}}`)) };
      const key = `${row.id}:${row.count}`;
      if (!(by.get(key)?.games > row.games)) by.set(key, row);
    }
    return rank([...by.values()], () => 0);
  },
  // Como se juega cada composicion: nivel en el que se busca, nivel final, dificultad y lo que necesita
  comps(text) {
    return [...text.matchAll(/"id":"([0-9a-f]{32})","labDeckId"[\s\S]*?"strategyLevel":(\d+),"level":(\d+),"isReroll":(true|false),"difficulty":(\d),"requirementBadges":(\[\]|\[\{[\s\S]*?\}\]),"units"/g)]
      .map(m => ({ id: m[1], roll: Number(m[2]), level: Number(m[3]), reroll: m[4] === 'true', difficulty: Number(m[5]), needs: JSON.parse(m[6]).map(n => ({ type: n.type, id: n.key, name: n.name })) }));
  },
  champion(text) {
    const all = arrays(text, 'champions');
    const meta = all.find(a => a[0].name && a[0].cost && a.length > 50), rows = all.find(a => a[0].avgPlacement != null && a.length > 50);
    const cost = new Map(meta.map(m => [m.key, m.cost]));
    return rank(rows.filter(r => cost.has(r.key)).map(r => ({ id: r.key, cost: cost.get(r.key), tier: '', ...stats(r) })), r => r.cost);
  },
};

const plain = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Campeones y rasgos que nombra cada aumento: [{ id, name }] -> lista de ids
function mentions(text, names) {
  const t = ` ${plain(text).replace(/[^a-z0-9/'&]+/g, ' ')} `;
  return names.filter(n => n.name.length > 1 && t.includes(` ${plain(n.name).replace(/[^a-z0-9/'&]+/g, ' ').trim()} `)).map(n => n.id);
}

class Tiers {
  constructor(dir) {
    this.dir = path.join(dir, 'cache', 'tft');
    fs.mkdirSync(this.dir, { recursive: true });
    Object.assign(this, { augments: [], items: [], champions: [], traits: [], comps: [] });
  }

  async load() {
    [this.augments, this.items, this.champions, this.traits, this.comps] = await Promise.all(['augments', 'item', 'champion', 'synergy', 'comps'].map(p => this.page(p)));
  }

  // Une lo descargado con los datos del juego: nivel de cada composicion y rasgos o campeones de cada aumento
  link(data) {
    const extra = new Map(this.comps.map(c => [c.id, c]));
    for (const d of data.decks) { const x = extra.get(d.id); if (x) Object.assign(d, { roll: x.roll, level: x.level, reroll: x.reroll, difficulty: x.difficulty, needs: x.needs }); }
    // Algunos aumentos tienen otro id en OP.GG que en el juego: se unen por el archivo del icono y, si no, por el nombre
    const known = new Set(this.augments.map(a => a.id));
    for (const g of data.augments.values()) {
      if (known.has(g.id)) continue;
      const loose = this.augments.filter(a => !data.augments.has(a.id));
      const same = loose.filter(a => String(a.image).split('/').pop().split('?')[0] === `${g.id}.png`), named = loose.filter(a => a.name === g.name);
      const row = same[0] || (named.length === 1 ? named[0] : null);
      if (row) row.id = g.id;
    }
    const champs = [...data.champions.values()], traits = [...data.traits.values()].filter(t => !/UniqueTrait|IndieTrait/.test(t.id));
    for (const a of this.augments) {
      const text = `${a.name}. ${a.desc} ${data.augments.get(a.id)?.desc || ''}`;
      a.units = mentions(text, champs);
      a.traits = mentions(text, traits);
    }
  }

  // Si OP.GG falla o cambia la pagina, valen los ultimos datos guardados
  async page(name) {
    const file = path.join(this.dir, `tier-${name}.json`);
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { }
    if (saved && Date.now() - saved.at < TTL) return saved.rows;
    try {
      const res = await fetch(PAGE + name, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(25000) });
      if (!res.ok) throw new Error(`respuesta ${res.status}`);
      const rows = PARSE[name](content(await res.text()));
      if (rows.length < 20) throw new Error('faltan datos en la página');
      fs.writeFileSync(file, JSON.stringify({ at: Date.now(), rows }));
      return rows;
    } catch (e) {
      log(`tier list (${name}): ${e.message}${saved ? '; se usa la guardada' : ''}`);
      return saved?.rows || [];
    }
  }
}

module.exports = { Tiers, rank, mentions, arrays, content };
