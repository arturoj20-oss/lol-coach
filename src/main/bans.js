// Mejor baneo para la seleccion actual. Para cada campeon X y linea:
//   (probabilidad de que lo elija el rival en esa linea) x (cuanto baja tu % de victorias si sale)
// La bajada sale de los enfrentamientos de tu campeon (U.GG y tu historial) y de los aliados que ya
// tienen campeon; en las lineas sin campeon, de lo fuerte que esta X en general (OP.GG).
const opgg = require('./opgg');
const ugg = require('./ugg');
const { log } = require('./log');
const { ROLE_NAMES } = require('./util');

const ROLES = ['top', 'jungle', 'mid', 'adc', 'support'];
const PRIOR = 300;           // partidas virtuales a tu media: un enfrentamiento con poca muestra pesa poco
const PERSONAL_PRIOR = 30;   // lo mismo para tu historial, sobre el % de U.GG
const ALLY_WEIGHT = 0.5;     // el campeon de un aliado aun puede cambiar: medio enfrentamiento, medio general
const SOURCE_WAIT = 6000;    // una fuente lenta no retrasa el resto
const RETRY = 5000;

const pct1 = v => `${(v * 100).toFixed(1).replace('.', ',')} %`;

// Calculo sin red. metas: { rol: [{ id, winRate, pickRate }] } (pickRate: de los dos equipos);
// members: [{ id, role, me, list: { rival: [tus victorias, partidas] }, personal: Map(id -> { games, losses }) }]
function rankBans({ metas, members, name }) {
  const total = new Map();
  const add = (id, value, why) => {
    const t = total.get(id) || total.set(id, { id, score: 0, parts: [] }).get(id);
    t.score += value;
    t.parts.push({ value, why });
  };
  for (const role of ROLES) {
    const meta = new Map((metas[role] || []).map(m => [m.id, m]));
    const member = members.find(m => m.role === role && m.list && Object.keys(m.list).length);
    const rows = Object.entries(member?.list || {}).map(([id, [wins, games]]) => ({ id: Number(id), wins, games }));
    const games = rows.reduce((n, r) => n + r.games, 0);
    const avg = games ? rows.reduce((n, r) => n + r.wins, 0) / games : 0.5;
    const byId = new Map(rows.map(r => [r.id, r]));
    const weight = !games ? 0 : member.me ? 1 : ALLY_WEIGHT;
    for (const id of new Set([...meta.keys(), ...byId.keys()])) {
      const m = meta.get(id), r = byId.get(id);
      const chance = m ? m.pickRate / 2 : games ? r.games / games : 0;
      if (!chance) continue;
      const general = m ? m.winRate - 0.5 : 0;
      let drop = 0, wr = null;
      if (weight) {
        wr = ((r?.wins || 0) + PRIOR * avg) / ((r?.games || 0) + PRIOR);
        const p = member.me && member.personal?.get(id);
        if (p) wr = (p.games - p.losses + PERSONAL_PRIOR * wr) / (p.games + PERSONAL_PRIOR);
        drop = avg - wr;
      }
      const seen = `sale en el ${pct1(chance)} de las partidas como ${ROLE_NAMES[role] || role} rival`;
      const own = member?.me && member.personal?.get(id);
      const why = weight && drop > 0 && r?.games
        ? `${name(member.id)} gana el ${pct1(r.wins / r.games)} contra ${name(id)} (su media es ${pct1(avg)}) y ${seen}${own?.losses ? `; tú has perdido ${own.losses} de ${own.games}` : ''}`
        : `${name(id)} gana el ${pct1(0.5 + general)} y ${seen}`;
      add(id, chance * (weight * drop + (1 - weight) * general), why);
    }
  }
  return [...total.values()].filter(t => t.score > 0).sort((a, b) => b.score - a.score)
    .map(t => ({ id: t.id, name: name(t.id), score: t.score, why: t.parts.sort((a, b) => b.value - a.value)[0].why }));
}

class BanAdvisor {
  // personal(id) -> Promise<{ rivals: Map }>; onChange(lista) al llegar datos nuevos
  constructor({ champions, personal, onChange }) {
    Object.assign(this, { champions, personal, onChange });
    this.reset();
  }

  reset() {
    this.key = null;
    this.retryAt = 0;
    this.list = [];
  }

  // Se llama en cada vuelta de la seleccion; solo recalcula si cambia algun campeon o rol.
  // allies: [{ championId, position }] sin ti
  update(me, role, allies = []) {
    const members = [
      ...(me > 0 && ROLES.includes(role) ? [{ id: me, role, me: true }] : []),
      ...allies.filter(a => a.championId > 0 && ROLES.includes(a.position) && a.position !== role).map(a => ({ id: a.championId, role: a.position, me: false })),
    ];
    const key = JSON.stringify(members);
    if (key === this.key && !(this.retryAt && Date.now() > this.retryAt)) return;
    this.key = key;
    this.retryAt = 0;
    this.load(members, key).catch(e => log(`mejor baneo: ${e.message}`));
  }

  async load(members, key) {
    let missing = false;
    const soon = (p, what) => {
      let timer;
      return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(new Error('tarda demasiado')), SOURCE_WAIT); })])
        .catch(e => { missing = true; log(`mejor baneo, ${what}: ${e.message}`); return null; })
        .finally(() => clearTimeout(timer));
    };
    const [metaRows, lists] = await Promise.all([
      Promise.all(ROLES.map(r => soon(opgg.laneMeta(r), `OP.GG ${r}`))),
      Promise.all(members.map(m => soon(ugg.matchups(m.id), `U.GG ${this.champions.name(m.id)}`))),
    ]);
    if (this.key !== key) return;
    const metas = Object.fromEntries(ROLES.map((r, i) => [r, (metaRows[i] || [])
      .map(m => ({ id: this.champions.idFromEnglish(m.champion), winRate: m.win_rate, pickRate: m.pick_rate }))
      .filter(m => m.id && m.winRate > 0 && m.pickRate > 0)]));
    members.forEach((m, i) => { m.list = lists[i]?.roles[m.role]; });
    if (missing) this.retryAt = Date.now() + RETRY;
    this.publish(metas, members);
    // Tu historial puede tardar: se suma cuando llega
    const me = members.find(m => m.me);
    const mine = me && await Promise.resolve(this.personal(me.id)).catch(() => null);
    if (this.key !== key || !mine?.rivals?.size) return;
    me.personal = mine.rivals;
    this.publish(metas, members);
  }

  publish(metas, members) {
    const list = rankBans({ metas, members, name: id => this.champions.name(id) || String(id) }).filter(b => this.champions.get(b.id));
    if (!list.length) return;   // sin datos vale mas la lista anterior
    this.list = list;
    this.onChange(list);
  }
}

module.exports = { BanAdvisor, rankBans };
