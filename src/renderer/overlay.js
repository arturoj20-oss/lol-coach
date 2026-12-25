// Overlay: tus fichas, lo que interesa de la tienda y las tres composiciones que mejor encajan
let live = null, open = null;

function paint() {
  const box = $('#ov');
  if (!live || !Data.decks.length) { box.innerHTML = `<p class="note">${esc(live?.error || Data.error || 'Cargando datos...')}</p>`; return; }
  const note = live.error || (!live.ready ? 'Preparando el lector...' : !live.located ? 'Buscando tu tienda en la pantalla...' : '');
  const best = live.comps[0];
  const wanted = new Map(live.comps.flatMap((c, i) => c.buy.map(id => [id, i])).reverse());
  box.innerHTML = `${note ? `<p class="note">${esc(note)}</p>` : ''}
    <section><h3>Tus fichas <small>clic para quitar</small></h3>
      <div class="units">${live.owned.length ? live.owned.sort((a, b) => Data.cost(a.id) - Data.cost(b.id)).map(o => unit(o.id, { act: 'remove', badge: o.n > 1 ? o.n : '', tip: `${Data.name(o.id)}: ${o.n}. Clic para quitar una` })).join('') : '<span class="muted">Aparecen al comprar</span>'}</div></section>
    ${live.shop.some(Boolean) ? `<section><h3>Tienda</h3><div class="units">${live.shop.map(id => (id ? unit(id, { cls: wanted.has(id) ? `want w${wanted.get(id)}` : 'dim', tip: wanted.has(id) ? `${Data.name(id)}: le sirve a ${live.comps[wanted.get(id)].name}` : `${Data.name(id)}: no entra en las tres sugeridas` }) : '<span class="unit empty"></span>')).join('')}</div></section>` : ''}
    <section><h3>Composiciones que encajan</h3>${live.comps.map((c, i) => comp(c, i, (open ?? best?.id) === c.id)).join('')}</section>`;
}

function comp(c, i, big) {
  const got = c.units.filter(u => u.got).length;
  return `<article class="comp w${i} ${big ? 'big' : ''}" data-comp="${esc(c.id)}">
    <div class="comp-head">${tierTag(c.tier)}<strong>${esc(c.name)}</strong><span class="muted">${got}/${c.units.length}</span></div>
    ${big ? `<div class="units">${c.units.map(u => unit(u.id, { act: 'add', cls: u.got ? 'have' : 'miss', badge: stars(u.stars), tip: `${Data.name(u.id)}: ${u.got} de ${u.need}. Clic para añadir una` })).join('')}</div>
      ${c.units.filter(u => u.items.length).slice(0, 3).map(u => `<div class="carry">${unit(u.id)}${u.items.map(item).join('')}</div>`).join('')}` : ''}
  </article>`;
}

document.addEventListener('click', e => {
  if (e.target.closest('[data-act]')) return;
  const c = e.target.closest('[data-comp]');
  if (c) { open = c.dataset.comp; paint(); }
});
window.api.on('data', d => { Data.set(d); paint(); });
window.api.on('live', s => { if (!s.owned.length && live?.owned.length) open = null; live = s; paint(); });
window.api.init().then(s => { Data.set(s.data); live = s.live; paint(); });
