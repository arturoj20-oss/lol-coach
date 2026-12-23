// Entrenamiento: tendencias de tus clasificatorias por rol, comparadas con el rival directo de esas mismas
// partidas (gente de tu nivel), objetivos personales, rutas de jungla (tuyas y de los mains) y sesiones.
// Guarda un resumen por partida en cache\training.json para no releer las lineas temporales.
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { log } = require('./log');
const { PLATFORMS } = require('./riot');
const { ROLE_FROM_POSITION } = require('./util');
const jungle = require('./jungle');
const phases = require('./phases');

const VERSION = 3;              // subirlo al cambiar lo que se guarda de cada partida
const MAX_GAMES = 120;          // ultimas clasificatorias que se analizan (Solo/Duo y Flexible)
const MIN_SECONDS = 900;        // las mas cortas no dicen nada del juego medio
const MIN_GAMES = 10;           // por debajo no se sacan conclusiones
const MIN_ROUTE = 8;            // partidas minimas para ensenar el % de una ruta
const MAIN_CLEARS = 30;         // partidas de mains por campeon para las rutas
const QUIET = 60;               // peticiones en 2 min a partir de las que se espera (hueco para la interfaz)
const SESSION_GAP = 90 * 60e3;  // pausa que separa dos sesiones
const MAX_GOALS = 3;
const TREND = 20;               // partidas de la media movil
const POOL_TOP = 3;             // campeones que cuentan como principales
const POOL_RECENT = 50;         // partidas en las que se cuentan los campeones distintos

// up: mas es mejor. rival: comparable con el rival directo. early/habit: depende de ti y no del resultado
// (en lo demas, ganar o perder ya mueve la cifra y no sirve como causa). goal: se puede fijar como objetivo.
// tip: un consejo para todos o uno por rol (any = el resto)
const LANERS = ['top', 'mid', 'adc'];
const NOT_JUNGLE = [...LANERS, 'support'];
const METRICS = {
  jcs10: { label: 'CS de jungla al minuto 10', up: true, rival: true, habit: true, goal: true, roles: ['jungle'], step: 4, tip: '4 CS equivalen a un campamento. Encadena campamentos entre gankeos y no pases por líneas sin opción clara.' },
  camps4: { label: 'Campamentos a las 4:00', up: true, rival: true, habit: true, goal: true, roles: ['jungle'], step: 1, tip: 'Una limpieza completa son 6 campamentos. Practica la ruta en la herramienta de práctica hasta terminarla antes de las 3:00.' },
  cs10: { label: 'CS al minuto 10', up: true, rival: true, habit: true, goal: true, roles: ['top', 'mid', 'adc'], step: 5, tip: 'Prioriza no perder súbditos frente a intercambios sin ventaja.' },
  csMin: { label: 'CS por minuto', up: true, rival: true, goal: true, roles: ['top', 'jungle', 'mid', 'adc'], step: .5, digits: 1, tip: { jungle: 'Recoge el campamento que te pille de camino a cada jugada y no dejes tu jungla llena.', any: 'La caída suele venir al acabar la fase de líneas: recoge la oleada que te pille de camino a cada jugada.' } },
  earlyTakedowns: { label: 'Asesinatos y asistencias antes del 10', up: true, rival: true, habit: true, goal: true, step: 1, digits: 1, tip: {
    jungle: 'Elige antes de empezar qué línea es la más fácil de gankear y acaba allí la primera limpieza.',
    support: 'Busca el intercambio cuando tu ADC pueda seguirte, y ayuda en el río o en medio cuando esté a salvo.',
    any: 'Busca el intercambio cuando el rival gaste su habilidad clave, y ayuda a tu jungla si pelea cerca.',
  } },
  earlyDeaths: { label: 'Muertes antes del minuto 10', up: false, rival: true, habit: true, goal: true, step: 1, digits: 1, tip: {
    jungle: 'Antes de entrar en jungla rival o alargar un gankeo, mira qué líneas pueden rotar primero.',
    any: 'Si no sabes dónde está el jungla rival, no pases de la mitad de la línea sin visión.',
  } },
  objDeaths: { label: 'Objetivos perdidos tras morir', up: false, rival: true, habit: true, goal: true, step: 1, digits: 1, tip: 'Son objetivos que hizo el rival en los 45 s siguientes a una muerte tuya. En el minuto anterior a que salga uno, evita peleas que no sean por él.' },
  objShare: { label: 'Objetivos épicos de tu equipo', up: true, format: 'percent', tip: 'Vuelve a base alrededor de un minuto antes de que salga el objetivo, para llegar con objetos y visión.' },
  gold15: { label: 'Oro contra tu rival al 15', up: true, signed: true, tip: 'Resume tu inicio de partida contra tu rival directo.' },
  deathsMin: { label: 'Muertes cada 10 minutos', up: false, rival: true, goal: true, step: .5, digits: 1, tip: 'Mira en el Historial el mapa de muertes: suelen repetirse los sitios.' },
  kp: { label: 'Participación en asesinatos', up: true, rival: true, goal: true, format: 'percent', step: .05, tip: { top: 'Desde el lateral, llega a las peleas de objetivos: empuja la oleada antes y muévete con tiempo.', any: 'Muévete con el equipo cuando no haya campamentos ni oleadas que recoger cerca.' } },
  visionMin: { label: 'Visión por minuto', up: true, rival: true, habit: true, goal: true, step: .1, digits: 2, tip: 'Usa el abalorio cada vez que se recargue y limpia la visión de la fosa antes de cada objetivo.' },
  pinks: { label: 'Centinelas de control comprados', up: true, rival: true, habit: true, goal: true, step: 1, digits: 1, tip: 'Uno en cada vuelta a base es una buena costumbre.' },
  enemyJungle: { label: 'CS en la jungla rival', up: true, rival: true, roles: ['jungle'], tip: 'Roba campamentos cuando veas al jungla rival en el otro lado del mapa.' },
  gankDeaths: { label: 'Muertes con el jungla rival antes del 10', up: false, rival: true, habit: true, goal: true, roles: NOT_JUNGLE, step: 1, digits: 1, tip: 'Pon visión en la entrada de tu línea antes de empujar y juega pegado al lado contrario del jungla rival.' },
  roamTakedowns: { label: 'Bajas en otras líneas antes del 14', up: true, rival: true, habit: true, goal: true, roles: ['mid', 'support'], step: 1, digits: 1, tip: { support: 'Muévete a medio o al río cuando la oleada esté a salvo o tu ADC haya vuelto a base.', any: 'Empuja la oleada y muévete: si no la empujas antes, pierdes súbditos y placa.' } },
  soloKills: { label: 'Asesinatos en solitario', up: true, rival: true, roles: ['top', 'mid'], digits: 1, tip: 'Mide los duelos que ganas sin ayuda.' },
  xp15: { label: 'Experiencia contra tu rival al 15', up: true, signed: true, tip: 'Si vas peor en experiencia que en oro, estás perdiendo oleadas o campamentos: muertes, vueltas a base a destiempo o ayudas largas.' },
  dmgShare: { label: 'Parte del daño de tu equipo', up: true, rival: true, format: 'percent', roles: LANERS, tip: 'Si es baja con un campeón de daño, llegas tarde a las peleas o mueres antes de poder pegar.' },
  wardKillsMin: { label: 'Centinelas destruidos por minuto', up: true, rival: true, habit: true, goal: true, roles: ['support', 'jungle'], step: .05, digits: 2, tip: 'Cambia a la lente al acabar la fase de líneas y limpia la zona antes de cada objetivo.' },
  deadShare: { label: 'Tiempo muerto', up: false, rival: true, format: 'percent', tip: 'Una muerte tardía cuesta mucho más tiempo que una temprana.' },
};

const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const variance = a => { const m = mean(a); return a.length > 1 ? a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1) : 0; };
const nums = a => a.filter(x => x != null && Number.isFinite(x));
const tipFor = (tip, role) => typeof tip === 'string' ? tip : tip[role] || tip.any;
const forRole = (key, role) => !METRICS[key].roles || METRICS[key].roles.includes(role);
const met = (key, value, target) => METRICS[key].up ? value >= target - 1e-9 : value <= target + 1e-9;

function record(games) {
  return { games: games.length, wins: games.filter(g => g.win).length };
}

// Que tan clara es una diferencia respecto a su ruido (estadistico t). null si no hay muestra
function pairedT(diffs) {
  if (diffs.length < MIN_GAMES) return null;
  const se = Math.sqrt(variance(diffs) / diffs.length);
  return se ? mean(diffs) / se : 0;
}
function groupT(a, b) {
  if (a.length < MIN_GAMES || b.length < MIN_GAMES) return null;
  const se = Math.sqrt(variance(a) / a.length + variance(b) / b.length);
  return se ? (mean(a) - mean(b)) / se : 0;
}

// Resumen de una partida, o null si no sirve (corta, sin rol o sin linea temporal)
function rowOf(match, timeline, puuid) {
  const info = match?.info;
  const p = info?.participants.find(x => x.puuid === puuid);
  const role = ROLE_FROM_POSITION[p?.teamPosition];
  if (!p || !role || !timeline || info.gameDuration < MIN_SECONDS || p.gameEndedInEarlySurrender) return null;
  const opp = info.participants.find(x => x.teamId !== p.teamId && x.teamPosition === p.teamPosition);
  return {
    id: match.metadata.matchId, start: info.gameStartTimestamp, end: info.gameEndTimestamp || info.gameStartTimestamp + info.gameDuration * 1000,
    patch: String(info.gameVersion || '').split('.').slice(0, 2).join('.'),
    champ: p.championId, role, win: p.win, side: p.teamId,
    me: jungle.metricsOf(match, timeline, p),
    rival: opp ? jungle.metricsOf(match, timeline, opp) : null,
    phases: opp ? { me: phases.phasesOf(timeline, p), rival: phases.phasesOf(timeline, opp) } : null,
    clear: role === 'jungle' ? compactClear(jungle.firstClear(timeline, p.participantId)) : null,
  };
}

// Media por tramos de la partida contra el rival directo. score: parte de los duelos ganados (0,5 = igualados)
function phaseStats(games, role) {
  return phases.PHASES.map(({ key, from, to }, i) => {
    const pairs = games.filter(g => g.phases?.me[i] && g.phases.rival[i]).map(g => ({ me: g.phases.me[i], rival: g.phases.rival[i] }));
    const base = { key, from, to: Number.isFinite(to) ? to : null, games: pairs.length };
    if (pairs.length < MIN_GAMES) return { ...base, score: null, t: null, gold: null, metrics: [] };
    const duels = pairs.map(p => phases.duel(p.me, p.rival, role, key));
    return {
      ...base, score: mean(duels.map(d => d.score)), t: pairedT(duels.map(d => d.score - .5)),
      gold: mean(pairs.map(p => p.me.gold - p.rival.gold)),
      metrics: duels[0].keys.map(k => {
        const d = phases.describe(k);
        return { ...d, me: mean(pairs.map(p => p.me[k])), rival: mean(pairs.map(p => p.rival[k])), t: pairedT(pairs.map(p => (d.up ? 1 : -1) * (p.me[k] - p.rival[k]))) };
      }),
    };
  });
}

// Tus campeones principales en el rol frente a los demas. z: claridad de la diferencia de % de victorias
function poolStats(games, champs) {
  const top = champs.slice(0, POOL_TOP);
  const sum = l => l.reduce((s, c) => ({ games: s.games + c.games, wins: s.wins + c.wins }), { games: 0, wins: 0 });
  const main = sum(top), rest = sum(champs.slice(POOL_TOP));
  let z = null;
  if (main.games >= MIN_GAMES && rest.games >= MIN_GAMES) {
    const p = (main.wins + rest.wins) / (main.games + rest.games);
    const se = Math.sqrt(p * (1 - p) * (1 / main.games + 1 / rest.games));
    z = se ? (main.wins / main.games - rest.wins / rest.games) / se : 0;
  }
  const recent = games.slice(0, POOL_RECENT);
  return { top, main, rest, z, recent: { games: recent.length, champs: new Set(recent.map(g => g.champ)).size } };
}

// Media movil de una metrica, de la mas antigua a la mas reciente: { t, me, rival }
function trendOf(games, key, withRival) {
  const list = games.filter(g => g.me[key] != null && (!withRival || g.rival?.[key] != null)).reverse();
  const out = [];
  for (let i = TREND; i <= list.length; i++) {
    const w = list.slice(i - TREND, i);
    out.push({ t: w[TREND - 1].start, me: mean(w.map(g => g.me[key])), rival: withRival ? mean(w.map(g => g.rival[key])) : null });
  }
  return out.length >= 5 ? out : [];
}

function compactClear(c) {
  return c && { side: c.teamId, start: c.start, type: c.type, camps3: c.camps3, camps4: c.camps4, takedownAt: c.takedownAt };
}

// Rutas agrupadas por inicio y por tipo
function routeStats(clears) {
  const by = key => Object.entries(Object.groupBy(clears.filter(c => c[key]), c => c[key]))
    .map(([k, list]) => ({ key: k, ...record(list), camps4: mean(list.map(c => c.camps4)) }))
    .sort((a, b) => b.games - a.games);
  return { ...record(clears), starts: by('start'), types: by('type'), camps3: mean(clears.map(c => c.camps3)), camps4: mean(clears.map(c => c.camps4)) };
}

class Training extends EventEmitter {
  // isBusy: true en partida (no gastar red ni CPU)
  constructor({ riot, profile, otp, config, dir, isBusy }) {
    super();
    Object.assign(this, { riot, profile, otp, config, isBusy });
    this.file = path.join(dir, 'cache', 'training.json');
    this.clearsDir = path.join(dir, 'cache', 'clears');
    this.status = { loading: false, done: 0, total: 0, error: null };
    this.data = this.load();
    this.clearJobs = new Map();
  }

  load() {
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (d.version === VERSION) return d;
    } catch { }
    return { version: VERSION, puuid: null, games: {}, skipped: [] };
  }

  save() {
    try {
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data));
      fs.renameSync(this.file + '.tmp', this.file);
    } catch (e) { log(`entrenamiento: no se pudo guardar: ${e.message}`); }
  }

  setStatus(patch) {
    this.status = { ...this.status, ...patch };
    this.emit('change', this.status);
  }

  // Deja sitio en el limite de la clave a lo que pide la interfaz
  async quiet() {
    while (this.isBusy?.() || this.riot.recentCount() > QUIET) await new Promise(r => setTimeout(r, 3000));
  }

  refresh() {
    // Pedido a mitad de otra pasada (acaba una partida): se repite al terminar para no perderla
    if (this.running) this.again = true;
    else this.running = this.doRefresh().finally(() => {
      this.running = null;
      if (this.again) { this.again = false; this.refresh(); }
    });
    return this.running;
  }

  async doRefresh() {
    if (!this.riot.hasKey() || !this.profile.identity?.puuid) return;
    this.setStatus({ loading: true, error: null, done: 0, total: 0 });
    try {
      const puuid = await this.profile.apiPuuid();
      if (this.data.puuid !== puuid) this.data = { version: VERSION, puuid, games: {}, skipped: [] };
      const lists = await Promise.all([420, 440].map(q => this.riot.matchIds(puuid, 100, 0, q)));
      const num = id => Number(id.split('_')[1]);
      const ids = lists.flatMap(l => l || []).sort((a, b) => num(b) - num(a)).slice(0, MAX_GAMES);
      const skipped = new Set(this.data.skipped);
      const pending = ids.filter(id => !this.data.games[id] && !skipped.has(id));
      this.setStatus({ total: pending.length });
      let failed = 0;
      for (const [i, id] of pending.entries()) {
        await this.quiet();
        try {
          const match = await this.riot.match(id, puuid);
          const useful = match && match.info.gameDuration >= MIN_SECONDS;
          const timeline = useful ? await this.riot.timeline(id) : null;
          const row = useful ? rowOf(match, timeline, puuid) : null;
          if (row) this.data.games[id] = row;
          else if (match && (!useful || timeline)) skipped.add(id);   // sin publicar aun: se reintenta otro dia
        } catch (e) {
          failed++;
          log(`entrenamiento ${id}: ${e.message}`);
          if (/clave/.test(e.message)) throw e;
        }
        // Avisar a la interfaz cada pocas partidas: las primeras conclusiones salen antes de acabar
        if ((i + 1) % 10 === 0) { this.data.skipped = [...skipped]; this.save(); this.setStatus({ done: i + 1 }); }
      }
      const keep = new Set(ids);
      for (const id of Object.keys(this.data.games)) if (!keep.has(id)) delete this.data.games[id];
      this.data.skipped = [...skipped].filter(id => keep.has(id));
      this.save();
      this.setStatus({ loading: false, done: pending.length, error: failed ? `${failed} partidas no se pudieron descargar; se reintentará` : null });
    } catch (e) {
      this.setStatus({ loading: false, error: e.message });
    }
  }

  games() {
    return Object.values(this.data.games).sort((a, b) => b.start - a.start);
  }

  goals() {
    return (this.config.get().goals || []).filter(g => METRICS[g.key]?.goal);
  }

  // Objetivos que aplican a un rol, comprobados en una partida (post-partida)
  checkGoals(metrics, role) {
    return this.goals().filter(g => forRole(g.key, role) && metrics[g.key] != null)
      .map(g => ({ ...g, ...this.describe(g.key, role), value: metrics[g.key], met: met(g.key, metrics[g.key], g.target) }));
  }

  describe(key, role) {
    const { label, up, format, digits, step, signed, tip } = METRICS[key];
    return { key, label, up, format: format || 'number', digits: digits ?? 0, step: step ?? 1, signed: !!signed, tip: tipFor(tip, role) };
  }

  setGoals(goals) {
    const clean = [];
    for (const g of Array.isArray(goals) ? goals : []) {
      const target = Number(g?.target);
      if (!METRICS[g?.key]?.goal || !Number.isFinite(target) || target < 0 || clean.some(c => c.key === g.key)) continue;
      clean.push({ key: g.key, target: Math.round(target * 100) / 100, since: Number(g.since) || Date.now() });
    }
    if (clean.length > MAX_GOALS) throw new Error(`Como mucho ${MAX_GOALS} objetivos a la vez`);
    this.config.set({ goals: clean });
    return clean;
  }

  // Meta alcanzable: lo que ya consigues en unas 4 de cada 10 partidas
  suggest(key, values) {
    const v = nums(values).sort((a, b) => a - b);
    if (v.length < MIN_GAMES) return null;
    const { up, step = 1 } = METRICS[key];
    const raw = v[Math.floor((up ? .6 : .4) * (v.length - 1))];
    return Math.round((up ? Math.ceil(raw / step - 1e-9) : Math.floor(raw / step + 1e-9)) * step * 100) / 100;
  }

  report({ role, champ } = {}) {
    const all = this.games();
    const roles = Object.entries(Object.groupBy(all, g => g.role)).map(([r, l]) => ({ role: r, ...record(l) })).sort((a, b) => b.games - a.games);
    role = roles.some(r => r.role === role) ? role : roles[0]?.role || 'jungle';
    const games = all.filter(g => g.role === role);
    const champs = Object.entries(Object.groupBy(games, g => g.champ)).map(([c, l]) => ({ championId: Number(c), ...record(l) })).sort((a, b) => b.games - a.games);

    const metrics = Object.keys(METRICS).filter(k => forRole(k, role)).map(key => {
      const def = METRICS[key];
      const sign = def.up ? 1 : -1;
      const values = list => nums(list.map(g => g.me[key]));
      const wins = values(games.filter(g => g.win)), losses = values(games.filter(g => !g.win));
      const pairs = def.rival ? games.filter(g => g.rival && g.me[key] != null && g.rival[key] != null) : [];
      const mine = values(games);
      return {
        ...this.describe(key, role), goal: !!def.goal, habit: !!def.habit, n: mine.length,
        me: mean(mine), rival: pairs.length ? mean(pairs.map(g => g.rival[key])) : null,
        win: mean(wins), loss: mean(losses),
        recent: games.length >= 20 ? mean(values(games.slice(0, 10))) : null,
        // Positivo = a tu favor
        vsRival: pairedT(pairs.map(g => sign * (g.me[key] - g.rival[key]))),
        winGap: (t => t == null ? null : t * sign)(groupT(wins, losses)),
        suggested: def.goal ? this.suggest(key, mine) : null,
        trend: trendOf(games, key, !!def.rival),
      };
    }).filter(m => m.n);

    // Foco: primero lo que haces peor que tus rivales; luego los habitos que mas separan victorias y derrotas
    const weak = metrics.filter(m => m.vsRival != null && m.vsRival <= -2).sort((a, b) => a.vsRival - b.vsRival).map(m => ({ key: m.key, why: 'rival' }));
    const swing = metrics.filter(m => m.habit && m.winGap >= 2 && !weak.some(w => w.key === m.key)).sort((a, b) => b.winGap - a.winGap).map(m => ({ key: m.key, why: 'losses' }));
    const strong = metrics.filter(m => m.vsRival >= 2.5).sort((a, b) => b.vsRival - a.vsRival).map(m => m.key);

    const goals = this.goals().filter(g => forRole(g.key, role)).map(g => {
      const last = games.filter(x => x.me[g.key] != null).slice(0, 10).reverse();
      return { ...g, ...this.describe(g.key, role), last: last.map(x => ({ id: x.id, champ: x.champ, win: x.win, value: x.me[g.key], met: met(g.key, x.me[g.key], g.target) })) };
    });

    return {
      role, roles, champs, minGames: MIN_GAMES, maxGoals: MAX_GOALS, minRoute: MIN_ROUTE, ...record(games), metrics,
      focus: games.length >= MIN_GAMES ? [...weak, ...swing].slice(0, 3) : [], strong: strong.slice(0, 3), goals,
      otherGoals: this.goals().filter(g => !forRole(g.key, role)).map(g => ({ ...g, ...this.describe(g.key, role) })),
      phases: phaseStats(games, role), pool: poolStats(games, champs), trendGames: TREND,
      routes: role === 'jungle' ? this.routes(games, Number(champ) || champs[0]?.championId) : null,
      sessions: this.sessions(all),
    };
  }

  // Tus rutas con un campeon, por lado del mapa
  routes(games, championId) {
    const clears = games.filter(g => g.champ === championId && g.clear).map(g => ({ ...g.clear, win: g.win }));
    return { championId, 100: routeStats(clears.filter(c => c.side === 100)), 200: routeStats(clears.filter(c => c.side === 200)) };
  }

  // % de victorias segun cuantas partidas llevas seguidas y tras perder
  sessions(all) {
    const byNumber = {}, byLosses = {};
    let n = 0, streak = 0, end = 0;
    for (const g of [...all].reverse()) {
      if (g.start - end > SESSION_GAP) { n = 0; streak = 0; }
      n++;
      (byNumber[n >= 4 ? '4+' : n] ||= []).push(g);
      if (n > 1) (byLosses[streak >= 2 ? '2+' : streak] ||= []).push(g);
      streak = g.win ? 0 : streak + 1;
      end = g.end;
    }
    const rows = o => Object.entries(o).map(([key, l]) => ({ key, ...record(l) }));
    return { byNumber: rows(byNumber), byLosses: rows(byLosses) };
  }

  // Primera limpieza de los mains de un campeon: una linea temporal por partida, guardada en disco
  mainClears(championId) {
    championId = Number(championId);
    if (!this.clearJobs.has(championId)) {
      this.clearJobs.set(championId, this.loadMainClears(championId).finally(() => this.clearJobs.delete(championId)));
    }
    return this.clearJobs.get(championId);
  }

  async loadMainClears(championId) {
    const file = path.join(this.clearsDir, `${championId}.json`);
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { }
    const recs = this.otp.recordsOf(championId).filter(r => r.r === 'jungle').sort((a, b) => b.t - a.t).slice(0, MAIN_CLEARS);
    if (this.riot.hasKey()) {
      const pending = recs.filter(r => !(r.m in saved));
      for (const r of pending) {
        try {
          const player = this.otp.data.players[r.p];
          const [, routing] = PLATFORMS[player?.region] || [];
          if (!routing) continue;
          await this.quiet();
          const own = await this.otp.keyPuuid(r.p, player);
          const tl = await this.riot.timelineOn(routing, r.m);
          // No vale el orden de metadata.participants: no siempre es el del numero de jugador
          const pid = tl?.info?.participants?.find(p => p.puuid === own)?.participantId;
          saved[r.m] = pid ? compactClear(jungle.firstClear(tl, pid)) : null;
        } catch (e) {
          log(`rutas de mains ${r.m}: ${e.message}`);
          if (/clave|encuentra/.test(e.message)) break;
        }
      }
      if (pending.length) try {
        fs.mkdirSync(this.clearsDir, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(saved));
      } catch { }
    }
    const used = recs.filter(r => saved[r.m]);
    const clears = used.map(r => ({ ...saved[r.m], win: !!r.w }));
    return {
      championId, names: [...new Set(used.map(r => this.otp.data.players[r.p]?.name).filter(Boolean))],
      100: routeStats(clears.filter(c => c.side === 100)), 200: routeStats(clears.filter(c => c.side === 200)),
    };
  }
}

module.exports = { Training, METRICS, rowOf };
