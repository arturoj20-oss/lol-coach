// CS estimado de cada jugador. El juego solo actualiza el CS del marcador (Live Client) de 10 en 10, asi
// que el valor leido va hasta 9 por detras. Justo al saltar es exacto: desde ahi se avanza con el ritmo
// de los ultimos saltos, sin pasar nunca del salto siguiente
const FIRST_CS = 60;   // segundos de partida antes de los que no hay nada que farmear

class CsMeter {
  constructor() {
    this.players = new Map();
    this.exact = false;   // si algun dia el juego da el CS de uno en uno, se usa tal cual
  }

  add(id, value, time) {
    const p = this.players.get(id);
    if (!p) {
      // Al empezar a mitad de partida no se sabe cuando fue el ultimo salto: ritmo medio hasta ahora
      this.players.set(id, { value, at: time, rate: value / Math.max(60, time - FIRST_CS) });
      return;
    }
    if (value === p.value) return;
    if (value === p.value + 1) this.exact = true;
    const dt = time - p.at;
    if (dt > 0 && value > p.value) {
      const rate = (value - p.value) / dt;
      p.rate = p.value > 0 ? (p.rate + rate) / 2 : rate;
    }
    p.value = value;
    p.at = time;
  }

  get(id, time) {
    const p = this.players.get(id);
    if (!p) return 0;
    return this.exact ? p.value : Math.min(p.value + 9, Math.round(p.value + p.rate * Math.max(0, time - p.at)));
  }
}

module.exports = { CsMeter };
