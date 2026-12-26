// Datos del set actual: campeones, objetos y rasgos de Data Dragon (es_ES) y composiciones de OP.GG
const fs = require('fs');
const path = require('path');
const { callTool } = require('./opgg');
const { log } = require('./log');

const DD = 'https://ddragon.leagueoflegends.com';
const LANG = 'es_ES';

const getJson = async url => {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Data Dragon: ${res.status}`);
  return res.json();
};

class TftData {
  constructor(dir) {
    this.dir = path.join(dir, 'cache', 'tft');
    fs.mkdirSync(this.dir, { recursive: true });
    this.champions = new Map();   // id -> { id, name, cost, icon, splash }
    this.items = new Map();
    this.traits = new Map();
    this.augments = new Map();
    this.decks = [];
  }

  async load() {
    const file = path.join(this.dir, 'set.json');
    let set;
    try {
      const [version] = await getJson(`${DD}/api/versions.json`);
      const saved = this.saved(file);
      if (saved?.version === version && saved.augments) set = saved;
      else {
        const [champion, item, trait, augments] = await Promise.all(['champion', 'item', 'trait', 'augments']
          .map(k => getJson(`${DD}/cdn/${version}/data/${LANG}/tft-${k}.json`).then(j => Object.values(j.data))));
        set = { version, champion, item, trait, augments };
        fs.writeFileSync(file, JSON.stringify(set));
      }
    } catch (e) {
      set = this.saved(file);
      if (!set) throw e;
      log(`datos: ${e.message}; se usan los guardados`);
    }
    const img = (kind, name) => `${DD}/cdn/${set.version}/img/tft-${kind}/${encodeURIComponent(name)}`;
    this.version = set.version;
    this.champions = new Map(set.champion.map(c => [c.id, { id: c.id, name: c.name, cost: c.cost, icon: img('champion', c.image.icon || c.image.full), splash: img('champion', c.image.full) }]));
    this.items = new Map(set.item.map(i => [i.id, { id: i.id, name: i.name, icon: img('item', i.image.full) }]));
    this.augments = new Map((set.augments || []).map(a => [a.id, { id: a.id, name: a.name, desc: a.description, icon: img('augment', a.image.full) }]));
    this.traits = new Map(set.trait.map(t => [t.id, { id: t.id, name: t.name, icon: img('trait', t.image.full) }]));
  }

  saved(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

  async loadDecks() {
    const res = await callTool('tft_list_meta_decks', { lang: LANG });
    this.decks = (res.data || []).map(d => ({
      id: d.id, name: Object.values(d.name || {})[0] || 'Composición', tier: d.stat?.opTier || '',
      avg: d.stat?.label?.avgPlacement ?? 4.5, top4: d.stat?.label?.top4Rate ?? null, win: d.stat?.label?.winRate ?? null, games: d.stat?.label?.compsCount ?? 0,
      units: (d.units || []).map(u => ({ id: u.key, stars: u.tier || 1, core: !!u.isCore, items: u.items || [] })),
      traits: Object.entries(d.traits || {}).filter(([id]) => !/UniqueTrait|IndieTrait/.test(id)).map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n),
    }));
  }

  // Imagenes para reconocer la tienda y los aumentos, guardadas en disco por version: [{ id, file }]
  splashes() { return this.images('splash', [...this.champions.values()].filter(c => c.cost <= 5).map(c => ({ id: c.id, url: c.splash }))); }
  augmentIcons() { return this.images('augment', [...this.augments.values()].map(a => ({ id: a.id, url: a.icon }))); }

  itemIcons() { return this.images('item', [...this.items.values()].map(i => ({ id: i.id, url: i.icon }))); }

  async images(kind, queue) {
    const dir = path.join(this.dir, `${kind}-${this.version}`);
    fs.mkdirSync(dir, { recursive: true });
    const out = [];
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let c; (c = queue.shift());) {
        const file = path.join(dir, `${c.id}.png`);
        try {
          if (!fs.existsSync(file)) {
            const res = await fetch(c.url, { signal: AbortSignal.timeout(20000) });
            if (!res.ok) throw new Error(String(res.status));
            fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
          }
          out.push({ id: c.id, file });
        } catch (e) { log(`imagen de ${c.id}: ${e.message}`); }
      }
    }));
    return out;
  }
}

module.exports = { TftData };
