// Diario de la partida (opcional, apagado por defecto): lo que se lee y lo que se aconseja, un archivo de texto por dia.
// Sirve para revisar despues los consejos. Se queda en este equipo y no lleva nombres de jugadores
const fs = require('fs');
const path = require('path');
const { log } = require('./log');

const KEEP = 14;   // dias que se guardan
const WAYS = { open: 'abierto', lean: 'apunta', set: 'decidido' };
const NAME = /^\d{4}-\d\d-\d\d\.txt$/;

// Una linea por lectura, o null si no hay nada que contar
function line(s, name) {
  if (!s.playing) return null;
  if (s.offer) return `AUMENTOS ${s.offer.map(ids => ids.map(name).join(' / ') || 'sin reconocer').join(' | ')}`;
  const h = s.hud;
  if (!h || !s.visible) return null;
  const top = s.owned.length ? s.comps[0] : null;
  const shop = s.shop.map((id, i) => (id ? name(id) + (s.marks[i] ? '*' : '') : '-')).join(', ');
  return [
    `${h.stage || '?'} nv${h.level} oro ${h.gold}`,
    `${top ? top.name : 'sin composición'}${s.way ? ` (${WAYS[s.way.state]})` : ''}${s.pinned ? ' [fijada]' : ''}`,
    `consejo: ${s.plan?.tip || '-'}`,
    `tienda: ${shop}`,
    `fichas: ${s.owned.map(o => `${name(o.id)} ${o.n}`).join(', ') || '-'}`,
    ...(s.picked.length ? [`aumentos: ${s.picked.map(name).join(', ')}`] : []),
  ].join(' | ');
}

class Journal {
  constructor(dir, name) { this.dir = path.join(dir, 'diario'); this.name = name; this.last = null; }

  add(state, now = new Date()) {
    try {
      const text = line(state, this.name);
      if (!text || text === this.last) return;
      this.last = text;
      const p = n => String(n).padStart(2, '0'), day = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.txt`;
      if (day !== this.day) {
        fs.mkdirSync(this.dir, { recursive: true });
        for (const f of fs.readdirSync(this.dir).filter(f => NAME.test(f) && f !== day).sort().slice(0, -(KEEP - 1))) fs.unlinkSync(path.join(this.dir, f));
        this.day = day;
      }
      fs.appendFileSync(path.join(this.dir, day), `${now.toTimeString().slice(0, 8)} ${text}\n`, 'utf8');
    } catch (e) { if (!this.failed) { this.failed = true; log(`diario: ${e.message}`); } }
  }
}

module.exports = { Journal, line };
