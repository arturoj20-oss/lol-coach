// Que hacer con el oro y por que, segun nivel, vida, racha y la composicion que mejor encaja. Sin red
const { roundIndex } = require('./tracker');

// Probabilidad (%) de cada coste en la tienda por nivel, Set 19 (OP.GG, guia del juego)
const ODDS = {
  1: [100, 0, 0, 0, 0], 2: [100, 0, 0, 0, 0], 3: [75, 25, 0, 0, 0], 4: [55, 30, 15, 0, 0], 5: [45, 33, 20, 2, 0], 6: [30, 40, 25, 5, 0],
  7: [16, 30, 43, 10, 1], 8: [15, 20, 32, 30, 3], 9: [10, 17, 25, 33, 15], 10: [5, 10, 20, 40, 25], 11: [1, 2, 12, 50, 35],
};
// Ronda en la que se suele llegar a cada nivel segun la racha (guia de niveles del Set 19 de BunnyMuffins)
const CURVE = {
  win: { 4: '2-1', 5: '2-5', 6: '3-1', 7: '3-5', 8: '4-2', 9: '5-2' },
  lose: { 4: '2-3', 5: '2-7', 6: '3-2', 7: '3-5', 8: '4-1', 9: '5-2' },
  mixed: { 4: '2-1', 5: '2-5', 6: '3-2', 7: '4-1', 8: '4-2', 9: '5-5' },
};
const FULL = 50;      // con 50 de oro el interes ya es el maximo
const DANGER = 40;    // vida con la que ya no se puede ahorrar

const interest = gold => Math.min(5, Math.floor(gold / 10));
const styleOf = streak => (streak >= 3 ? 'win' : streak <= -3 ? 'lose' : 'mixed');
function usual(stage, style) {
  const now = roundIndex(stage);
  return Object.entries(CURVE[style]).reduce((l, [n, s]) => (now >= roundIndex(s) ? Math.max(l, Number(n)) : l), 3);
}

// hud: { level, xp, need, gold, stage, health, streak }; comp: la primera sugerencia, con roll (nivel en el que se
// busca), level (final) y reroll. Devuelve { act, tip, why, ... }; act: level, roll, save
function plan({ hud, comp, cost, name }) {
  if (!hud || hud.gold == null || !hud.stage) return null;
  const { level, xp, need, gold, stage, health, streak } = hud;
  const up = need != null && xp != null ? Math.ceil((need - xp) / 4) * 4 : null;
  const out = { up, interest: interest(gold), act: null, tip: null, why: null };
  const say = (act, tip, why) => Object.assign(out, { act, tip, why });
  const style = styleOf(streak ?? 0), late = roundIndex(stage) >= roundIndex('4-1');
  const danger = late && health != null && health < DANGER;
  const target = usual(stage, style);
  const can = up != null && gold >= up, left = up == null ? null : gold - up;

  const missing = (comp?.units || []).filter(u => u.core && u.got < u.need);
  const names = missing.slice(0, 2).map(u => name(u.id)).join(' y ');
  const odds = id => ODDS[level]?.[cost(id) - 1] ?? 0;
  const roll = comp?.roll, slow = comp?.reroll && roll <= 7;

  // Composicion de repetir tienda: se queda en su nivel hasta tener las tres estrellas
  if (slow && level >= roll && missing.length) {
    if (level === 7 && roundIndex(stage) >= roundIndex('4-2') && health != null && health < 50 && missing.length >= 2 && can) {
      return say('level', 'Deja de buscar 3 estrellas y ve a nivel 8', `Te quedan ${health} de vida y faltan ${names}: con un coste 4 te estabilizas antes.`);
    }
    if (danger && gold >= 10) return say('roll', `Renueva ya: busca a ${names}`, `Con ${health} de vida importa más ganar la ronda que el interés.`);
    if (gold > FULL) return say('roll', `Renueva hasta quedarte en ${FULL}`, `Buscas a ${names} y así no pierdes interés.`);
    return say('save', `Ahorra hasta ${FULL} sin subir de nivel`, `A nivel ${level} es cuando más salen ${names}.`);
  }
  if (danger && missing.length && gold >= 10 && (level >= 8 || !can || left < 10)) {
    return say('roll', 'Renueva para estabilizarte', `Tienes ${health} de vida: busca parejas y ${names || 'mejoras'} aunque pierdas interés.`);
  }
  if (level < target && level < 9) {
    if (can) return say('level', `Sube a nivel ${level + 1} (${up} de oro)`, style === 'win' ? `Llevas ${streak} victorias: una ficha más ayuda a mantener la racha.` : `Es la ronda habitual para el nivel ${target}. Te quedan ${left} de oro.`);
    return say('save', `Guarda para el nivel ${level + 1}`, up == null ? null : `Te faltan ${up - gold} de oro.`);
  }
  if (up != null && left >= FULL && level < 9 && !(slow && level >= roll)) return say('level', `Sube a nivel ${level + 1} (${up} de oro)`, `Te sigue quedando el interés máximo (${left} de oro).`);
  // Nivel 8 o mas. La elite renueva al llegar, sin vaciarse, y vuelve a ahorrar para el 9; al final lo gasta todo
  if (level >= 8) {
    const now = roundIndex(stage), end = now >= roundIndex('5-5');
    const floor = end ? 0 : now <= roundIndex('4-3') ? 30 : level >= 9 ? 20 : FULL;
    const chance = `Su coste sale en el ${missing.slice(0, 2).map(u => `${odds(u.id)} %`).join(' y ')} de las casillas.`;
    if (level === 8 && can && !missing.length) return say('level', `Sube a nivel 9 (${up} de oro)`, 'Ya tienes las fichas clave.');
    if (missing.length && gold >= floor + 10) return say('roll', `Renueva${floor ? ` hasta quedarte en ${floor}` : `: busca a ${names}`}`, floor ? `Buscas a ${names}. ${chance}` : chance);
    if (level === 8 && health != null && health < 50 && !missing.length) return say('save', 'Mejora lo que tienes en nivel 8', `Con ${health} de vida no da tiempo a llegar a 9.`);
    if (level === 8 && up != null && gold >= FULL + 4) return say('level', `Compra experiencia hasta quedarte en ${FULL}`, `Lo que pasa de ${FULL} no da interés. Te faltan ${up} para el nivel 9.`);
    // Al final el oro guardado ya no sirve de nada
    if (end && level >= 10 && gold >= 10) return say('roll', 'Renueva: busca subir de estrellas', 'A nivel 10 y tan tarde, el oro guardado ya no te ayuda.');
    return say('save', level === 8 ? 'Ahorra para el nivel 9' : 'Compra solo lo que uses', gold < 20 ? 'Con tan poco oro, renovar rinde menos que el interés.' : level === 8 && up ? `Te cuesta ${up} de oro.` : null);
  }
  if (up != null && gold >= FULL + 4) return say('level', `Compra experiencia hasta quedarte en ${FULL}`, `Lo que pasa de ${FULL} no da interés. Te faltan ${up} de oro en experiencia para el nivel ${level + 1}.`);
  const next = gold < FULL ? 10 - (gold % 10) : 0;
  const wait = roll > level && missing.some(u => cost(u.id) >= 4) ? ` A nivel ${level} los de coste 4 casi no salen: no renueves aún.` : '';
  return say('save', gold < FULL ? 'Ahorra' : 'Mantén el oro', `${next ? `A ${next} de oro del siguiente punto de interés.` : 'Ya tienes el interés máximo.'}${wait}`);
}

// El modelo que ha aprendido de la elite (model.js) decide si toca ahorrar, comprar experiencia o renovar; las reglas
// ponen el motivo cuando coinciden. Tambien con poca vida: la elite renueva menos de lo
// que dirian las reglas. sure: con esa probabilidad acierta el 86 % (121 partidas, medido con las que no habia visto)
const SURE = 0.65;
const IDLE = 60;   // con mas oro, la elite lo gasta 7 de cada 10 veces y se queda en unos 50 (36 grabaciones)
function agree(p, elite, hud, guess) {
  if (!p?.act || !guess) return p;
  const can = { level: p.up != null && hud.gold >= 4 && hud.level < 10, roll: hud.gold >= 10, save: true };
  const act = can[guess.act] ? guess.act : 'save', sure = guess[act] >= SURE;
  if (act === p.act) return { ...p, sure };
  if (act === 'save' && (hud.gold >= IDLE || (hud.level >= 10 && roundIndex(hud.stage) >= roundIndex('5-5')))) return p;
  const tip = { level: hud.gold >= p.up && (p.up <= 20 || hud.gold - p.up >= 20) ? `Sube a nivel ${hud.level + 1} (${p.up} de oro)` : hud.gold >= FULL + 4 ? `Compra experiencia hasta quedarte en ${FULL}` : 'Compra algo de experiencia', roll: 'Renueva un poco', save: 'Espera y ahorra esta ronda' }[act];
  const n = elite && { level: elite.up, roll: elite.rolled, save: elite.n - Math.max(elite.up, elite.rolled) }[act];
  const why = n && n >= elite.n / 2 ? `Es lo que hicieron ${n} de ${elite.n} jugadores de élite en rondas como esta.` : 'Es lo más habitual en la élite con este nivel, oro y tablero.';
  return { ...p, act, tip, why, sure };
}

module.exports = { agree, plan, interest, ODDS, styleOf, usual };
