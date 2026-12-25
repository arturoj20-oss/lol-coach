// Fichas que tienes, deducidas de la tienda: una carta que desaparece mientras el resto sigue igual
// es una compra. Lo que no pasa por la tienda (carrusel, orbes, ventas) se corrige a mano en el overlay
class Tracker {
  constructor() { this.reset(); }

  reset() {
    this.owned = new Map();   // id -> copias
    this.parts = new Map();   // componentes de objeto, a mano: id -> cantidad
    this.shop = null;         // ultima tienda leida (5 ids o null)
    this.gone = [];           // [{ slot, id, seen, counted }] huecos que se acaban de vaciar
  }

  add(id, n = 1, map = this.owned) {
    const total = Math.max(0, (map.get(id) || 0) + n);
    if (total) map.set(id, total); else map.delete(id);
  }

  // slots: 5 ids o null. Devuelve true si cambia algo
  update(slots) {
    const prev = this.shop;
    this.shop = slots;
    if (!prev) return true;
    const changed = slots.some((id, i) => id !== prev[i]);
    // Una carta distinta en algun hueco: tienda nueva
    const base = slots.map((id, i) => prev[i] || this.gone.find(g => g.slot === i)?.id || null);
    if (slots.some((id, i) => id && id !== base[i])) { this.settle(slots, prev); this.gone = []; return true; }
    // Ha vuelto la misma carta: solo estaba tapada
    for (const g of [...this.gone]) {
      if (slots[g.slot] !== g.id) continue;
      if (g.counted) this.add(g.id, -1);
      this.gone.splice(this.gone.indexOf(g), 1);
    }
    slots.forEach((id, i) => { if (!id && prev[i]) this.gone.push({ slot: i, id: prev[i], seen: 0, counted: false }); });
    // Toda la tienda tapada (carrusel, menus): no se sabe nada
    if (!slots.some(Boolean)) return changed;
    let bought = false;
    for (const g of this.gone) {
      if (!g.counted && ++g.seen >= 2) { g.counted = true; this.add(g.id); bought = true; }
    }
    return changed || bought;
  }

  // Al salir una tienda nueva, lo que se vacio justo antes y con otras cartas a la vista cuenta
  settle(slots, prev) {
    if (!prev.some(Boolean)) return;
    for (const g of this.gone) if (!g.counted && g.seen) this.add(g.id);
  }
}

module.exports = { Tracker };
