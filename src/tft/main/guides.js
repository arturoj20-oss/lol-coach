// Guias de composiciones de jugadores de Challenger (paginas publicas de OP.GG): que hacer y por que en cada fase
const fs = require('fs');
const path = require('path');
const { arrays, content } = require('./tiers');
const { log } = require('./log');

const URL = 'https://op.gg/es/tft/challenger-picks';
const PAUSE = 1500;
const EVERY = 96 * 3600 * 1000;

const wait = ms => new Promise(r => setTimeout(r, ms));
async function get(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { 'User-Agent': 'Mozilla/5.0', ...options.headers }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`respuesta ${res.status}`);
  return res.text();
}

// La pagina trae el detalle de una guia; las demas las pide con una accion cuyo identificador va en sus scripts
async function detailAction(html) {
  const scripts = [...new Set([...html.matchAll(/(?:https:\/\/[^"'\\ ]+)?\/_next\/static\/[^"'\\ ]+\.js/g)].map(m => m[0]))];
  for (const s of scripts) {
    const js = await get(s.startsWith('http') ? s : `https://op.gg${s}`).catch(() => '');
    const id = /"([0-9a-f]{40,44})"[^"]*"getTftTierListCompDetailAction"/.exec(js)?.[1];
    if (id) return id;
  }
  throw new Error('la pagina ha cambiado');
}

// Objeto que hay detras de "nombre": en el texto de la pagina
function object(text, name) {
  const at = text.indexOf(`"${name}":{`);
  if (at < 0) return null;
  let i = text.indexOf('{', at), depth = 0, str = false;
  for (const from = i; i < text.length; i++) {
    const c = text[i];
    if (str) { if (c === '\\') i++; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === '{') depth++;
    else if (c === '}' && !--depth) { try { return JSON.parse(text.slice(from, i + 1)); } catch { return null; } }
  }
  return null;
}

// { id, title, units: [ids], key, early, mid, late, augments: ['Objetos', ...], starts: [{ 4: [ids], 5: [ids], ... }] }
function guide(text) {
  const c = object(text, 'comp'), s = c?.deck_detail_sections;
  if (!s) return null;
  const units = [...new Set((c.board || []).map(u => u.champion?.apiName).filter(Boolean))];
  // Tableros recomendados por nivel, uno por cada forma de empezar
  const starts = (c.buildup || []).map(b => Object.fromEntries(Object.entries(b.boards || {}).map(([n, l]) => [n, [...new Set((l || []).map(u => u.champion?.apiName).filter(Boolean))]]).filter(([, l]) => l.length))).filter(b => Object.keys(b).length);
  return { id: c.id, title: c.title, units, carry: (c.board || []).filter(u => u.carry).map(u => u.champion?.apiName).filter(Boolean), key: s.key || '', early: s.early || '', mid: s.mid || '', late: s.late || '', augments: c.augment_priority || [], starts };
}

class Guides {
  constructor(dir) {
    this.file = path.join(dir, 'guides.json');
    this.at = 0;
    this.list = [];
    try { ({ at: this.at, list: this.list } = JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { }
  }

  get due() { return Date.now() - this.at > EVERY; }

  async update({ stop = () => false } = {}) {
    const html = await get(URL), first = content(html);
    const revision = /"revision":"([^"]+)"/.exec(first)?.[1], action = await detailAction(html);
    const ids = [...new Set(arrays(first, 'comps').flat().filter(c => c.title && c.id).map(c => c.id))];
    const list = [];
    let bad = 0;
    for (const id of ids) {
      if (stop() || bad >= 4) return false;
      await wait(PAUSE);
      try { const g = guide(await get(URL, { method: 'POST', headers: { 'next-action': action, 'content-type': 'text/plain;charset=UTF-8', accept: 'text/x-component' }, body: JSON.stringify(['es', id, revision]) })); if (g?.id === id && g.units.length) list.push(g); } catch { bad++; }
    }
    if (!list.length) return false;
    this.list = list;
    this.at = Date.now();
    fs.writeFileSync(this.file, JSON.stringify({ at: this.at, list }));
    log(`guias de Challenger: ${list.length} de ${ids.length}`);
    return true;
  }

  // Guia de la composicion: la que comparte mas fichas, si son casi todas
  match(deck) {
    const ids = new Set(deck.units.map(u => u.id)), core = deck.units.filter(u => u.core).map(u => u.id);
    const best = this.list.map(g => {
      const same = g.units.filter(id => ids.has(id)).length;
      return { g, fit: same / Math.max(1, new Set([...g.units, ...ids]).size) + (core.some(id => g.carry.includes(id)) ? 0.15 : 0) };
    }).sort((a, b) => b.fit - a.fit)[0];
    return best && best.fit >= 0.5 ? best.g : null;
  }
}

const phase = stage => { const n = Number(String(stage || '2')[0]); return n <= 2 ? 'early' : n <= 4 ? 'mid' : 'late'; };

module.exports = { Guides, guide, phase };
