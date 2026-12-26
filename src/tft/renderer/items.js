// Barra de componentes, arriba a la izquierda. Al pulsar uno, o dejar el raton encima, salen los objetos que se hacen
// con el. Pulsado se queda abierto; con el raton, se cierra al salir de la barra
const DWELL = 300, LEAVE = 400;
let live = null, open = null, pinned = null, closed = null, timer = null, ui = { scale: 1 };

// Orden fijo, para encontrarlos siempre en el mismo sitio
const ORDER = ['BFSword', 'RecurveBow', 'NeedlesslyLargeRod', 'TearOfTheGoddess', 'ChainVest', 'NegatronCloak', 'GiantsBelt', 'SparringGloves', 'Spatula', 'FryingPan'];
const place = id => { const i = ORDER.findIndex(o => id.endsWith(o)); return i < 0 ? 99 : i; };

// Recetas de un componente: con que otro se junta y que sale. Primero lo que puedes hacer ya
function recipes(id) {
  const have = k => live?.parts?.[k] || 0;
  return Data.itemTiers.filter(i => i.from?.length === 2 && i.from.includes(id)).map(i => {
    const other = i.from[0] === id ? i.from[1] : i.from[0];
    const ready = have(id) > (other === id ? 1 : 0) && have(other) > 0;
    const user = live?.owned?.length ? live.comps[0]?.units.find(u => u.items.includes(i.id)) : null;
    return { ...i, other, ready, user };
  }).sort((a, b) => b.ready - a.ready || !!b.user - !!a.user || TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || a.avg - b.avg);
}

function paint() {
  document.documentElement.style.zoom = ui.scale;
  const parts = Data.itemTiers.filter(i => i.category === 'component').sort((a, b) => place(a.id) - place(b.id));
  const list = open ? recipes(open) : [];
  $('#bar').innerHTML = !parts.length ? '' : `<div class="strip"><span class="grip" title="Arrastra para moverla"></span>${parts.map(p => { const n = live?.parts?.[p.id] || 0; return `<button type="button" class="${n ? 'have' : ''} ${p.id === open ? 'on' : ''}" data-open="${esc(p.id)}" title="${esc(p.name)}">${item(p.id)}${n > 1 ? `<b>${n}</b>` : ''}</button>`; }).join('')}</div>
    ${open ? `<div class="made"><p><strong>${esc(Data.items[open]?.name || '')}</strong> con...</p><div>${list.map(r => `<div class="rec ${r.ready ? 'ready' : ''}">${item(r.other)}<i>→</i>${item(r.id)}${tierTag(r.tier)}<span>${esc(r.name)}</span>${r.user ? unit(r.user.id, { tip: `Para ${Data.name(r.user.id)}, en ${live.comps[0].name}` }) : ''}</div>`).join('')}</div>${list.some(r => r.ready) ? '<p class="muted">Con borde verde, los que ya puedes hacer</p>' : ''}</div>` : ''}`;
}

function show(id) { clearTimeout(timer); if (id !== open) { open = id; paint(); } }

document.addEventListener(PRESS, e => {
  const b = e.target.closest('[data-open]');
  if (!b || e.button) return;
  pinned = pinned === b.dataset.open ? null : b.dataset.open;
  closed = pinned ? null : b.dataset.open;   // recien cerrado: no se reabre mientras el raton siga encima
  show(pinned);
});
document.addEventListener('pointerover', e => {
  clearTimeout(timer);
  const id = e.target.closest('[data-open]')?.dataset.open;
  if (id !== closed) closed = null;
  if (id && !closed && !pinned && id !== open) timer = setTimeout(show, DWELL, id);
});
document.documentElement.addEventListener('pointerleave', () => { clearTimeout(timer); closed = null; if (!pinned) timer = setTimeout(show, LEAVE, null); });
window.api.on('data', d => { Data.set(d); paint(); });
let key = '';
window.api.on('live', s => {
  live = s;
  // Solo se vuelve a pintar si cambia algo de lo que enseña
  const now = JSON.stringify([s.parts, s.owned.length ? s.comps[0]?.id : null]);
  if (now !== key) { key = now; paint(); }
});
window.api.on('ui', u => { if (u.scale) { ui.scale = u.scale; paint(); } });
new ResizeObserver(() => { const r = $('#bar').getBoundingClientRect(); window.api.action('itemsSize', { w: Math.ceil(r.width), h: Math.ceil(r.height) }); }).observe($('#bar'));
window.api.init().then(s => { Data.set(s.data); live = s.live; ui = s.ui; paint(); });
