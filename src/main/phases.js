// La partida por tramos: que hizo cada jugador en cada uno, para compararlo con su rival directo.
// Sirve para los cinco roles: cada metrica dice en cuales cuenta. Sin red ni estado, como jungle.js
const PHASES = [
  { key: 'p0', from: 0, to: 7 }, { key: 'p7', from: 7, to: 14 }, { key: 'p14', from: 14, to: 21 },
  { key: 'p21', from: 21, to: 28 }, { key: 'p28', from: 28, to: Infinity },
];
const MIN_PLAYED = 3;   // minutos jugados de un tramo para que cuente

// Solo lo que hace el jugador. Oro y experiencia son la consecuencia: se ensenan aparte, sin puntuar dos veces
const LANERS = ['top', 'mid', 'adc'];
const PHASE_METRICS = {
  cs: { label: 'CS por minuto', up: true, digits: 1, roles: [...LANERS, 'jungle'] },
  takedowns: { label: 'Asesinatos y asistencias', up: true, digits: 1 },
  deaths: { label: 'Muertes', up: false, digits: 1 },
  damage: { label: 'Daño a campeones por minuto', up: true, digits: 0 },
  roams: { label: 'Bajas en otras líneas', up: true, digits: 1, roles: ['mid', 'support'], phases: ['p7'] },
  towers: { label: 'Placas y torres', up: true, digits: 1, roles: LANERS },
  epics: { label: 'Objetivos épicos en los que participas', up: true, digits: 1, roles: ['jungle', 'support', 'mid', 'adc'], phases: ['p7', 'p14', 'p21', 'p28'] },
  wards: { label: 'Centinelas puestos y destruidos', up: true, digits: 1, roles: ['support', 'jungle'] },
};
const applies = (key, role, phase) => {
  const m = PHASE_METRICS[key];
  return (!m.roles || m.roles.includes(role)) && (!m.phases || m.phases.includes(phase));
};

const EPIC = new Set(['DRAGON', 'HORDE', 'RIFTHERALD', 'BARON_NASHOR']);
const LANE_OF_ROLE = { TOP: 'top', MIDDLE: 'mid', BOTTOM: 'bot', UTILITY: 'bot' };
const MAP = 14870;

// Linea en la que cae una posicion: 'top', 'mid', 'bot' o null (jungla, rio o base)
function laneAt({ x, y }) {
  const base = (a, b) => a < 4000 && b < 4000;
  if (base(x, y) || base(MAP - x, MAP - y)) return null;
  if (Math.abs(x - y) < 1700) return 'mid';
  const side = (a, b) => a < 2700 || b > MAP - 2700 || (a < 4300 && b > MAP - 4300);   // a = eje corto de la linea superior
  if (y > x && side(x, y)) return 'top';
  if (x > y && side(y, x)) return 'bot';
  return null;
}

const took = (ev, pid) => ev.killerId === pid || !!ev.assistingParticipantIds?.includes(pid);

// Asesinatos y asistencias en una linea que no es la suya. null para la jungla (no tiene linea)
function isRoam(ev, pid, position) {
  const own = LANE_OF_ROLE[position];
  const lane = own && ev.position && laneAt(ev.position);
  return !!lane && lane !== own;
}

// Cifras de un jugador en cada tramo, en el orden de PHASES. null = no se jugo lo suficiente
function phasesOf(timeline, p) {
  const frames = timeline?.info?.frames || [];
  const pid = p.participantId;
  const at = i => frames[i]?.participantFrames?.[pid];
  const last = frames.length - 1;
  return PHASES.map(({ from, to }) => {
    const end = Math.min(to, last);
    const a = at(from), b = at(end), mins = (frames[end]?.timestamp ?? 0) / 60000 - from;   // el ultimo fotograma no cae en minuto exacto
    if (!a || !b || mins < MIN_PLAYED) return null;
    const out = {
      cs: (b.minionsKilled + b.jungleMinionsKilled - a.minionsKilled - a.jungleMinionsKilled) / mins,
      gold: (b.totalGold - a.totalGold) / mins, xp: (b.xp - a.xp) / mins,
      damage: (b.damageStats.totalDamageDoneToChampions - a.damageStats.totalDamageDoneToChampions) / mins,
      takedowns: 0, deaths: 0, roams: 0, towers: 0, epics: 0, wards: 0,
    };
    const t0 = from * 60000, t1 = to * 60000;
    // El fotograma i+1 trae los sucesos del minuto i
    for (const fr of frames.slice(from, end + 2)) for (const ev of fr.events || []) {
      if (ev.timestamp < t0 || ev.timestamp >= t1) continue;
      if (ev.type === 'CHAMPION_KILL') {
        if (ev.victimId === pid) out.deaths++;
        else if (took(ev, pid)) { out.takedowns++; if (isRoam(ev, pid, p.teamPosition)) out.roams++; }
      } else if (ev.type === 'TURRET_PLATE_DESTROYED' || ev.type === 'BUILDING_KILL') { if (took(ev, pid)) out.towers++; }
      else if (ev.type === 'ELITE_MONSTER_KILL') { if (EPIC.has(ev.monsterType) && took(ev, pid)) out.epics++; }
      else if (ev.type === 'WARD_KILL') { if (ev.killerId === pid) out.wards++; }
      else if (ev.type === 'WARD_PLACED' && ev.creatorId === pid && ev.wardType !== 'UNDEFINED') out.wards++;
    }
    for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 100) / 100;
    return out;
  });
}

// Reparto de un tramo contra el rival: 1 si le superas, 0,5 si empatais y 0 si no, en cada metrica del rol
function duel(me, rival, role, phase) {
  if (!me || !rival) return null;
  const keys = Object.keys(PHASE_METRICS).filter(k => applies(k, role, phase));
  const won = keys.map(k => me[k] === rival[k] ? .5 : (me[k] > rival[k]) === PHASE_METRICS[k].up ? 1 : 0);
  return { keys, won, score: won.reduce((s, x) => s + x, 0) / keys.length };
}

// Los tramos jugados de una partida contra el rival, listos para la interfaz. gold: diferencia de oro por minuto
function versus(me, rival, role) {
  return PHASES.flatMap(({ key, from, to }, i) => {
    const d = duel(me?.[i], rival?.[i], role, key);
    if (!d) return [];
    return [{
      key, from, to: Number.isFinite(to) ? to : null, score: d.score, gold: me[i].gold - rival[i].gold,
      metrics: d.keys.map((k, j) => ({ ...describe(k), me: me[i][k], rival: rival[i][k], won: d.won[j] })),
    }];
  });
}
const describe = k => ({ key: k, label: PHASE_METRICS[k].label, up: PHASE_METRICS[k].up, digits: PHASE_METRICS[k].digits });

module.exports = { describe, versus, PHASES, PHASE_METRICS, phasesOf, duel, isRoam, laneAt };
