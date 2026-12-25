// Ventana: estado del coach en directo y todas las composiciones del parche
let live = null, showOverlay = true;
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function side() {
  const s = live || {};
  const status = s.error ? ['bad', s.error] : !s.ready ? ['', 'Preparando el lector de la tienda...']
    : !s.playing ? ['', 'Abre una partida de TFT: el coach sale solo encima del juego.']
    : !s.located ? ['warn', 'Partida abierta. Buscando tu tienda...'] : ['ok', 'Leyendo tu tienda en directo.'];
  $('#side').innerHTML = `<h1 class="logo">TFT Coach</h1>
    <section class="panel"><h2>Coach en directo</h2><p class="status ${status[0]}"><i></i><span>${esc(status[1])}</span></p>
      <label class="check"><input type="checkbox" id="ovOn" ${showOverlay ? 'checked' : ''}><span>Mostrar el overlay en partida</span></label>
      <button type="button" class="btn small" data-do="test">Ver el overlay 20 s para colocarlo</button></section>
    <section class="panel"><h2>Tus fichas</h2><div class="units">${s.owned?.length ? s.owned.map(o => unit(o.id, { act: 'remove', badge: o.n > 1 ? o.n : '' })).join('') : '<span class="muted">Se rellenan solas al comprar en la tienda. También puedes pulsar campeones en las composiciones.</span>'}</div>
      ${s.owned?.length ? `<button type="button" class="btn small" data-act="reset">Vaciar</button><h2>Encajan mejor</h2>${s.comps.map(c => `<p class="fit">${tierTag(c.tier)} ${esc(c.name)} <span class="muted">${c.units.filter(u => u.got).length}/${c.units.length}</span></p>`).join('')}` : ''}</section>
    <section class="panel muted tiny"><p>Solo mira tu pantalla: no lee la memoria del juego ni compra por ti. Riot no permite que una app dé sugerencias según tu partida, así que usarlo es bajo tu responsabilidad.</p></section>`;
}

function decks() {
  const q = norm($('#q').value.trim());
  const list = Data.decks.filter(d => !q || norm([d.name, ...d.units.map(u => Data.name(u.id)), ...d.traits.map(t => Data.traits[t.id]?.name || '')].join(' ')).includes(q));
  $('#src').textContent = Data.decks.length ? `${list.length} · OP.GG, Platino o más, últimos 3 días` : '';
  $('#decks').innerHTML = Data.error && !list.length ? `<p class="note">${esc(Data.error)} <button type="button" class="btn small" data-do="reload">Reintentar</button></p>`
    : !Data.decks.length ? '<p class="note">Cargando composiciones...</p>' : !list.length ? '<p class="note">Ninguna composición coincide.</p>'
    : list.map(d => `<article class="deck">
      <div class="deck-head">${tierTag(d.tier)}<div><strong>${esc(d.name)}</strong><div class="muted tiny">${d.traits.slice(0, 5).map(t => `${t.n} ${esc(Data.traits[t.id]?.name || t.id)}`).join(' · ')}</div></div>
        <dl><div><dt>Puesto medio</dt><dd>${dec(d.avg)}</dd></div><div><dt>Top 4</dt><dd>${pct(d.top4)}</dd></div><div><dt>Victorias</dt><dd>${pct(d.win)}</dd></div></dl></div>
      <div class="deck-units">${[...d.units].sort((a, b) => Data.cost(a.id) - Data.cost(b.id)).map(u => `<div>${unit(u.id, { act: 'add', badge: stars(u.stars), tip: `${Data.name(u.id)}. Clic para añadirlo a tus fichas` })}<div class="items">${u.items.map(item).join('')}</div></div>`).join('')}</div>
    </article>`).join('');
}

document.addEventListener('click', e => { const t = e.target.closest('[data-do]'); if (t) window.api.action(t.dataset.do); });
document.addEventListener('change', e => { if (e.target.id === 'ovOn') { showOverlay = e.target.checked; window.api.action('overlay', { on: showOverlay }); } });
$('#q').addEventListener('input', decks);
window.api.on('data', d => { Data.set(d); decks(); side(); });
window.api.on('live', s => { live = s; side(); });
window.api.init().then(s => { Data.set(s.data); live = s.live; showOverlay = s.showOverlay; side(); decks(); });
