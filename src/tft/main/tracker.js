// Fichas que tienes, deducidas de la tienda: una carta que desaparece mientras el resto sigue igual es una
// compra, y el oro que baja lo confirma. Lo que no pasa por la tienda (carrusel, orbes, ventas) se corrige a mano
const roundIndex = stage => { const m = /^(\d)-(\d)$/.exec(stage || ''); return m ? Number(m[1]) * 7 + Number(m[2]) : null; };

// Al arrastrar una ficha, el cartel de «Vender» tapa la tienda y se lee como dos cartas iguales a la derecha
const selling = (slots, prev) => !slots[0] && !slots[1] && !slots[2] && slots[3] && slots[3] === slots[4] && !(prev?.[3] === slots[3] && prev?.[4] === slots[4]);

// Fichas en las que se juntan n copias: [copias de cada una]
const bodies = n => { const out = []; for (const k of [9, 3, 1]) for (; n >= k; n -= k) out.push(k); return out; };
// Lo que da el juego al vender una ficha de k copias
const worth = (cost, k) => (k === 1 || cost === 1 ? cost * k : cost * k - 1);
const BENCH = 9;

class Tracker {
  // cost: id -> coste en oro (para cuadrar las compras con lo que baja el oro)
  constructor(cost = () => null) { this.cost = cost; this.reset(); }

  reset() {
    this.owned = new Map();   // id -> copias
    this.bought = new Map();  // id -> ronda de la ultima compra
    this.parts = new Map();   // componentes de objeto: id -> cantidad
    this.shop = null;         // ultima tienda leida (5 ids o null)
    this.gone = [];           // [{ slot, id, seen, counted, gold }] huecos que se acaban de vaciar
    this.gold = null;
    this.stage = null;
    this.level = null;
    this.keep = new Set();    // fichas de la composicion que sigues: no se dan por vendidas
  }

  // Las que sobran, primero las que hace mas que no compras
  spare() { return [...this.owned.keys()].filter(id => !this.keep.has(id)).sort((a, b) => this.age(b) - this.age(a)); }

  count() { return [...this.owned.values()].reduce((n, c) => n + bodies(c).length, 0); }

  // Ha subido el oro en la misma ronda: ficha de las que sobran que se vende justo por eso. Con menos fichas que
  // nivel no se quita ninguna: el tablero suele estar lleno, y ese oro vendra de otra cosa
  sold(gain) {
    if (this.count() <= (this.level || 0)) return false;
    for (const id of this.spare()) for (const k of bodies(this.owned.get(id))) if (worth(this.cost(id) ?? 0, k) === gain) { this.add(id, -k); return true; }
    return false;
  }

  // No caben mas fichas que el nivel y el banquillo: si salen mas, las mas antiguas se vendieron sin verlo
  fit() {
    if (!this.level) return false;
    let over = this.count() - this.level - BENCH, cut = false;
    for (const id of this.spare()) for (const k of bodies(this.owned.get(id)).reverse()) if (over > 0) { this.add(id, -k); over--; cut = true; }
    return cut;
  }

  add(id, n = 1, map = this.owned) {
    const total = Math.max(0, (map.get(id) || 0) + n);
    if (total) map.set(id, total); else map.delete(id);
    if (map === this.owned && n > 0) this.bought.set(id, roundIndex(this.stage));
  }

  // Rondas desde la ultima compra de esa ficha
  age(id) {
    const at = this.bought.get(id), now = roundIndex(this.stage);
    return at == null || now == null ? 0 : now - at;
  }

  // slots: 5 ids o null; hud: { gold, stage } de la misma captura, si se ha leido. Devuelve true si cambia algo
  update(slots, hud = null) {
    if (selling(slots, this.shop)) slots = [null, null, null, null, null];
    if (hud?.level) this.level = hud.level;
    const gain = hud && this.gold != null && hud.stage === this.stage ? hud.gold - this.gold : 0;
    const changed = this.read(slots, hud), sold = gain > 0 && this.sold(gain);
    return this.fit() || changed || sold;
  }

  read(slots, hud) {
    const prev = this.shop, before = this.gold, sameRound = !hud?.stage || hud.stage === this.stage;
    this.shop = slots;
    if (hud) { this.gold = hud.gold; if (hud.stage) this.stage = hud.stage; }
    if (!prev) return true;
    const changed = slots.some((id, i) => id !== prev[i]);
    // Una carta distinta en algun hueco: tienda nueva
    const base = slots.map((id, i) => prev[i] || this.gone.find(g => g.slot === i)?.id || null);
    if (slots.some((id, i) => id && id !== base[i])) {
      this.settle(slots, prev, sameRound && hud && before != null ? before - hud.gold : null);
      this.gone = [];
      return true;
    }
    // Ha vuelto la misma carta: solo estaba tapada
    for (const g of [...this.gone]) {
      if (slots[g.slot] !== g.id) continue;
      if (g.counted) this.add(g.id, -1);
      this.gone.splice(this.gone.indexOf(g), 1);
    }
    slots.forEach((id, i) => { if (!id && prev[i]) this.gone.push({ slot: i, id: prev[i], seen: 0, counted: false, gold: before, stage: this.stage }); });
    // Toda la tienda tapada (carrusel, menus): no se sabe nada
    if (!slots.some(Boolean) && !hud) return changed;
    let bought = false;
    for (const g of this.gone) if (!g.counted && ++g.seen >= 2 && this.paid(g)) { g.counted = true; this.add(g.id); bought = true; }
    return changed || bought;
  }

  // El oro ha bajado al menos lo que cuesta (si se sabe): si no, la carta solo esta tapada
  paid(g) {
    const cost = this.cost(g.id);
    if (cost == null || g.gold == null || this.gold == null || g.stage !== this.stage) return true;
    const same = this.gone.filter(o => o.gold === g.gold && (o.counted || o === g)).reduce((n, o) => n + (this.cost(o.id) || 0), 0);
    return g.gold - this.gold >= same;
  }

  // Al salir una tienda nueva, lo que se vacio justo antes cuenta. drop: oro gastado desde la lectura anterior
  settle(slots, prev, drop) {
    if (!prev.some(Boolean)) return;
    for (const g of this.gone) if (!g.counted && g.seen && this.paid(g)) this.add(g.id);
    // Compra y renovacion entre dos lecturas: lo gastado menos los 2 de renovar solo cuadra con una carta
    if (drop == null || drop <= 2) return;
    const fits = [...new Set(prev.filter(id => id && this.cost(id) === drop - 2))];
    if (fits.length === 1) this.add(fits[0]);
  }
}

const LOST = 120;   // lecturas (un minuto) que se aguanta el oro anterior

// Filtra las lecturas sueltas malas del marcador
class Board {
  constructor() { this.reset(); }

  reset() { this.now = null; this.pending = null; this.times = 0; this.bagSeen = ''; this.back = 0; }

  // Devuelve { hud, newGame }: hud es la lectura buena de ahora, o null si no se ve o no cuadra con lo anterior
  update(raw) {
    if (!raw) return { hud: null, newGame: false };
    const last = this.now, round = roundIndex(raw.stage), was = roundIndex(last?.stage);
    // Otra partida: la ronda vuelve al principio y se queda ahi. En la fase 1 puede no leerse: entonces lo dice el nivel
    this.back = was != null && (round != null ? round < was - 3 : raw.level <= 3 && last.level >= 6) ? this.back + 1 : 0;
    if (this.back >= 4) { this.reset(); this.now = raw; return { hud: raw, newGame: true }; }
    const odd = last && (raw.level < last.level || raw.level > last.level + 1 || (was != null && round != null && (round < was || round > was + 2)));
    const key = `${raw.level} ${raw.stage}`;
    this.times = this.pending === key ? this.times + 1 : 1;
    this.pending = key;
    if (odd ? this.times < 4 || (round != null && was != null && round < was) : !last && this.times < 2) return { hud: null, newGame: false };
    // La vida baja al perder (y sube poco): un salto raro se ignora hasta verlo cuatro veces, y nunca baja ganando
    const drop = last?.health != null && raw.health < last.health && (raw.streak ?? last.streak) > 0 && round === was;
    const early = last?.health == null && round != null && round < 21 && raw.health < 40;
    if (raw.health != null && (drop || early || raw.health === 0)) raw = { ...raw, health: null };
    const jump = last?.health != null && raw.health != null && (raw.health > last.health + 5 || raw.health < last.health - 35);
    const health = raw.health == null || (jump && !(this.healthSeen === raw.health && ++this.healthTimes >= 4)) ? last?.health ?? raw.health ?? null : raw.health;
    if (this.healthSeen !== raw.health) this.healthTimes = 1;
    this.healthSeen = raw.health;
    // En el mismo nivel la experiencia no baja, y un salto raro de oro tiene que verse dos veces
    const xp = last?.level === raw.level && last.xp != null && (raw.xp == null || raw.xp < last.xp) ? last.xp : raw.xp;
    // A veces se pierde la primera cifra (79 -> 7): nadie gasta tanto de golpe sin subir experiencia
    const lost = last && raw.gold < 10 && last.gold >= 25 && raw.level === last.level && xp === last.xp && (this.lost = (this.lost || 0) + 1) <= LOST;
    if (!lost) this.lost = 0;
    const leap = lost || (last && (raw.gold > last.gold + 20 || raw.gold < last.gold - 30) && this.goldSeen !== raw.gold);
    this.goldSeen = raw.gold;
    const bag = raw.bag.join();
    const hud = { ...raw, health, gold: leap ? last.gold : raw.gold, xp, streak: raw.streak ?? last?.streak ?? null, stage: raw.stage || last?.stage || null, bag: bag === this.bagSeen || !last ? raw.bag : last.bag };
    this.bagSeen = bag;
    this.now = hud;
    return { hud, newGame: false };
  }
}

module.exports = { Tracker, Board, roundIndex };
