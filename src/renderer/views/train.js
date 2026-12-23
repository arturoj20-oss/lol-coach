// Vista Entrenar: en que centrarte, tramos de la partida, campeones, evolucion, objetivos personales, tendencias contra tus rivales, rutas de jungla,
// sesiones y chuleta de tiempos. Los datos los prepara training.js (accion trainingReport)
'use strict';

const CAMP_NAMES = { blue: 'Azul', gromp: 'Gromp', wolves: 'Lobos', raptors: 'Picuchillos', red: 'Rojo', krugs: 'Krugs' };
// Centro aproximado de cada campamento del lado azul (el rojo es simetrico), como en jungle.js
const CAMP_POS = { blue: [3820, 7900], gromp: [2110, 8450], wolves: [3780, 6440], raptors: [6820, 5500], red: [7760, 4010], krugs: [8480, 2700] };
// Limpieza completa habitual desde cada mejora
const FULL_CLEAR = {
  red: ['red', 'krugs', 'raptors', 'wolves', 'gromp', 'blue'],
  blue: ['blue', 'gromp', 'wolves', 'raptors', 'red', 'krugs'],
};
const START_NAMES = { red: 'Empezar en rojo', blue: 'Empezar en azul', invade: 'Empezar en la jungla rival' };
const ROUTE_TYPES = {
  full: ['Limpieza completa', '6 campamentos o más a las 3:00'],
  slow: ['Completa, más lenta', '6 campamentos entre las 3:00 y las 4:00'],
  short: ['Limpieza corta', 'Menos de 6 campamentos a las 4:00'],
  invade: ['Cruza pronto', 'Está junto a un campamento rival en algún momento de los 3 primeros minutos'],
};
const SIDE_NAMES = { 100: 'Lado azul', 200: 'Lado rojo' };

// Valor de una metrica. avg: es una media (con un decimal aunque la cifra sea entera)
function metricValue(m, v, avg = true) {
  if (v == null) return '—';
  if (m.format === 'percent') return fmt.pct(v);
  if (m.signed) return fmt.signed(v);
  if (!avg) return Number.isInteger(v) ? fmt.int(v) : fmt.dec(v, m.digits === 2 ? 2 : 1);
  return fmt.dec(v, m.digits === 2 ? 2 : 1);
}
const goalText = g => `${g.up ? 'Al menos' : 'Como mucho'} ${metricValue(g, g.target, false)}`;
// Nombre dentro de una frase: minuscula inicial, salvo siglas (CS)
const inText = s => /^[A-ZÁ]{2}/.test(s) ? s : s[0].toLowerCase() + s.slice(1);
const winRate = r => r.games ? r.wins / r.games : null;

// Mapa con una ruta. order: campamentos numerados; points: posiciones reales por minuto (post-partida)
function routeMap({ side, order = [], points = [] }, size = 280) {
  const S = 14870;
  const xy = ([x, y]) => [x / S * size, (1 - y / S) * size];
  const camps = order.map(c => { const [x, y] = CAMP_POS[c]; return { c, p: xy(side === 200 ? [S - x, S - y] : [x, y]) }; });
  const real = points.map(p => ({ p: xy([p.x, p.y]), min: p.min, camps: p.camps }));
  const line = list => list.length > 1 ? `<polyline class="rm-line" points="${list.map(i => i.p.map(v => v.toFixed(1)).join(',')).join(' ')}"/>` : '';
  const node = (p, text, tip) => `<g class="rm-node" transform="translate(${p[0].toFixed(1)},${p[1].toFixed(1)})" data-tip="${esc(tip)}"><circle r="10"/><text dy="4">${esc(text)}</text></g>`;
  return raw(`<svg class="deathmap routemap" viewBox="0 0 ${size} ${size}" width="100%" height="100%" role="img" aria-label="${esc(order.length ? 'Ruta: ' + order.map(c => CAMP_NAMES[c]).join(', ') : 'Tu posición en los minutos 1 a 4')}">
    <rect width="${size}" height="${size}" class="dm-bg"/><image href="${Dd.map()}" width="${size}" height="${size}" class="dm-map"/><rect width="${size}" height="${size}" class="dm-frame"/>
    ${line(camps)}${camps.map((c, i) => node(c.p, i + 1, CAMP_NAMES[c.c])).join('')}
    ${line(real)}${real.map(r => node(r.p, r.min, `Minuto ${r.min}: ${r.camps} campamentos`)).join('')}</svg>`);
}

// Filas de rutas con partidas y, si hay muestra, % de victorias
function routeRows(stats, minRoute) {
  const row = (label, r, tip) => html`<div class="rt-row" ${tip ? raw(`data-tip="${esc(tip)}"`) : ''}><span class="grow">${label}</span><span class="num muted">${r.games} ${r.games === 1 ? 'partida' : 'partidas'}</span><b class="num rt-wr">${r.games >= minRoute ? fmt.pct(winRate(r)) : '—'}</b></div>`;
  return html`${stats.starts.map(r => row(START_NAMES[r.key], r))}
    <div class="rt-gap"></div>
    ${stats.types.map(r => row(ROUTE_TYPES[r.key][0], r, ROUTE_TYPES[r.key][1]))}`;
}

// Tramos de la partida (Entrenar y post-partida)
const phaseName = p => p.to ? `Min ${p.from}-${p.to}` : `Min ${p.from}+`;
const duelTone = s => s >= .55 ? 'win' : s <= .45 ? 'loss' : '';
function phaseTabs(list, current, tone) {
  return html`<div class="ph-tabs" role="group" aria-label="Tramo de la partida">${list.map(p => html`<button class="ph-tab ${p.key === current ? 'on' : ''}" data-act="phase" data-k="${p.key}" aria-pressed="${p.key === current}" ${p.score == null ? 'disabled' : ''}>
    <span class="muted num">${phaseName(p)}</span><b class="num ${p.score == null ? 'muted' : tone(p)}">${p.score == null ? '—' : fmt.pct(p.score)}</b><span class="muted num">${p.gold == null ? 'Pocas partidas' : `${fmt.signed(Math.round(p.gold))} oro/min`}</span></button>`)}</div>`;
}

// Valor de una cifra de un tramo
const phaseValue = (m, v) => m.digits ? fmt.dec(v) : fmt.int(Math.round(v));

// Consejos generales de mapa por rol
const MACRO = {
  top: [['Empuja antes de moverte.', 'Si te vas con la oleada en tu lado, pierdes súbditos y placa.'], ['Guarda el Teletransporte para el siguiente objetivo', 'cuando falte poco para que salga.'], ['Si vas a un objetivo al otro lado del mapa,', 'sal con tiempo: eres quien más lejos está.'], ['En el juego medio, abre la línea contraria al objetivo', 'para que el rival tenga que elegir.']],
  jungle: [['Lee al jungla rival por su inicio.', 'Casi todos limpian de una mejora a la otra: si sabes dónde empieza, sabes en qué lado acaba.'], ['Cuenta sus campamentos.', 'Cada uno vale 4 CS en el marcador.'], ['Un campamento no empieza a reaparecer', 'hasta que muere el último monstruo.'], ['Si el rival enseña un lado, juega el otro:', 'objetivo, torre o sus campamentos.']],
  mid: [['Empuja y muévete.', 'Con la oleada en la torre rival, puedes ayudar al río sin perder nada.'], ['Avisa cuando tu rival desaparezca', 'y no lo sigas a ciegas: empuja y cóbrate la placa.'], ['Pon visión en los dos lados del río,', 'no solo en el que juega tu jungla.'], ['En el juego medio, recoge la oleada central', 'antes de cada agrupación.']],
  adc: [['Vuelve a base con la oleada empujada,', 'para no perder súbditos ni placas.'], ['Tras caer la primera torre, busca la línea más segura', 'para seguir farmeando.'], ['Llega a los objetivos con tu compra hecha', 'y colócate detrás de tu primera línea.'], ['No recojas una línea lateral sin visión', 'si no ves a los asesinos rivales.']],
  support: [['Prepara la visión del objetivo un minuto antes,', 'con tu jungla o tu medio cerca.'], ['Muévete cuando tu ADC esté a salvo:', 'al volver a base o con la oleada en tu torre.'], ['Cambia a la lente al acabar la fase de líneas', 'y limpia la zona de la próxima pelea.'], ['No entres a poner visión en solitario', 'si faltan rivales en el mapa.']],
};

// Inicio mas usado; si no hay datos, rojo
const topStart = stats => stats?.starts?.find(s => s.key !== 'invade')?.key || null;

App.register('train', {
  channels: ['training', 'state', 'champions'],
  role: null, champ: null, side: 100,
  phase: null, metric: null,
  report: null, error: null, mains: new Map(), plan: null,

  mount(el) {
    this.el = el;
    setHtml(el, html`<div class="train" id="trainBody">${loadingState('Preparando tus datos...')}</div>`);
    el.addEventListener('click', e => {
      const t = e.target.closest('[data-act]');
      if (!t || t.disabled) return;
      const { act, k } = t.dataset;
      if (act === 'role') { this.role = k; this.champ = null; this.phase = null; this.metric = null; this.plan = null; this.load(); }
      else if (act === 'phase') { this.phase = k; this.render(); }
      else if (act === 'metric') { this.metric = k; this.render(); $('#trendCard')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
      else if (act === 'side') { this.side = +k; this.render(); }
      else if (act === 'goalAdd') this.saveGoals([...this.allGoals(), { key: k, target: +t.dataset.target }]);
      else if (act === 'goalDel') this.saveGoals(this.allGoals().filter(g => g.key !== k));
      else if (act === 'goalStep') this.saveGoals(this.allGoals().map(g => g.key === k ? { ...g, target: Math.max(0, g.target + +t.dataset.by) } : g));
      else if (act === 'open') { App.go('history'); App.views.history.openMatch(k); }
      else if (act === 'settings') App.go('settings');
      else if (act === 'refresh') window.api.action('refreshProfile').catch(err => App.toast(err.message, 'error'));
      else if (act === 'plan') this.askPlan();
    });
    el.addEventListener('change', e => { if (e.target.id === 'trainChamp') { this.champ = +e.target.value; this.load(); } if (e.target.id === 'trainMetric') { this.metric = e.target.value; this.render(); } });
  },

  show() { this.load(); },

  update(channel) {
    if (App.current !== 'train') return;
    // El progreso llega cada pocas partidas; el estado de la app, cada segundo
    if (channel === 'training') this.load();
    else if (channel === 'champions') this.render();
  },

  async load() {
    const token = this.token = Symbol();
    try {
      const report = await window.api.action('trainingReport', { role: this.role, champ: this.champ });
      if (token !== this.token) return;
      this.report = report;
      this.error = null;
    } catch (err) {
      if (token !== this.token) return;
      this.error = err?.message || 'No se pudieron cargar tus datos';
    }
    this.render();
    const champ = this.report?.routes?.championId;
    if (champ && !this.mains.has(champ)) this.loadMains(champ);
  },

  loadMains(champ) {
    this.mains.set(champ, { loading: true });
    this.render();
    window.api.action('mainClears', { championId: champ })
      .then(r => this.mains.set(champ, r))
      .catch(err => this.mains.set(champ, { error: err?.message || 'No se pudieron cargar' }))
      .finally(() => this.render());
  },

  allGoals() { return [...(this.report?.goals || []), ...(this.report?.otherGoals || [])].map(({ key, target, since }) => ({ key, target, since })); },

  saveGoals(goals) {
    window.api.action('setGoals', { goals }).then(() => this.load()).catch(err => App.toast(err.message, 'error'));
  },

  askPlan() {
    const role = this.report.role;
    this.plan = { loading: true };
    this.render();
    window.api.action('askTrainingPlan', { role })
      .then(r => { if (this.report.role === role) this.plan = { text: r.text }; })
      .catch(err => { this.plan = { error: err?.message || 'No se pudo pedir el plan' }; })
      .finally(() => this.render());
  },

  render() {
    const box = $('#trainBody');
    if (!box) return;
    const st = App.data.training || {};
    const r = this.report;
    const refresh = html`<button class="btn" data-act="refresh">Reintentar</button>`;
    if (!App.data.state?.keys?.riot && !r?.games) return setHtml(box, emptyState({ glyph: 'key', title: 'Sin clave de Riot', text: 'Entrenar analiza tus clasificatorias con la API de Riot.', action: html`<button class="btn" data-act="settings">Ir a Ajustes</button>` }));
    if (this.error) return setHtml(box, emptyState({ glyph: 'warn', title: 'Error', text: this.error, error: true, action: refresh }));
    if (!r?.games) {
      if (st.loading || !r) return setHtml(box, loadingState(st.total ? `Analizando tus partidas: ${st.done} de ${st.total}` : 'Preparando tus datos...'));
      return setHtml(box, emptyState({ glyph: 'scroll', title: 'Sin clasificatorias', text: st.error || 'Aquí verás tus tendencias cuando juegues clasificatorias de más de 15 minutos.', action: refresh }));
    }
    setHtml(box, html`
      <div class="train-head">
        <h1 class="title">Entrenar</h1>
        <div class="seg" role="group" aria-label="Rol">${r.roles.map(x => html`<button class="${x.role === r.role ? 'on' : ''}" data-act="role" data-k="${x.role}" aria-pressed="${x.role === r.role}">${roleName(x.role)} <span class="num">${x.games}</span></button>`)}</div>
        <span class="muted num">${r.wins} victorias en ${r.games} clasificatorias</span><span class="spacer"></span>
        ${st.loading && st.total ? html`<span class="muted num">Analizando ${st.done} de ${st.total}</span>` : st.error ? html`<span class="warn-text">${st.error}</span>` : ''}
      </div>
      <div class="train-top">${this.focusCard(r)}${this.goalsCard(r)}</div>
      ${this.phasesCard(r)}
      ${this.metricsCard(r)}
      <div class="train-two">${this.trendCard(r)}${this.poolCard(r)}</div>
      ${r.routes ? this.routesCard(r) : ''}
      <div class="train-two">${this.sessionsCard(r)}${this.planCard(r)}</div>
      ${this.timesCard(r)}`);
    Seg.syncAll(box);
    this.drawTrend(r);
  },

  // Tramos: parte de los duelos con el rival directo que ganas en cada uno
  phasesCard(r) {
    const list = r.phases || [];
    const played = list.filter(p => p.score != null);
    if (!played.length) return '';
    // De entrada, el tramo mas flojo
    const cur = played.find(p => p.key === this.phase) || played.reduce((a, b) => b.score < a.score ? b : a);
    const tone = t => t == null || Math.abs(t) < 2 ? '' : t > 0 ? 'win' : 'loss';
    return html`<div class="card"><div class="card-head"><h2>Tramos de la partida</h2><span class="sub">Cuántas de estas cifras ganas a tu rival directo en cada tramo. 50 % es ir igualados.</span></div>
      ${phaseTabs(list, cur.key, p => tone(p.t))}
      <table class="tr-table"><thead><tr><th scope="col">${phaseName(cur)} · <span class="num">${cur.games} partidas</span></th><th scope="col">Tú</th><th scope="col">Rival</th></tr></thead>
      <tbody>${cur.metrics.map(m => html`<tr><th scope="row">${m.label}</th><td class="${tone(m.t)}"><b>${phaseValue(m, m.me)}</b></td><td>${phaseValue(m, m.rival)}</td></tr>`)}</tbody></table></div>`;
  },

  trendMetric(r) {
    const list = r.metrics.filter(m => m.trend?.length);
    return { list, cur: list.find(m => m.key === this.metric) || list.find(m => m.key === r.focus[0]?.key) || list[0] };
  },

  trendCard(r) {
    const { list, cur } = this.trendMetric(r);
    return html`<div class="card" id="trendCard"><div class="card-head"><h2>Evolución</h2><span class="spacer"></span>
        ${cur ? html`<select class="select" id="trainMetric" aria-label="Métrica">${list.map(m => html`<option value="${m.key}" ${m.key === cur.key ? raw('selected') : ''}>${m.label}</option>`)}</select>` : ''}</div>
      ${cur ? html`<div class="chart-box trend" id="trendChart"></div><p class="muted">Media de cada ${r.trendGames} partidas seguidas.${cur.trend[0].rival != null ? ' La línea discontinua es la de tus rivales.' : ''} ${cur.up ? 'Más alto es mejor.' : 'Más bajo es mejor.'}</p>`
      : html`<p class="muted">Hacen falta unas ${(r.trendGames || 20) + 4} clasificatorias en este rol para dibujarla.</p>`}</div>`;
  },

  drawTrend(r) {
    const el = $('#trendChart');
    const { cur } = this.trendMetric(r);
    if (!el || !cur) return;
    const pts = cur.trend, rival = pts[0].rival != null ? pts.map(p => p.rival) : null;
    const all = pts.map(p => p.me).concat(rival || []);
    const lo = Math.min(...all), hi = Math.max(...all);
    const step = niceStep(Math.max(hi - lo, Math.abs(hi) * .05, .01), 4);
    const grid = [];
    for (let i = Math.floor(lo / step); i <= Math.ceil(hi / step); i++) {
      const v = i * step;
      grid.push({ v, label: cur.format === 'percent' ? fmt.pct(v) : cur.signed || step >= 1 ? fmt.int(Math.round(v)) : fmt.dec(v, step < .1 ? 2 : 1) });
    }
    const day = t => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    lineChart(el, pts.map(p => ({ y: p.me, xLabel: day(p.t), title: `Hasta el ${day(p.t)}`, text: `Tú: ${metricValue(cur, p.me)}${p.rival != null ? ` · Rival: ${metricValue(cur, p.rival)}` : ''}` })), { grid, minPad: 0, compare: rival, noDots: true });
  },

  poolCard(r) {
    const p = r.pool;
    if (!p) return '';
    const row = (label, x, champ) => html`<div class="rt-row">${champ ? icon('champ', champ, { size: 26 }) : ''}<span class="grow">${label}</span><span class="num muted">${x.games} ${x.games === 1 ? 'partida' : 'partidas'}</span><b class="num rt-wr">${x.games >= r.minRoute ? fmt.pct(winRate(x)) : '—'}</b></div>`;
    const text = p.z == null ? 'Aún no hay partidas suficientes para comparar tus principales con el resto.'
      : p.z >= 2 ? 'Ganas claramente más con tus principales: en clasificatoria, no salgas de ellos.'
      : p.z <= -2 ? 'Ganas claramente más fuera de tus tres más jugados: revisa si te compensa seguir con ellos.'
      : 'La diferencia entre tus principales y el resto no es clara.';
    return html`<div class="card"><div class="card-head"><h2>Tus campeones</h2><span class="spacer"></span><span class="sub num">${p.recent.champs} distintos en tus últimas ${p.recent.games}</span></div>
      <p>${text}</p>${p.top.map(c => row(Dd.champName(c.championId), c, c.championId))}<div class="rt-gap"></div>
      ${row(`Tus ${p.top.length} principales`, p.main)}${p.rest.games ? row('El resto', p.rest) : ''}</div>`;
  },

  focusCard(r) {
    const m = key => r.metrics.find(x => x.key === key);
    const has = key => this.allGoals().some(g => g.key === key);
    const full = this.allGoals().length >= r.maxGoals;
    return html`<div class="card"><div class="card-head"><h2>En qué centrarte</h2></div>
      ${r.games < r.minGames ? html`<p class="muted">Con ${r.games} partidas en este rol no se puede concluir nada. Hacen falta ${r.minGames}.</p>`
      : !r.focus.length ? html`<p class="muted">Nada destaca con claridad: juegas al nivel de tus rivales directos en todo lo que se mide.</p>`
      : r.focus.map(f => {
        const x = m(f.key);
        return html`<div class="focus"><h3>${x.label}</h3>
          <p>${f.why === 'rival' ? html`<b class="num">${metricValue(x, x.me)}</b> de media, frente a <b class="num">${metricValue(x, x.rival)}</b> de tus rivales directos.`
            : html`<b class="num">${metricValue(x, x.loss)}</b> de media cuando pierdes y <b class="num">${metricValue(x, x.win)}</b> cuando ganas.`}</p>
          <p class="muted">${x.tip}</p>
          ${x.goal && x.suggested != null && !has(x.key) ? html`<button class="btn small" data-act="goalAdd" data-k="${x.key}" data-target="${x.suggested}" ${full ? 'disabled' : ''}>Fijar objetivo: ${goalText({ ...x, target: x.suggested }).toLowerCase()}</button>` : ''}</div>`;
      })}
      ${r.strong.length ? html`<p class="strong-line">${raw(SVG.check)}<span>Mejor que tus rivales en: ${r.strong.map(k => inText(m(k).label)).join(', ')}.</span></p>` : ''}</div>`;
  },

  goalsCard(r) {
    return html`<div class="card"><div class="card-head"><h2>Tus objetivos</h2><span class="spacer"></span><span class="sub num">${this.allGoals().length} de ${r.maxGoals}</span></div>
      ${r.goals.length ? r.goals.map(g => {
        const ok = g.last.filter(x => x.met).length;
        return html`<div class="goal"><div class="goal-head"><b>${g.label}</b><span class="spacer"></span>
            <button class="icon-btn" data-act="goalStep" data-k="${g.key}" data-by="${-g.step}" aria-label="Bajar la meta">−</button>
            <span class="num goal-target">${goalText(g)}</span>
            <button class="icon-btn" data-act="goalStep" data-k="${g.key}" data-by="${g.step}" aria-label="Subir la meta">+</button>
            <button class="icon-btn" data-act="goalDel" data-k="${g.key}" aria-label="Quitar objetivo" data-tip="Quitar objetivo">${raw(SVG.cross)}</button></div>
          <div class="goal-dots">${g.last.map(x => html`<button class="gdot ${x.met ? 'ok' : ''}" data-act="open" data-k="${x.id}" aria-label="${x.met ? 'Cumplido' : 'No cumplido'}: ${metricValue(g, x.value, false)}. Abrir partida" data-tip="${Dd.champName(x.champ)}: ${metricValue(g, x.value, false)} · ${x.win ? 'victoria' : 'derrota'}">${x.met ? raw(SVG.check) : raw(SVG.cross)}</button>`)}
            <span class="muted num">${ok} de ${g.last.length}</span></div></div>`;
      }) : html`<p class="muted">Fija hasta ${r.maxGoals} objetivos. Después de cada partida verás en el Historial si los has cumplido.</p>`}
      ${r.otherGoals.length ? html`<p class="muted">De otros roles: ${r.otherGoals.map(g => inText(g.label)).join(', ')}.</p>` : ''}</div>`;
  },

  metricsCard(r) {
    const full = this.allGoals().length >= r.maxGoals;
    // Solo se colorea lo que se aparta con claridad del ruido
    const tone = m => m.vsRival == null || Math.abs(m.vsRival) < 2 ? '' : m.vsRival > 0 ? 'win' : 'loss';
    return html`<div class="card"><div class="card-head"><h2>Tus medias</h2><span class="sub">El rival es quien jugó tu mismo rol en esas partidas. En color, las diferencias claras.</span></div>
      <table class="tr-table"><thead><tr><th scope="col">Métrica</th><th scope="col">Tú</th><th scope="col">Rival</th><th scope="col">Al ganar</th><th scope="col">Al perder</th><th scope="col">Últimas 10</th><th></th></tr></thead>
      <tbody>${r.metrics.map(m => html`<tr><th scope="row">${m.trend?.length ? html`<button class="link" data-act="metric" data-k="${m.key}" data-tip="Ver su evolución">${m.label}</button>` : m.label}</th><td class="${tone(m)}"><b>${metricValue(m, m.me)}</b></td><td>${metricValue(m, m.rival)}</td><td>${metricValue(m, m.win)}</td><td>${metricValue(m, m.loss)}</td><td>${metricValue(m, m.recent)}</td>
        <td>${m.goal && m.suggested != null && !this.allGoals().some(g => g.key === m.key) ? html`<button class="btn ghost small" data-act="goalAdd" data-k="${m.key}" data-target="${m.suggested}" ${full ? 'disabled' : ''}>Fijar objetivo</button>` : ''}</td></tr>`)}</tbody></table></div>`;
  },

  routesCard(r) {
    const { championId } = r.routes;
    const mine = r.routes[this.side];
    const mains = this.mains.get(championId);
    const theirs = mains?.[this.side];
    const start = topStart(theirs) || topStart(mine) || 'red';
    return html`<div class="card"><div class="card-head"><h2>Rutas de jungla</h2><span class="spacer"></span>
        <select class="select" id="trainChamp" aria-label="Campeón">${r.champs.map(c => html`<option value="${c.championId}" ${c.championId === championId ? raw('selected') : ''}>${Dd.champName(c.championId)} (${c.games})</option>`)}</select>
        <div class="seg seg-sm" role="group" aria-label="Lado del mapa">${[100, 200].map(s => html`<button class="${this.side === s ? 'on' : ''}" data-act="side" data-k="${s}" aria-pressed="${this.side === s}">${SIDE_NAMES[s]}</button>`)}</div></div>
      <div class="routes">
        <div><div class="map-box">${routeMap({ side: this.side, order: FULL_CLEAR[start] })}</div>
          <p class="muted rt-note">${FULL_CLEAR[start].map(c => CAMP_NAMES[c]).join(' → ')}</p></div>
        <div><h3>Tú con ${Dd.champName(championId)}</h3>
          ${mine.games ? html`${routeRows(mine, r.minRoute)}<p class="muted num">${fmt.dec(mine.camps4)} campamentos de media a las 4:00</p>` : html`<p class="muted">Sin partidas en este lado.</p>`}</div>
        <div><h3>Mains</h3>
          ${!mains || mains.loading ? html`<div class="ai-loading"><span class="spinner small"></span><span>Leyendo sus primeras limpiezas...</span></div>`
          : mains.error ? html`<p class="muted">${mains.error}</p>`
          : !theirs.games ? html`<p class="muted">Aún no hay partidas de mains en la jungla con este campeón.</p>`
          : html`${routeRows(theirs, r.minRoute)}<p class="muted num">${fmt.dec(theirs.camps4)} campamentos de media a las 4:00</p><p class="muted">${mains.names.join(', ')}</p>`}</div>
      </div>
      <p class="muted">El mapa enseña la limpieza completa habitual desde el inicio más usado. Riot solo da la posición una vez por minuto, así que el tipo de ruta es aproximado. Con menos de ${r.minRoute} partidas no se enseña el porcentaje.</p></div>`;
  },

  sessionsCard(r) {
    const { byNumber, byLosses } = r.sessions;
    const names = { 1: '1.ª partida', 2: '2.ª partida', 3: '3.ª partida', '4+': '4.ª o posterior' };
    const after = { 0: 'Tras ganar', 1: 'Tras una derrota', '2+': 'Tras dos o más derrotas' };
    const row = (label, x) => html`<div class="rt-row"><span class="grow">${label}</span><span class="num muted">${x.games} ${x.games === 1 ? 'partida' : 'partidas'}</span><b class="num rt-wr">${x.games >= r.minRoute ? fmt.pct(winRate(x)) : '—'}</b></div>`;
    // Diferencia de proporciones clara (2 errores tipicos) entre seguir tras ganar y tras perder
    const won = byLosses.find(x => x.key === '0');
    const lost = byLosses.filter(x => x.key !== '0').reduce((s, x) => ({ games: s.games + x.games, wins: s.wins + x.wins }), { games: 0, wins: 0 });
    let verdict = 'Aún hay pocas partidas para saber si te afecta seguir tras perder.';
    if (won?.games >= 20 && lost.games >= 20) {
      const p = (won.wins + lost.wins) / (won.games + lost.games);
      const z = (winRate(won) - winRate(lost)) / (Math.sqrt(p * (1 - p) * (1 / won.games + 1 / lost.games)) || 1);
      verdict = z >= 2 ? 'Ganas claramente menos cuando sigues jugando tras perder: haz una pausa después de una derrota.' : 'Seguir jugando tras perder no te perjudica de forma clara.';
    }
    return html`<div class="card"><div class="card-head"><h2>Sesiones</h2><span class="sub">Todos los roles</span></div>
      <p>${verdict}</p>${byNumber.map(x => row(names[x.key], x))}<div class="rt-gap"></div>${byLosses.map(x => row(after[x.key], x))}
      <p class="muted">Una pausa de 90 minutos empieza otra sesión.</p></div>`;
  },

  planCard(r) {
    const ready = App.data.state?.ai?.ready;
    const p = this.plan;
    return html`<div class="card ai-card"><div class="card-head"><h2>Plan de práctica con IA</h2><span class="spacer"></span>
        <button class="btn btn-primary small" data-act="plan" ${!ready || p?.loading || r.games < r.minGames ? 'disabled' : ''}>${raw(SVG.spark)}${p?.text ? 'Rehacer plan' : 'Pedir plan'}</button></div>
      ${p?.loading ? html`<div class="ai-loading"><span class="spinner small"></span><span>Claude está estudiando tus tendencias...</span></div>`
      : p?.error ? html`<div class="notice error">${raw(SVG.warn)}<span class="grow">${p.error}</span></div>`
      : p?.text ? html`<div class="ai-text">${miniMarkdown(p.text)}</div>`
      : html`<p class="muted">${ready ? 'Una prioridad y tres pasos para tus próximas 10 partidas, a partir de estas cifras.' : 'Configura el coach con IA en Ajustes.'}</p>`}</div>`;
  },

  timesCard(r) {
    const t = r.times, c = t.camps;
    const row = (name, first, again, leave) => html`<tr><th scope="row">${name}</th><td>${fmt.clock(first)}</td><td>${again ? fmt.clock(again) : 'No reaparece'}</td><td>${leave ? fmt.clock(leave) : '—'}</td></tr>`;
    return html`<div class="card"><div class="card-head"><h2>Tiempos del mapa</h2><span class="sub">Grieta del Invocador, temporada 2026</span></div>
      <div class="train-two">
        <table class="tr-table"><thead><tr><th scope="col">Campamento u objetivo</th><th scope="col">Sale</th><th scope="col">Reaparece tras</th><th scope="col">Se va</th></tr></thead><tbody>
          ${row('Azul y rojo', c.buffs.first, c.buffs.respawn)}${row('Lobos y picuchillos', c.camps.first, c.camps.respawn)}${row('Krugs y Gromp', c.late.first, c.late.respawn)}${row('Escurridizo', c.scuttle.first, c.scuttle.respawn)}
          ${row('Dragón', t.dragonFirst, t.dragonRespawn)}${row('Larvas del vacío', t.grubs, null, t.grubsLeave)}${row('Heraldo', t.herald, null, t.heraldLeave)}${row('Barón', t.baron, t.baronRespawn)}</tbody></table>
        <ul class="macro">
          ${(MACRO[r.role] || []).map(([a, b]) => html`<li><b>${a}</b> ${b}</li>`)}
          <li><b>Vuelve a base un minuto antes del objetivo</b> y llega con objetos y visión.</li>
        </ul></div></div>`;
  },
});
