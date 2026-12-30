// Ventana principal: estado global, barra superior, navegacion y cambio automatico de vista
'use strict';

const PHASE_NAMES = {
  None: 'Sin actividad', Lobby: 'En la sala', Matchmaking: 'Buscando partida', CheckedIntoTournament: 'Clash',
  ReadyCheck: 'Partida encontrada', ChampSelect: 'Selección de campeones', GameStart: 'Cargando partida',
  InProgress: 'En partida', Reconnect: 'Reconectar', WaitingForStats: 'Esperando estadísticas',
  PreEndOfGame: 'Fin de la partida', EndOfGame: 'Fin de la partida', FailedToLaunch: 'Error al iniciar',
};

const VIEWS = [
  { id: 'home', label: 'Inicio' },
  { id: 'select', label: 'Campeones' },
  { id: 'history', label: 'Historial' },
  { id: 'train', label: 'Entrenar' },
  { id: 'patch', label: 'Parche' },
  { id: 'settings', label: 'Ajustes' },
];

const App = {
  data: {},
  views: {},
  current: null,
  lastPhase: null,
  lastPostgameId: null,

  // Cada vista se registra con { channels, mount(el), update(channel) }
  register(id, view) { this.views[id] = view; },

  async start() {
    Tip.init();
    Seg.init();
    Expand.init();
    this.buildTopbar();
    let snap;
    try {
      snap = await window.api.init();
    } catch (err) {
      setHtml($('#views'), emptyState({ glyph: 'plug', title: 'No se pudo iniciar', text: String(err?.message || err), error: true }));
      return;
    }
    Object.assign(this.data, snap);
    Theme.set(snap.config?.theme);
    Xmas.set(snap.config?.xmas);
    Dd.set(snap.champions);

    for (const v of VIEWS) {
      const el = $(`#view-${v.id}`);
      this.views[v.id]?.mount(el);
    }

    // Vista inicial segun la fase
    const phase = snap.state?.phase;
    this.lastPhase = phase;
    this.lastPostgameId = snap.postgame?.analysis?.matchId || null;
    // Sin vista de partida (decision del usuario: esa informacion ya se ve en el juego y en el overlay)
    if (phase === 'ChampSelect') this.go('select');
    else this.go('home');
    this.syncGames();
    this.setMode(snap.config?.tft && snap.config.mode === 'tft' && phase !== 'ChampSelect' ? 'tft' : 'lol', false);

    this.paintTopbar();
    this.whatsNew();
    for (const ch of ['config', 'state', 'champions', 'recs', 'draft', 'scouting', 'live', 'profile', 'postgame', 'otp', 'training', 'draftCoach']) {
      window.api.on(ch, data => this.set(ch, data));
    }
  },

  set(channel, data) {
    const prev = this.data[channel];
    this.data[channel] = data;
    if (channel === 'champions') Dd.set(data);
    if (channel === 'config') { Theme.set(data?.theme); Xmas.set(data?.xmas); this.syncGames(); }
    if (channel === 'draft') this.easterEggs(prev, data);
    for (const v of Object.values(this.views)) {
      if (v.channels.includes(channel)) {
        try { v.update(channel, prev); } catch (err) { console.error(`[${channel}]`, err); }
      }
    }
    this.autoNavigate(channel, data);
    if (['state', 'draft', 'live', 'scouting', 'postgame'].includes(channel)) this.paintTopbar();
  },

  // Novedades de cada version: se enseñan una sola vez al abrir la version nueva (config.seenVersion).
  // Solo las versiones con algo que contar; los easter eggs no se anuncian
  WHATS_NEW: {
    '1.2.14': ['Nuevo botón en <b>Ajustes › General</b>: «Opciones de Desarrollo».'],
    // Texto de broma: el boton lleva al rickroll
    '1.2.15': [
      '<b>Coach Remoto con IA</b> (beta): el coach ahora también funciona desde nuestros servidores. Ya no necesitas clave de Anthropic ni tener Claude instalado.',
      'Análisis de partida y consejos de selección más rápidos y con un modelo entrenado con partidas de Diamante+.',
      'Plazas limitadas durante la beta: actívalo en <b>Ajustes › General › «Activar Características de Coach Remoto con IA»</b>.',
    ],
    '1.2.16': ['Nuevo en <b>Ajustes</b>: <b>Reportar un bug o sugerencia</b>. Escribe qué ha fallado o qué te gustaría y me llega directamente.'],
    '1.2.17': [
      'Nueva pestaña <b>Entrenar</b>, para las cinco líneas: en qué centrarte, tus objetivos, tramos de la partida contra tu rival, evolución y tus campeones.',
      '<b>Coach IA automático</b> en la selección: aconseja baneo, pick y plan sin pulsar nada. Se activa o desactiva en Inicio › Próxima selección.',
      '<b>Baneos por línea</b> en Ajustes › Selección de campeones: hasta 5 por línea, en orden.',
      'El <b>CS del Tab</b> y la diferencia con tu rival son más precisos, y los picks de ADC y support tienen en cuenta a tu dúo.',
    ],
    '1.2.18': [
      'Arreglado: el consejo del <b>Coach IA</b> no aparecía en la selección.',
      'Las etiquetas del <b>Tab</b> salen en su lado también cuando juegas en el equipo rojo.',
      '<b>Builds y explorador</b>: cada runa muestra sus propias partidas y % de victorias, y el tier es el de la línea elegida.',
      'Se conserva la build que elijas aunque se revelen enemigos, y muchos arreglos más en el historial, el overlay y el cambio de cuenta.',
    ],
    '1.2.19': [
      '<b>Mains de todos los campeones</b>: builds y enfrentamientos de 504 mains, con partidas hasta el 22 de diciembre y sin necesitar clave de Riot. Solo faltan Nunu, Kog\'Maw, Rek\'Sai, Renata y Wukong.',
      'La app gasta bastante <b>menos memoria</b> y arranca antes.',
    ],
    '1.2.20': ['El <b>Tab</b> ya no muestra la diferencia de CS en la jungla: el juego no da todos los campamentos del jungla rival y la cifra era falsa.'],
    '1.2.21': ['El <b>Coach IA</b> de la selección te aconseja qué runas llevar contra el equipo rival, entre las más jugadas de tu campeón. Con <b>«Usar estas runas»</b> las importas; nunca se cambian solas.'],
    '1.2.22': [
      '<b>Baneo automático</b>: actívalo en Inicio y la app baneará el mejor campeón para cada selección, según tu campeón, tu historial, tu equipo y el meta. Tienes 10 segundos para marcar otro.',
      '<b>Decoración de Navidad</b> hasta el 28 de febrero. Se quita en Ajustes › General.',
    ],
    '1.3.3': [
      '<b>Próxima selección</b> en grande, en el centro de <b>Inicio</b>: tu campeón y tu baneo, con tus más jugados a un clic.',
      'Tú decides qué hace la app: <b>solo preseleccionar</b> tu campeón o también bloquearlo, y <b>solo seleccionar</b> el baneo o también bloquearlo.',
    ],
    '1.3.2': [
      '<b>TFT</b>: las fichas que vendes se descuentan solas de tu lista.',
      '<b>TFT</b>: con 60 o más de oro ya no aconseja ahorrar, y al final de la partida te dice que renueves.',
      '<b>TFT</b>: corregidas lecturas malas del oro y del cartel de vender.',
    ],
    '1.3.1': [
      '<b>TFT</b>: la partida se guarda con su puesto y sus fichas al terminar.',
      '<b>TFT</b>: el overlay responde siempre a los clics, y la barra de objetos también se abre dejando el ratón encima.',
      '<b>TFT</b>: más aumentos con su tier, y se enseñan aunque no se reconozca una de las tres cartas.',
      'Nueva casilla en la pestaña TFT para guardar en tu equipo lo que lee y aconseja en cada partida (apagada por defecto).',
    ],
    '1.3.0': [
      '<b>Teamfight Tactics</b> (en pruebas y apagado): actívalo en <b>Ajustes › General</b> y saldrá el selector <b>LoL | TFT</b> arriba.',
      'Incluye composiciones, tier lists, historial y un coach en directo que mira tu tienda, además de una barra con las recetas de los objetos.',
      'Antes de activarlo: Riot <b>no permite</b> que una app dé consejos según tu partida de TFT y podría sancionar tu cuenta. Es decisión de cada uno.',
    ],
  },

  whatsNew() {
    const version = this.data.state?.update?.version;
    const notes = this.WHATS_NEW[version];
    if (!notes || this.data.config?.seenVersion === version) return;
    const box = document.createElement('div');
    box.className = 'whats-new';
    setHtml(box, html`<div class="whats-new-card" role="dialog" aria-modal="true" aria-labelledby="wnTitle">
      <div class="whats-new-head">${raw(SVG.spark)}<h2 id="wnTitle">LoL Coach se ha actualizado</h2></div>
      <p class="muted">Ya tienes la versión <b class="hi">${version}</b>. Novedades:</p>
      <ul>${notes.map(n => html`<li>${raw(n)}</li>`)}</ul>
      <div class="whats-new-foot"><button class="btn btn-primary" data-wn="ok">Entendido</button></div>
    </div>`);
    const close = () => {
      window.api.setConfig({ seenVersion: version });
      document.removeEventListener('keydown', onKey);
      box.remove();
    };
    const onKey = e => { if (e.key === 'Escape') close(); };
    box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-wn]')) close(); });
    document.addEventListener('keydown', onKey);
    document.body.append(box);
    $('[data-wn]', box).focus();
  },

  // Easter egg de «Opciones de Desarrollo» (Ajustes): 5 s de rickroll encima de la ventana.
  // Se cierra solo al terminar, o con un clic o Esc
  rickroll() {
    if ($('.rickroll')) return;
    const box = document.createElement('div');
    box.className = 'rickroll';
    const video = document.createElement('video');
    video.src = 'media/rickroll.webm';
    video.autoplay = true;
    video.playsInline = true;
    box.append(video);
    const close = () => { document.removeEventListener('keydown', onKey); video.pause(); box.remove(); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    video.addEventListener('ended', close);
    video.addEventListener('error', close);
    box.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.append(box);
    video.play().catch(() => {});
  },

  // Easter eggs de la seleccion: al bloquear Tryndamere (id 23) suena su audio una vez
  easterEggs(prev, draft) {
    const tryn = d => !!(d?.locked && d.myChampionId === 23);
    if (tryn(draft) && !tryn(prev)) new Audio('sounds/tryndamere.mp3').play().catch(() => {});
  },

  // Cambia de vista sola en los momentos clave; despues el usuario puede moverse libremente
  autoNavigate(channel, data) {
    if (channel === 'state' && data.phase !== this.lastPhase) {
      this.lastPhase = data.phase;
      // La seleccion es de LoL: se enseña aunque estuvieras en TFT
      if (data.phase === 'ChampSelect') { this.go('select'); if (this.mode === 'tft') this.setMode('lol', false); }
    }
    if (channel === 'postgame' && data.analysis && data.analysis.matchId !== this.lastPostgameId) {
      this.lastPostgameId = data.analysis.matchId;
      this.go('history');
      this.views.history?.openMatch?.(data.analysis.matchId, data.analysis);
      this.newPostgame = this.current !== 'history';
    }
  },

  // El selector de juego solo sale con TFT activado en Ajustes (config.tft)
  syncGames() {
    const on = !!this.data.config?.tft, seg = $('.game-seg'), changed = seg.hidden === on;
    seg.hidden = !on;
    if (!on && this.mode === 'tft') this.setMode('lol');
    if (changed) { this.moveTabInd(false); Seg.sync(seg, false); }
  },

  // Juego de la ventana: LoL (las vistas de siempre) o TFT (un marco con su propia interfaz, src/tft/renderer)
  setMode(mode, save = true) {
    this.mode = mode;
    const tft = mode === 'tft', frame = $('#tftFrame');
    if (tft && !frame.getAttribute('src')) frame.src = '../tft/renderer/index.html';
    frame.hidden = !tft;
    $('#views').hidden = tft;
    $('.tabs').hidden = tft;
    $$('.game-seg button').forEach(b => { b.classList.toggle('on', b.dataset.game === mode); b.setAttribute('aria-pressed', b.dataset.game === mode); });
    Tip.hide();
    // Con las vistas ocultas los indicadores no tenian tamano
    if (!tft) { this.moveTabInd(false); Seg.syncAll($('#views')); }
    if (save) window.api.setConfig({ mode });
  },

  go(id) {
    if (!this.views[id] && !VIEWS.some(v => v.id === id)) return;
    const changed = this.current !== id;
    this.current = id;
    for (const v of VIEWS) {
      const el = $(`#view-${v.id}`);
      el.hidden = v.id !== id;
      const tab = $(`.tab[data-view="${v.id}"]`);
      tab.classList.toggle('active', v.id === id);
      tab.setAttribute('aria-selected', v.id === id);
      tab.tabIndex = v.id === id ? 0 : -1;
    }
    const view = $(`#view-${id}`);
    if (changed) {
      // Entrada suave de la vista
      view.classList.remove('entering');
      void view.offsetWidth;
      view.classList.add('entering');
    }
    if (id === 'history') this.newPostgame = false;
    this.views[id]?.show?.();
    // Los controles segmentados de una vista oculta no tenian tamano: se recolocan al mostrarla
    Seg.syncAll(view);
    this.moveTabInd();
    Tip.hide();
    this.paintTopbar();
  },

  // Indicador de la pestaña activa que se desliza entre pestañas
  moveTabInd(animate = true) {
    const ind = $('.tab-ind');
    const tab = $('.tab.active');
    if (!ind || !tab) return;
    ind.classList.toggle('no-anim', !animate || !ind.dataset.ready);
    ind.style.setProperty('--tab-x', tab.offsetLeft + 'px');
    ind.style.setProperty('--tab-w', tab.offsetWidth + 'px');
    ind.dataset.ready = '1';
  },

  buildTopbar() {
    setHtml($('#topbar'), html`
      <div class="brand">${raw(SVG.logo)}<span>LoL Coach</span></div>
      <div class="seg game-seg" role="group" aria-label="Juego" hidden><button type="button" class="on" data-game="lol">LoL</button><button type="button" data-game="tft">TFT</button></div>
      <nav class="tabs" role="tablist" aria-label="Secciones">
        ${VIEWS.map((v, i) => html`<button class="tab" role="tab" data-view="${v.id}" aria-controls="view-${v.id}" data-tip="${v.label} · Ctrl+${i + 1}"><span>${v.label}</span><i class="tab-dot"></i></button>`)}
        <span class="tab-ind no-anim" aria-hidden="true"></span>
      </nav>
      <div class="drag-fill"></div>
      <div class="top-status" id="topStatus"></div>
      <div class="winctl">
        <button class="icon-btn" data-win="minimize" aria-label="Minimizar" data-tip="Minimizar">${raw(SVG.minimize)}</button>
        <button class="icon-btn close" data-win="close" aria-label="Cerrar" data-tip="Cerrar (sigue en la bandeja)">${raw(SVG.close)}</button>
      </div>`);
    $('#topbar').addEventListener('click', e => {
      const tab = e.target.closest('.tab');
      if (tab) return this.go(tab.dataset.view);
      const game = e.target.closest('[data-game]');
      if (game) return this.setMode(game.dataset.game);
      const w = e.target.closest('[data-win]');
      if (w) window.api.window(w.dataset.win);
    });
    document.addEventListener('keydown', e => {
      if (e.ctrlKey && !e.altKey && e.key >= '1' && e.key <= String(VIEWS.length) && this.mode !== 'tft') { e.preventDefault(); this.go(VIEWS[+e.key - 1].id); }
    });
    // Flechas izquierda/derecha entre pestañas (patron tablist)
    $('.tabs').addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const i = VIEWS.findIndex(v => v.id === this.current);
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? VIEWS.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + VIEWS.length) % VIEWS.length;
      this.go(VIEWS[n].id);
      $(`.tab[data-view="${VIEWS[n].id}"]`).focus();
    });
    window.addEventListener('resize', () => this.moveTabInd(false));
    document.fonts?.ready.then(() => this.moveTabInd(false));
  },

  paintTopbar() {
    const { state, draft } = this.data;
    const dots = {
      select: !!draft?.active,
      history: !!this.newPostgame,
    };
    for (const v of VIEWS) $(`.tab[data-view="${v.id}"]`)?.classList.toggle('live', !!dots[v.id]);
    if (!state) return;
    this.paintUpdate(state);
    const color = !state.connected ? 'gray' : state.status?.color || 'gray';
    const phase = state.connected ? (PHASE_NAMES[state.phase] || state.phase || 'Conectado') : 'Cliente cerrado';
    const s = state.summoner;
    setHtml($('#topStatus'), html`
      <span class="conn ${color}" data-tip="${state.status?.text || phase}"><i></i>${phase}</span>
      ${s ? html`<span class="top-me">${icon('profile', s.profileIconId, { size: 28, round: true, name: s.gameName, tip: `${s.gameName}#${s.tagLine} · nivel ${s.level}` })}<span class="me-name">${s.gameName}<span class="muted">#${s.tagLine}</span></span></span>` : ''}`);
  },

  // Barra de actualizacion (state.update, de updater.js): descargando o lista con «Instalar y reiniciar».
  // Al abrir, un aviso breve si estas al dia
  paintUpdate(state) {
    const u = state.update;
    const bar = $('#updateBar');
    if (!u || !bar) return;
    if (u.state === 'latest' && !this.updateToastShown) {
      this.updateToastShown = true;
      this.toast(`LoL Coach está al día (versión ${u.version})`, 'ok');
    }
    const show = (u.state === 'downloading' || u.state === 'ready') && this.updateDismissed !== `${u.next}:${u.state}`;
    if (!show) { bar.hidden = true; return; }
    bar.hidden = false;
    const busy = ['ChampSelect', 'GameStart', 'InProgress', 'Reconnect'].includes(state.phase);
    setHtml(bar, u.state === 'downloading'
      ? html`<span class="spinner small"></span><span class="grow">Hay una versión nueva: <b class="hi">${u.next}</b> · descargando <b class="num">${u.percent ?? 0} %</b></span>
          <button class="btn ghost small" data-upd="later">Ocultar</button>`
      : html`${raw(SVG.arrow)}<span class="grow">La versión <b class="hi">${u.next}</b> está lista para instalar <span class="muted">(tienes la ${u.version})</span></span>
          <button class="btn ghost small" data-upd="later" data-tip="Se instalará sola al cerrar la app o con el cliente de LoL cerrado">Más tarde</button>
          <span ${busy ? raw('data-tip="Cuando termine la selección o la partida"') : ''}><button class="btn btn-primary small" data-upd="install" ${busy ? 'disabled' : ''}>Instalar y reiniciar</button></span>`);
    if (!bar.dataset.bound) {
      bar.dataset.bound = '1';
      bar.addEventListener('click', e => {
        const b = e.target.closest('[data-upd]');
        if (!b || b.disabled) return;
        const cur = this.data.state?.update;
        if (b.dataset.upd === 'later') { this.updateDismissed = `${cur?.next}:${cur?.state}`; bar.hidden = true; return; }
        b.disabled = true;
        window.api.action('installUpdate').catch(err => { this.toast(err.message || 'No se pudo instalar', 'error'); b.disabled = false; });
      });
    }
  },

  // Avisos breves dentro de la ventana
  toast(text, kind = 'info') {
    const box = $('#toasts');
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    setHtml(t, html`${raw(kind === 'error' ? SVG.warn : kind === 'ok' ? SVG.check : SVG.info)}<span>${text}</span>`);
    box.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3800);
  },
};

window.addEventListener('DOMContentLoaded', () => App.start());
