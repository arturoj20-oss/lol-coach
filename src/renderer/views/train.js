// Vista Entrenar: en que centrarte, objetivos personales, tendencias contra tus rivales, rutas de jungla,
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

// Inicio mas usado; si no hay datos, rojo
const topStart = stats => stats?.starts?.find(s => s.key !== 'invade')?.key || null;

App.register('train', {
  channels: ['training', 'state', 'champions'],
  role: null, champ: null, side: 100,
  report: null, error: null, mains: new Map(), plan: null,

  mount(el) {
    this.el = el;
    setHtml(el, html`<div class="train" id="trainBody">${loadingState('Preparando tus datos...')}</div>`);
    el.addEventListener('click', e => {
      const t = e.target.closest('[data-act]');
      if (!t || t.disabled) return;
      const { act, k } = t.dataset;
      if (act === 'role') { this.role = k; this.champ = null; this.plan = null; this.load(); }
      else if (act === 'side') { this.side = +k; this.render(); }
      else if (act === 'goalAdd') this.saveGoals([...this.allGoals(), { key: k, target: +t.dataset.target }]);
      else if (act === 'goalDel') this.saveGoals(this.allGoals().filter(g => g.key !== k));
      else if (act === 'goalStep') this.saveGoals(this.allGoals().map(g => g.key === k ? { ...g, target: Math.max(0, g.target + +t.dataset.by) } : g));
      else if (act === 'open') { App.go('history'); App.views.history.openMatch(k); }
      else if (act === 'settings') App.go('settings');
      else if (act === 'refresh') window.api.action('refreshProfile').catch(err => App.toast(err.message, 'error'));
      else if (act === 'plan') this.askPlan();
    });
    el.addEventListener('change', e => { if (e.target.id === 'trainChamp') { this.champ = +e.target.value; this.load(); } });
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
      ${this.metricsCard(r)}
      ${r.routes ? this.routesCard(r) : ''}
      <div class="train-two">${this.sessionsCard(r)}${this.planCard(r)}</div>
      ${this.timesCard(r)}`);
    Seg.syncAll(box);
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
      <tbody>${r.metrics.map(m => html`<tr><th scope="row">${m.label}</th><td class="${tone(m)}"><b>${metricValue(m, m.me)}</b></td><td>${metricValue(m, m.rival)}</td><td>${metricValue(m, m.win)}</td><td>${metricValue(m, m.loss)}</td><td>${metricValue(m, m.recent)}</td>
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
          <li><b>Lee al jungla rival por su inicio.</b> Casi todos limpian de una mejora a la otra: si sabes dónde empieza, sabes en qué lado acaba.</li>
          <li><b>Cuenta sus campamentos.</b> Cada uno vale 4 CS en el marcador.</li>
          <li><b>Un campamento no empieza a reaparecer</b> hasta que muere el último monstruo.</li>
          <li><b>Vuelve a base un minuto antes del objetivo</b> y llega con objetos y visión.</li>
          <li><b>Si el rival enseña un lado, juega el otro:</b> objetivo, torre o sus campamentos.</li>
        </ul></div></div>`;
  },
});
