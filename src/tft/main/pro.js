// Base de partidas de Challenger: tableros finales de los mejores jugadores (paginas publicas de OP.GG).
// De cada jugador solo se guardan sus tableros: ni nombre ni identificador
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { arrays, content } = require('./tiers');
const { log } = require('./log');

const SITE = 'https://op.gg/es/tft/';
const REGIONS = { kr: 80, euw: 60, na: 40 };   // jugadores por region
const PAUSE = 1500;          // ms entre paginas: sin prisa
const EVERY = 72 * 3600 * 1000;
const KEEP = 14 * 24 * 3600 * 1000;   // un parche dura unas dos semanas
const MAX = 15000;

const wait = ms => new Promise(r => setTimeout(r, ms));
const hash = s => crypto.createHash('sha1').update(s).digest('base64url').slice(0, 12);

async function page(url) {
  const res = await fetch(SITE + url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`respuesta ${res.status}`);
  return content(await res.text());
}

const players = text => (arrays(text, 'entries')[0] || []).map(e => ({ region: e.region, name: `${e.gameName}-${e.tagLine}` }));

// Partidas clasificatorias de un perfil: { id, at, patch, set, place, level, round, units: [[id, estrellas, [objetos]]] }
function boards(text) {
  const list = arrays(text, 'matches').find(a => a[0].units && a[0].placement) || [];
  return list.filter(m => m.queueId === 1100 && m.units?.length >= 4).map(m => ({
    id: hash(m.id + m.puuid), at: m.playedAt, patch: m.version, set: m.set, region: m.region, place: m.placement, level: m.level, round: m.lastRound,
    units: m.units.map(u => [u.key, u.star || 1, (u.items || []).map(i => i.key || i.apiName).filter(Boolean)]),
  }));
}

class ProDb {
  constructor(dir) {
    this.file = path.join(dir, 'pro.json');
    this.at = 0;
    this.boards = [];
    try { ({ at: this.at, boards: this.boards } = JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { }
  }

  get due() { return Date.now() - this.at > EVERY; }

  add(rows) {
    const known = new Set(this.boards.map(b => b.id));
    const fresh = rows.filter(r => !known.has(r.id));
    this.boards = [...this.boards, ...fresh].filter(b => Date.now() - b.at < KEEP).sort((a, b) => b.at - a.at).slice(0, MAX);
    return fresh.length;
  }

  save() { try { fs.writeFileSync(this.file, JSON.stringify({ at: this.at, boards: this.boards })); } catch (e) { log(`partidas de Challenger: ${e.message}`); } }

  // Recorre la clasificacion. stop(): true para dejarlo a medias (por ejemplo, si empieza una partida)
  async update({ stop = () => false, regions = REGIONS, progress = () => { } } = {}) {
    let fresh = 0, bad = 0, done = 0;
    for (const [region, count] of Object.entries(regions)) {
      let list = [];
      try { list = players(await page(`leaderboards/ranked?region=${region}`)).slice(0, count); } catch (e) { log(`clasificacion ${region}: ${e.message}`); }
      for (const p of list) {
        if (stop()) { this.save(); return { fresh, done, complete: false }; }
        await wait(PAUSE);
        try { fresh += this.add(boards(await page(`summoners/${region}/${encodeURIComponent(p.name)}`))); done++; bad = 0; } catch { if (++bad >= 5) break; }
        if (done % 20 === 0) this.save();
        progress(done, this.boards.length);
      }
    }
    if (done) this.at = Date.now();
    this.save();
    log(`partidas de Challenger: ${fresh} nuevas de ${done} jugadores, ${this.boards.length} en total`);
    return { fresh, done, complete: true };
  }
}

module.exports = { ProDb, boards, players };
