// Lectura de una partida a partir de match-v5 y su linea temporal: primera limpieza, objetivos, vueltas a
// base y muertes. Sin red ni estado: lo usan training.js (tendencias) y profile.analyze (post-partida).
// La linea temporal solo da la posicion una vez por minuto: la ruta es aproximada y la interfaz lo dice.

const { isRoam } = require('./phases');

// Centro aproximado de cada campamento del lado azul. Los del rojo son su simetrico
const MAP = 14870;
const BLUE_CAMPS = {
  blue: [3820, 7900], gromp: [2110, 8450], wolves: [3780, 6440],
  raptors: [6820, 5500], red: [7760, 4010], krugs: [8480, 2700],
};
const CAMPS = {
  100: BLUE_CAMPS,
  200: Object.fromEntries(Object.entries(BLUE_CAMPS).map(([k, [x, y]]) => [k, [MAP - x, MAP - y]])),
};
// Mitad de la jungla de cada campamento: la del azul o la del rojo
const HALF = { blue: 'blue', gromp: 'blue', wolves: 'blue', raptors: 'red', red: 'red', krugs: 'red' };
const CS_PER_CAMP = 4;
const CAMP_RADIUS = 1500;   // mas lejos no se atribuye a ningun campamento
const OBJECTIVES = { DRAGON: 'dragon', HORDE: 'grubs', RIFTHERALD: 'herald', BARON_NASHOR: 'baron' };

const dist = (a, x, y) => Math.hypot(a.x - x, a.y - y);

// Campamento mas cercano a una posicion: { camp, own } o null si esta lejos de todos
function nearestCamp(pos, teamId) {
  let best = null;
  for (const team of [100, 200]) {
    for (const [camp, [x, y]] of Object.entries(CAMPS[team])) {
      const d = dist(pos, x, y);
      if (d <= CAMP_RADIUS && (!best || d < best.d)) best = { camp, own: team === teamId, d };
    }
  }
  return best && { camp: best.camp, own: best.own };
}

// Primera limpieza: por donde empieza, campamentos a las 3:00 y 4:00 y tipo de ruta
function firstClear(timeline, pid) {
  const frames = timeline?.info?.frames || [];
  if (frames.length < 6) return null;
  const teamId = pid <= 5 ? 100 : 200;
  const at = i => frames[i]?.participantFrames?.[pid];
  if (!at(1)?.position || !at(5)) return null;
  const points = [1, 2, 3, 4].map(i => {
    const f = at(i);
    return { min: i, x: f.position.x, y: f.position.y, camps: Math.round(f.jungleMinionsKilled / CS_PER_CAMP), near: nearestCamp(f.position, teamId) };
  });
  const [p1, , p3, p4] = points;
  // A las 1:00 el primer campamento lleva 5 s vivo: la posicion delata el inicio
  const start = p1.near ? (p1.near.own ? HALF[p1.near.camp] : 'invade') : null;
  // Primer asesinato o asistencia antes de las 4:00
  let takedownAt = null;
  for (const fr of frames.slice(0, 6)) {
    for (const ev of fr.events || []) {
      if (ev.type !== 'CHAMPION_KILL' || takedownAt != null) continue;
      if (ev.killerId === pid || ev.assistingParticipantIds?.includes(pid)) takedownAt = Math.round(ev.timestamp / 1000);
    }
  }
  const invaded = points.slice(0, 3).some(p => p.near && !p.near.own);
  const type = invaded ? 'invade' : p3.camps >= 6 ? 'full' : p4.camps >= 6 ? 'slow' : 'short';
  return { teamId, start, type, points, takedownAt, camps3: p3.camps, camps4: p4.camps, cs5: at(5).jungleMinionsKilled };
}

// Objetivos epicos: quien los hizo, si participaste y si estabas muerto o acababas de morir.
// Las larvas llegan de una en una: se juntan en un solo grupo
function objectives(timeline, pid) {
  const teamId = pid <= 5 ? 100 : 200;
  const frames = timeline?.info?.frames || [];
  const events = frames.flatMap(f => f.events || []);
  const deaths = events.filter(e => e.type === 'CHAMPION_KILL' && e.victimId === pid).map(e => e.timestamp / 1000);
  const out = [];
  for (const ev of events) {
    const key = ev.type === 'ELITE_MONSTER_KILL' && OBJECTIVES[ev.monsterType];
    if (!key) continue;
    // Equipo 300: nadie lo mato (el Heraldo que se va solo a las 19:45)
    if (ev.killerTeamId && ev.killerTeamId !== 100 && ev.killerTeamId !== 200) continue;
    const t = ev.timestamp / 1000;
    const ally = ev.killerTeamId ? ev.killerTeamId === teamId : (ev.killerId <= 5 ? 100 : 200) === teamId;
    const took = ev.killerId === pid || !!ev.assistingParticipantIds?.includes(pid);
    const last = out[out.length - 1];
    if (key === 'grubs' && last?.key === 'grubs' && last.ally === ally) {
      last.count++;
      last.took ||= took;
      continue;
    }
    out.push({
      key: ev.monsterSubType === 'ELDER_DRAGON' ? 'elder' : key, t: Math.round(t), ally, took, count: 1,
      diedBefore: deaths.some(d => t - d >= 0 && t - d <= 45),
    });
  }
  return out;
}

// Vueltas a base: grupos de compras separadas por mas de 45 s (sin contar la compra inicial)
function backs(timeline, pid) {
  const times = [];
  for (const fr of timeline?.info?.frames || []) {
    for (const ev of fr.events || []) {
      if (ev.type !== 'ITEM_PURCHASED' || ev.participantId !== pid || ev.timestamp < 90000) continue;
      const t = Math.round(ev.timestamp / 1000);
      if (!times.length || t - times[times.length - 1].last > 45) times.push({ t, last: t });
      else times[times.length - 1].last = t;
    }
  }
  return times.map(b => b.t);
}

// Cifras de una partida para un jugador. Todas se comparan entre partidas, asi que las que dependen de
// la duracion van por minuto o como proporcion. null = no aplica
function metricsOf(match, timeline, p) {
  const c = p.challenges || {};
  const mins = match.info.gameDuration / 60;
  const pid = p.participantId;
  const frames = timeline?.info?.frames || [];
  const events = frames.flatMap(f => f.events || []);
  const f10 = frames[10]?.participantFrames?.[pid];
  const opp = match.info.participants.find(x => x.teamId !== p.teamId && x.teamPosition && x.teamPosition === p.teamPosition);
  const f15 = frames[15]?.participantFrames;
  const deaths = events.filter(e => e.type === 'CHAMPION_KILL' && e.victimId === pid).map(e => e.timestamp / 1000);
  const objs = timeline ? objectives(timeline, pid) : [];
  const teamObjs = objs.filter(o => o.ally);
  const teamKills = match.info.participants.filter(x => x.teamId === p.teamId).reduce((s, x) => s + x.kills, 0);
  const clear = p.teamPosition === 'JUNGLE' && timeline ? firstClear(timeline, pid) : null;
  // Gankeos recibidos: muertes antes del 10 con el jungla rival implicado (para un jungla no aplica)
  const jungler = p.teamPosition !== 'JUNGLE' && match.info.participants.find(x => x.teamId !== p.teamId && x.teamPosition === 'JUNGLE')?.participantId;
  const kills = events.filter(e => e.type === 'CHAMPION_KILL');
  const involved = (e, id) => e.killerId === id || !!e.assistingParticipantIds?.includes(id);
  return {
    gankDeaths: timeline && jungler ? kills.filter(e => e.victimId === pid && e.timestamp < 600000 && involved(e, jungler)).length : null,
    roamTakedowns: timeline && p.teamPosition !== 'JUNGLE' ? kills.filter(e => e.timestamp < 840000 && involved(e, pid) && isRoam(e, pid, p.teamPosition)).length : null,
    xp15: f15 && opp ? f15[pid].xp - f15[opp.participantId].xp : null,
    soloKills: c.soloKills ?? null,
    dmgShare: c.teamDamagePercentage ?? null,
    wardKillsMin: (p.wardsKilled ?? 0) / mins,
    camps4: clear?.camps4 ?? null,
    jcs10: f10 && p.teamPosition === 'JUNGLE' ? f10.jungleMinionsKilled : null,
    cs10: f10 && p.teamPosition !== 'JUNGLE' ? f10.minionsKilled + f10.jungleMinionsKilled : null,
    csMin: (p.totalMinionsKilled + p.neutralMinionsKilled) / mins,
    gold15: f15 && opp ? f15[pid].totalGold - f15[opp.participantId].totalGold : null,
    earlyDeaths: timeline ? deaths.filter(t => t < 600).length : null,
    deathsMin: p.deaths / mins * 10,
    kp: teamKills ? (p.kills + p.assists) / teamKills : null,
    earlyTakedowns: timeline ? events.filter(e => e.type === 'CHAMPION_KILL' && e.timestamp < 600000 && (e.killerId === pid || e.assistingParticipantIds?.includes(pid))).length : null,
    objShare: objs.length ? teamObjs.length / objs.length : null,
    objDeaths: timeline ? objs.filter(o => !o.ally && o.diedBefore).length : null,
    enemyJungle: p.teamPosition === 'JUNGLE' ? (p.totalEnemyJungleMinionsKilled ?? c.enemyJungleMonsterKills ?? null) : null,
    visionMin: p.visionScore / mins,
    pinks: p.visionWardsBoughtInGame ?? null,
    deadShare: p.totalTimeSpentDead / match.info.gameDuration,
  };
}

module.exports = { MAP, CAMPS, CS_PER_CAMP, nearestCamp, firstClear, objectives, backs, metricsOf };
