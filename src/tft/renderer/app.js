// Ventana: estado del coach en directo y todas las composiciones del parche
let live = null, showOverlay = true, showItems = true, journal = false;

function side() {
  const s = live || {};
  const status = s.error ? ['bad', s.error] : !s.ready ? ['', 'Preparando el lector de la tienda...']
    : !s.playing ? ['', 'Abre una partida de TFT: el coach sale solo encima del juego.']
    : !s.located ? ['warn', 'Partida abierta. Buscando tu tienda...'] : ['ok', s.hud ? `Leyendo tu partida: ronda ${s.hud.stage || '-'}, nivel ${s.hud.level}, ${s.hud.gold} de oro.` : 'Leyendo tu tienda en directo.'];
  $('#side').innerHTML = `<section class="panel"><h2>Coach en directo</h2><p class="status ${status[0]}"><i></i><span>${esc(status[1])}</span></p>
      <label class="check"><input type="checkbox" id="ovOn" ${showOverlay ? 'checked' : ''}><span>Mostrar el overlay en partida</span></label>
      <label class="check"><input type="checkbox" id="itOn" ${showItems ? 'checked' : ''}><span>Barra de objetos arriba a la izquierda</span></label>
      <label class="check" title="Un archivo de texto por día en %APPDATA%\\TFT Coach\\diario. Solo en este equipo y sin nombres de jugadores"><input type="checkbox" id="joOn" ${journal ? 'checked' : ''}><span>Guardar lo que lee y aconseja en cada partida</span></label>
      <button type="button" class="btn small" data-do="test">Ver el overlay 20 s para colocarlo</button><p class="muted tiny keys"><b>Alt+C</b> amplía o reduce el panel<br><b>Alt+V</b> lo oculta o lo muestra</p></section>
    <section class="panel"><h2>Tus fichas</h2><div class="units">${s.owned?.length ? s.owned.map(o => unit(o.id, { act: 'remove', badge: o.n > 1 ? o.n : '' })).join('') : '<span class="muted">Se rellenan solas al comprar en la tienda. También puedes pulsar campeones en las composiciones.</span>'}</div>
      ${s.owned?.length ? `<button type="button" class="btn small" data-act="reset">Vaciar</button><h2>Encajan mejor</h2>${s.comps.map(c => `<p class="fit">${tierTag(c.tier)} ${esc(c.name)} <span class="muted">${c.units.filter(u => u.got).length}/${c.units.length}</span></p>`).join('')}` : ''}</section>
    <section class="panel muted tiny"><p>Solo mira tu pantalla: no lee la memoria del juego ni compra por ti. Riot no permite que una app dé sugerencias según tu partida, así que usarlo es bajo tu responsabilidad.</p></section>`;
}

const TABS = {
  comps: { title: 'Composiciones', hint: 'Buscar campeón, rasgo o composición', src: 'OP.GG, Platino o más, últimos 3 días. Guías y columna Challenger: jugadores de Challenger, en OP.GG' },
  augments: { title: 'Aumentos', hint: 'Buscar aumento', src: 'Tier de OP.GG' },
  items: { title: 'Objetos', hint: 'Buscar objeto o campeón', src: 'Tier según su puesto medio en OP.GG, comparado con los de su tipo' },
  champs: { title: 'Campeones', hint: 'Buscar campeón', src: 'Tier según su puesto medio en OP.GG, comparado con los de su coste' },
  traits: { title: 'Rasgos', hint: 'Buscar rasgo', src: 'Tier según el puesto medio en OP.GG de quien termina con ese número de fichas' },
  history: { title: 'Historial', hint: 'Buscar campeón', src: '' },
};
const CATS = { core: 'Normales', artifact: 'Artefactos', radiant: 'Radiantes', emblem: 'Emblemas' };
let tab = 'comps', cat = 'core', rarity = '', history = { games: [], ai: false };
const busy = new Set();

const note = t => `<p class="note">${esc(t)}</p>`;
const pick = (name, options, value) => `<div class="seg">${Object.entries(options).map(([k, v]) => `<button type="button" data-${name}="${k}" class="${k === value ? 'on' : ''}">${esc(v)}</button>`).join('')}</div>`;
// Filas agrupadas por tier, como una tier list
const tierRows = (list, cell) => TIERS.map(t => [t, list.filter(x => x.tier === t)]).filter(([, l]) => l.length)
  .map(([t, l]) => `<div class="tl-row"><div class="tl-tier t-${t || 'none'}">${t || 'Sin tier'}</div><div class="tl-cells">${l.map(cell).join('')}</div></div>`).join('');

const RENDER = {
  comps(q) {
    const list = Data.decks.filter(d => !q || norm([d.name, ...d.units.map(u => Data.name(u.id)), ...d.traits.map(t => Data.traits[t.id]?.name || '')].join(' ')).includes(q));
    return list.map(deck).join('');
  },
  augments(q) {
    const list = Data.augments.filter(x => (!rarity || x.rarity === rarity) && (!q || norm(x.name + ' ' + x.desc).includes(q)));
    return pick('rarity', { '': 'Todos', ...RARITY }, rarity) + (list.length ? tierRows(list, x => `<div class="cell aug r-${esc(x.rarity)}" title="${esc(`${x.name} (${RARITY[x.rarity] || ''})\n${x.desc}`)}">${augIcon(x)}<span>${esc(x.name)}</span></div>`) : note('Ningún aumento coincide.'));
  },
  items(q) {
    const list = Data.itemTiers.filter(x => x.category === cat && (!q || norm([x.name, ...x.users.map(u => Data.name(u))].join(' ')).includes(q))).sort((x, y) => x.avg - y.avg);
    return pick('cat', CATS, cat) + (list.length ? tierRows(list, x => `<div class="cell itm" title="${esc(`${x.name}: puesto medio ${dec(x.avg)}, top 4 ${pct(x.top4)}`)}">${item(x.id)}<div><span>${esc(x.name)}</span>
      <div class="recipe">${x.from.map(item).join('')}${x.from.length ? '<i></i>' : ''}${x.users.map(u => unit(u)).join('')}</div></div><b>${dec(x.avg)}</b></div>`) : note('Ningún objeto coincide.'))
      + '<p class="muted tiny">El puesto medio también depende de quién lleva el objeto y de cuándo se consigue: los que se fabrican al final de la partida salen favorecidos.</p>';
  },
  champs(q) {
    const list = Data.champTiers.filter(x => !q || norm(Data.name(x.id)).includes(q)).sort((x, y) => x.avg - y.avg);
    return [1, 2, 3, 4, 5].map(c => [c, list.filter(x => x.cost === c)]).filter(([, l]) => l.length)
      .map(([c, l]) => `<h2 class="cost">Coste ${c}</h2>${tierRows(l, x => `<div class="cell chp">${unit(x.id, { act: 'add', tip: `${Data.name(x.id)}: top 4 ${pct(x.top4)}. Clic para añadirlo a tus fichas` })}<span>${esc(Data.name(x.id))}</span><b>${dec(x.avg)}</b></div>`)}`).join('') || note('Ningún campeón coincide.');
  },
  traits(q) {
    const list = Data.traitTiers.filter(x => x.tier && Data.traits[x.id] && (!q || norm(Data.traits[x.id].name).includes(q))).sort((x, y) => x.avg - y.avg);
    return (list.length ? tierRows(list, x => `<div class="cell trt s${x.style}" title="${esc(`${Data.traits[x.id].name} con ${x.count}: top 4 ${pct(x.top4)}`)}"><img class="trait-ico" src="${esc(Data.traits[x.id].icon)}" alt=""><em>${x.count}</em><span>${esc(Data.traits[x.id].name)}</span><b>${dec(x.avg)}</b></div>`) : note('Ningún rasgo coincide.'))
      + '<p class="muted tiny">Los números altos salen mejor porque solo los completa quien ya va bien. Los que tienen muy pocas partidas no aparecen.</p>';
  },
  history(q) {
    const list = history.games.filter(g => !q || norm(g.board.map(b => Data.name(b.id)).join(' ')).includes(q));
    if (!history.games.length) return note('Aún no hay partidas. Se guardan solas al terminar, con la app abierta.');
    const avg = history.games.reduce((n, g) => n + g.place, 0) / history.games.length;
    return `<p class="muted">${history.games.length} ${history.games.length === 1 ? 'partida' : 'partidas'} · puesto medio ${dec(avg)} · top 4 ${pct(history.games.filter(g => g.place <= 4).length / history.games.length)}</p>`
      + list.map(g => `<article class="deck"><div class="deck-head"><span class="place ${g.place <= 4 ? 'good' : ''}">${g.place}.º</span><div><strong>${g.ranked ? 'Clasificatoria' : 'Normal'}</strong>
        <div class="muted tiny">${new Date(g.at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${Math.round(g.seconds / 60)} min</div></div>
        <button type="button" class="btn small push" data-review="${esc(g.id)}" ${busy.has(String(g.id)) || !history.ai ? 'disabled' : ''} title="${history.ai ? '' : 'Necesita Claude Code instalado'}">${busy.has(String(g.id)) ? 'Analizando...' : g.review ? 'Repetir análisis' : 'Analizar con Claude'}</button></div>
        <div class="deck-units">${[...g.board].sort((x, y) => Data.cost(x.id) - Data.cost(y.id)).map(u => `<div>${unit(u.id, { badge: stars(u.stars) })}<div class="items">${u.items.map(item).join('')}</div></div>`).join('')}</div>
        ${g.review ? `<div class="review">${md(g.review)}</div>` : ''}</article>`).join('');
  },
};

const deck = d => `<article class="deck">
      <div class="deck-head">${tierTag(d.tier)}<div><strong>${esc(d.name)}</strong><div class="muted tiny">${d.roll ? `${d.reroll ? 'Renovando' : 'Subiendo'} a nivel ${d.roll}${d.needs.length ? ` · Necesita ${esc(d.needs.map(n => n.name).join(', '))}` : ''} · ` : ''}${d.traits.slice(0, 5).map(t => `${t.n} ${esc(Data.traits[t.id]?.name || t.id)}`).join(' · ')}</div></div>
        <dl><div><dt>Puesto medio</dt><dd>${dec(d.avg)}</dd></div><div><dt>Top 4</dt><dd>${pct(d.top4)}</dd></div><div><dt>Victorias</dt><dd>${pct(d.win)}</dd></div>${d.pro ? `<div title="Top 4 de ${d.pro.n} tableros terminados de Challenger"><dt>Top 4 Challenger</dt><dd>${pct(d.pro.top4)}</dd></div>` : ''}</dl></div>
      <div class="deck-units">${[...d.units].sort((a, b) => Data.cost(a.id) - Data.cost(b.id)).map(u => `<div>${unit(u.id, { act: 'add', badge: stars(u.stars), tip: `${Data.name(u.id)}. Clic para añadirlo a tus fichas` })}<div class="items">${u.items.map(item).join('')}</div></div>`).join('')}</div>
      ${d.guide ? `<details class="guide"><summary>Cómo se juega y por qué</summary>${[['En resumen', 'key'], ['Fase 2', 'early'], ['Fases 3 y 4', 'mid'], ['Desde la 5', 'late']].filter(([, k]) => d.guide[k]).map(([t, k]) => `<p><b>${t}.</b> ${esc(d.guide[k])}</p>`).join('')}${d.guide.augments.length ? `<p><b>Aumentos, por este orden:</b> ${esc(d.guide.augments.join(', '))}.</p>` : ''}</details>` : ''}
    </article>`;

// Markdown sencillo de Claude: titulos, listas y negritas
const md = t => esc(t).replace(/&#42;/g, '*').split('\n').map(l => {
  const b = l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  return /^#+ /.test(b) || /^&#35;+ /.test(b) ? `<h3>${b.replace(/^(#|&#35;)+ /, '')}</h3>` : /^\s*- /.test(b) ? `<p class="li">${b.replace(/^\s*- /, '')}</p>` : b.trim() ? `<p>${b}</p>` : '';
}).join('');

function view() {
  const t = TABS[tab], q = norm($('#q').value.trim());
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#title').textContent = t.title;
  $('#q').placeholder = t.hint;
  $('#src').textContent = t.src;
  const empty = tab !== 'history' && !Data[{ comps: 'decks', augments: 'augments', items: 'itemTiers', champs: 'champTiers', traits: 'traitTiers' }[tab]].length;
  $('#view').innerHTML = empty ? (Data.error ? `<p class="note">${esc(Data.error)} <button type="button" class="btn small" data-do="reload">Reintentar</button></p>` : note(Data.version ? 'OP.GG no ha dado estos datos. Se vuelve a intentar cada 3 horas.' : 'Cargando...'))
    : RENDER[tab](q) || note('No hay resultados.');
}

async function review(id) {
  busy.add(id); view();
  try { await window.api.action('review', { id: history.games.find(g => String(g.id) === id)?.id }); }
  catch (e) { alertNote(e.message.replace(/^Error invoking remote method 'tft:action': (Error: )?/, '')); }
  finally { busy.delete(id); view(); }
}
function alertNote(text) { $('#err').textContent = text; clearTimeout(alertNote.t); alertNote.t = setTimeout(() => { $('#err').textContent = ''; }, 8000); }

document.addEventListener('click', e => {
  const t = e.target.closest('[data-do], [data-tab], [data-cat], [data-rarity], [data-review]');
  if (!t) return;
  const d = t.dataset;
  if (d.do) window.api.action(d.do);
  else if (d.review) review(d.review);
  else {
    if (d.tab) { tab = d.tab; $('#q').value = ''; $('main').scrollTop = 0; }
    if (d.cat) cat = d.cat;
    if (d.rarity != null) rarity = d.rarity;
    view();
  }
});
document.addEventListener('change', e => { if (e.target.id === 'ovOn') { showOverlay = e.target.checked; window.api.action('overlay', { on: showOverlay }); } else if (e.target.id === 'itOn') { showItems = e.target.checked; window.api.action('items', { on: showItems }); } else if (e.target.id === 'joOn') { journal = e.target.checked; window.api.action('journal', { on: journal }); } });
$('#q').addEventListener('input', view);
window.api.on('data', d => { Data.set(d); view(); side(); });
window.api.on('live', s => { live = s; side(); });
window.api.on('history', h => { history = h; if (tab === 'history') view(); });
window.api.on('theme', t => { document.documentElement.dataset.theme = t; });
window.api.init().then(s => { document.documentElement.dataset.theme = s.theme; Data.set(s.data); live = s.live; history = s.history; showOverlay = s.showOverlay; showItems = s.showItems; journal = s.journal; side(); view(); });
