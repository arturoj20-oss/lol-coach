// Overlay: aumentos que te ofrecen, tus fichas, la tienda, las composiciones que mejor encajan y los objetos
let live = null, open = null, tab = 'coach', rarity = 'silver';

function paint() {
  const box = $('#ov');
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (!live || !Data.decks.length) { box.innerHTML = `<p class="note">${esc(live?.error || Data.error || 'Cargando datos...')}</p>`; return; }
  if (tab === 'augments') { box.innerHTML = offer() + augments(); return; }
  if (tab === 'items') { box.innerHTML = items(); return; }
  const note = live.error || (!live.ready ? 'Preparando el lector...' : !live.located ? 'Buscando tu tienda en la pantalla...' : '');
  const best = live.comps[0];
  const wanted = new Map(live.comps.flatMap((c, i) => c.buy.map(id => [id, i])).reverse());
  box.innerHTML = `${note ? `<p class="note">${esc(note)}</p>` : ''}${offer()}
    <section><h3>Tus fichas <small>clic para quitar</small></h3>
      <div class="units">${live.owned.length ? live.owned.sort((a, b) => Data.cost(a.id) - Data.cost(b.id)).map(o => unit(o.id, { act: 'remove', badge: o.n > 1 ? o.n : '', tip: `${Data.name(o.id)}: ${o.n}. Clic para quitar una` })).join('') : '<span class="muted">Aparecen al comprar</span>'}</div></section>
    ${live.shop.some(Boolean) ? `<section><h3>Tienda</h3><div class="units">${live.shop.map(id => (id ? unit(id, { cls: wanted.has(id) ? `want w${wanted.get(id)}` : 'dim', tip: wanted.has(id) ? `${Data.name(id)}: le sirve a ${live.comps[wanted.get(id)].name}` : `${Data.name(id)}: no entra en las tres sugeridas` }) : '<span class="unit empty"></span>')).join('')}</div></section>` : ''}
    <section><h3>Composiciones que encajan</h3>${live.comps.map((c, i) => comp(c, i, (open ?? best?.id) === c.id)).join('')}</section>`;
}

// Las tres cartas de aumento que hay en pantalla, con su tier. Con iconos repetidos salen los posibles
function offer() {
  if (!live.offer) return '';
  const cards = live.offer.map(ids => ids.map(id => Data.aug.get(id)).filter(Boolean).sort(byTier));
  const best = Math.min(...cards.map(c => (c.length ? TIERS.indexOf(c[0].tier) : 99)));
  return `<section class="offer"><h3>Aumentos que te ofrecen</h3>${cards.map(c => `<div class="offer-card ${c.length && TIERS.indexOf(c[0].tier) === best ? 'best' : ''}">${c.map(a => `<div class="aug" title="${esc(a.desc)}">${tierTag(a.tier)}${augIcon(a)}<span>${esc(a.name)}</span></div>`).join('<small>o</small>') || 'Sin reconocer'}</div>`).join('')}</section>`;
}

function augments() {
  const list = Data.augments.filter(a => a.rarity === rarity && ['OP', 'S', 'A'].includes(a.tier)).sort((a, b) => byTier(a, b) || a.name.localeCompare(b.name));
  return `<div class="seg">${Object.entries(RARITY).map(([k, v]) => `<button type="button" data-rarity="${k}" class="${k === rarity ? 'on' : ''}">${v}</button>`).join('')}</div>
    ${list.map(a => `<div class="aug" title="${esc(a.desc)}">${tierTag(a.tier)}${augIcon(a)}<span>${esc(a.name)}</span></div>`).join('')}`;
}

// Componentes que tienes (a mano) y lo que puedes fabricar, primero lo que piden tus composiciones
function items() {
  const parts = Data.itemTiers.filter(i => i.category === 'component');
  const uses = id => live.comps.findIndex(c => c.make.includes(id));
  const rank = i => { const u = uses(i.id); return (u < 0 ? 10 : u) * 100 + TIERS.indexOf(i.tier) * 10 + i.avg; };
  const can = live.crafts.map(id => Data.itemBy.get(id)).filter(Boolean).sort((a, b) => rank(a) - rank(b));
  return `<section><h3>Tus componentes <small>clic para añadir, clic derecho para quitar</small></h3><div class="units">${parts.map(p => `<button type="button" class="part ${live.parts[p.id] ? 'have' : ''}" data-part="${esc(p.id)}" title="${esc(p.name)}">${item(p.id)}${live.parts[p.id] ? `<b>${live.parts[p.id]}</b>` : ''}</button>`).join('')}</div></section>
    <section><h3>Puedes fabricar</h3>${can.map(i => { const u = uses(i.id); return `<div class="aug ${u >= 0 ? `w${u} mine` : ''}">${tierTag(i.tier)}${item(i.id)}<span>${esc(i.name)}${u >= 0 ? `<small>para ${esc(live.comps[u].name)}</small>` : ''}</span></div>`; }).join('') || '<p class="muted">Marca al menos dos componentes.</p>'}</section>`;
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
  const t = e.target.closest('[data-tab], [data-rarity], [data-part]');
  if (t) {
    if (t.dataset.tab) { tab = t.dataset.tab; $('#ov').scrollTop = 0; }
    if (t.dataset.rarity) rarity = t.dataset.rarity;
    if (t.dataset.part) return window.api.action('part', { id: t.dataset.part, n: 1 });
    return paint();
  }
  if (e.target.closest('[data-act]')) return;
  const c = e.target.closest('[data-comp]');
  if (c) { open = c.dataset.comp; paint(); }
});
document.addEventListener('contextmenu', e => { const p = e.target.closest('[data-part]'); if (p) { e.preventDefault(); window.api.action('part', { id: p.dataset.part, n: -1 }); } });
window.api.on('data', d => { Data.set(d); paint(); });
window.api.on('live', s => { if (!s.owned.length && live?.owned.length) open = null;
  // Al salir los aumentos, a la vista
  if (s.offer && !live?.offer) { tab = 'coach'; $('#ov').scrollTop = 0; }
  live = s; paint(); });
window.api.init().then(s => { Data.set(s.data); live = s.live; paint(); });
