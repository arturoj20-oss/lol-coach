// Panel del overlay. Pequeño: que hacer ahora, por que y la composicion que buscas. Ampliado: todo lo demas
let live = null, big = false, tab = 'coach', rarity = 'silver', ui = { scale: 1 };

function paint() {
  document.documentElement.style.zoom = ui.scale;
  const scroll = $('.body')?.scrollTop || 0;
  $('#panel').innerHTML = `${head()}${big ? `<nav>${[['coach', 'Coach'], ['augments', 'Aumentos'], ['items', 'Objetos']].map(([k, v]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</nav>` : ''}<div class="body">${body()}</div>`;
  $('.body').scrollTop = scroll;
}

function head() {
  const p = live?.plan;
  return `<header><b class="act ${p?.act ? `a-${p.act}` : ''}">${esc(p?.tip || 'TFT Coach')}</b>
    <button type="button" data-ui="big" title="${big ? 'Reducir' : 'Ver todo'} (Alt+C)">${big ? '▾' : '▴'}</button><button type="button" data-ui="hide" title="Ocultar. Vuelve con Alt+V">✕</button></header>`;
}

function body() {
  if (!live || !Data.decks.length) return `<p class="why">${esc(live?.error || Data.error || 'Cargando datos...')}</p>`;
  if (big && tab === 'augments') return augments();
  if (big && tab === 'items') return items();
  const note = live.error || (!live.ready ? 'Preparando el lector...' : !live.located ? 'Buscando tu tienda en la pantalla...' : '');
  const comps = big || !live.comps.length ? live.comps : live.comps.slice(0, 1);
  return `${note ? `<p class="why">${esc(note)}</p>` : advice()}
    ${route()}
    ${comps.map((c, i) => comp(c, i)).join('')}
    ${turns()}
    ${!big && live.comps.length > 1 && !live.pinned ? `<div class="alts">${live.comps.slice(1).map((c, i) => `<button type="button" class="alt w${i + 1}" data-pin="${esc(c.id)}" title="Ir a por ${esc(c.name)}">${percent(c)}${esc(c.name)}</button>`).join('')}</div>` : ''}
    ${big ? mine() : ''}`;
}

const percent = c => (c.odds == null || live.pinned ? '' : `<em title="Probabilidad de que la élite acabe en esta composición con tus fichas y en esta ronda">${Math.round(c.odds * 100)} %</em> `);

// Que tan decidido esta el camino
function route() {
  const w = live.way;
  if (!w || live.pinned) return '';
  if (w.left) return `<p class="route turn">Cambia de ${esc(w.left)} a ${esc(live.comps[0].name)}: es lo que piden tus fichas</p>`;
  return `<p class="route">${{ open: 'Sigue abierto: aún no te cierres a una', lean: 'Apuntas a esta, sin cerrarte', set: 'Camino decidido' }[w.state]}</p>`;
}

// Fichas que decidirian el camino si salen
function turns() {
  const list = live.pinned ? [] : live.way?.turns || [];
  return list.length ? `<div class="turns"><span class="muted">Fichas que deciden</span>${list.map(t => { const i = live.comps.findIndex(c => c.id === t.deck); return i < 0 ? '' : `<span class="w${i}" title="Si la consigues, tu camino es ${esc(live.comps[i].name)}">${unit(t.id, { tip: `${Data.name(t.id)}: si la consigues, tira hacia ${live.comps[i].name}` })}</span>`; }).join('')}</div>` : '';
}

// Que hacer con la tienda que tienes delante, sin contradecir lo del oro
function buying() {
  const act = live.plan?.act;
  if (!act || !live.visible || live.offer || !live.shop.some(Boolean)) return '';
  const n = live.marks.filter(Boolean).length;
  if (!n) return `<p class="buy none">${act === 'roll' ? 'Nada que comprar en esta tienda' : 'De esta tienda, no compres nada'}</p>`;
  return `<p class="buy">Compra ${n === 1 ? 'la carta marcada' : `las ${n} marcadas`}${{ save: ': no pierdes interés', level: ': te sigue llegando para la experiencia', roll: '' }[act]}</p>`;
}

function advice() {
  const p = live.plan, e = live.elite;
  if (!p?.tip) return live.owned.length ? '' : '<p class="why">Tus fichas aparecen al comprarlas.</p>';
  // Solo si respalda el consejo y no lo dice ya el motivo
  const n = !e || /élite/.test(p.why || '') ? 0 : { level: e.up, roll: e.rolled, save: e.n - Math.max(e.up, e.rolled) }[p.act] || 0;
  const said = n && n > e.n / 2 ? `${n} de ${e.n} ${{ level: 'compraron experiencia', roll: `renovaron, unos ${e.spend} de oro`, save: 'ahorraron' }[p.act]}` : '';
  const sure = p.sure == null ? '' : `<p class="sure" title="Medido con partidas de élite que el coach no conocía">${p.sure ? 'Consejo claro: acierta 8 de cada 10' : 'Orientativo: aquí la élite se divide'}</p>`;
  return `${buying()}${p.why ? `<p class="why">${esc(p.why)}</p>` : ''}${said ? `<p class="elite" title="Partidas de jugadores de Challenger en la misma ronda, con nivel, oro, vida y racha parecidos">Élite en tu situación: ${esc(said)}</p>` : ''}${sure}`;
}

function comp(c, i) {
  const miss = c.units.filter(u => u.got < u.need).sort((a, b) => b.core - a.core || Data.cost(a.id) - Data.cost(b.id));
  const carry = c.units.filter(u => u.items.length).slice(0, big && !i ? 3 : 1);
  const pinned = live.pinned === c.id;
  const list = big ? c.units : miss.slice(0, 7);
  return `<article class="comp w${i}">
    <div class="comp-head">${tierTag(c.tier)}${percent(c)}<strong title="${esc(c.name)}">${esc(c.name)}</strong><span class="muted">${c.units.filter(u => u.got).length}/${c.units.length}</span><button type="button" class="pin ${pinned ? 'on' : ''}" data-pin="${esc(c.id)}" title="${pinned ? 'Dejar de seguirla' : 'Ir a por esta: el consejo y las marcas se centran en ella'}">${pinned ? 'Fijada' : 'Fijar'}</button></div>
    ${c.needs.length ? `<p class="needs">Necesita ${esc(c.needs.map(n => n.name).join(', '))}</p>` : ''}
    <div class="units">${list.map(u => unit(u.id, { act: big ? 'add' : '', cls: u.got ? 'have' : 'miss', badge: u.got && u.got < u.need ? `${u.got}/${u.need}` : big ? stars(u.stars) : '', tip: `${Data.name(u.id)}: ${u.got} de ${u.need}${big ? '. Clic para añadir una' : ''}` })).join('')}</div>
    ${carry.map(u => `<div class="carry">${unit(u.id)}${u.items.map(item).join('')}</div>`).join('')}
    ${big && c.why ? `<p class="why">${esc(c.why)}</p>` : ''}
  </article>`;
}

function mine() {
  const owned = [...live.owned].sort((a, b) => Data.cost(a.id) - Data.cost(b.id));
  return `<h3>Tus fichas <small>clic para quitar las que vendas</small></h3>
    <div class="units">${owned.map(o => unit(o.id, { act: 'remove', badge: o.n > 1 ? o.n : '', tip: `${Data.name(o.id)}: ${o.n}. Clic para quitar una` })).join('') || '<span class="muted">Aparecen al comprar</span>'}</div>
    ${live.picked.length ? `<h3>Tus aumentos <small>clic para quitar</small></h3><div class="units">${live.picked.map(id => Data.aug.get(id)).filter(Boolean).map(a => `<button type="button" class="part have" data-pick="${esc(a.id)}" title="${esc(a.name)}">${augIcon(a)}</button>`).join('')}</div>` : ''}
    <footer><button type="button" data-act="reset" title="Vaciar tus fichas y empezar de cero">Nueva partida</button><i></i><button type="button" data-scale="-1" title="Más pequeño">A−</button><button type="button" data-scale="1" title="Más grande">A+</button></footer>`;
}

function augments() {
  const list = Data.augments.filter(a => a.rarity === rarity && ['OP', 'S', 'A'].includes(a.tier)).sort((a, b) => byTier(a, b) || a.name.localeCompare(b.name));
  return `<div class="seg">${Object.entries(RARITY).map(([k, v]) => `<button type="button" data-rarity="${k}" class="${k === rarity ? 'on' : ''}">${v}</button>`).join('')}</div>
    ${list.map(a => `<div class="aug pickable ${live.picked.includes(a.id) ? 'picked' : ''}" data-pick="${esc(a.id)}" title="${esc(a.desc)}">${tierTag(a.tier)}${augIcon(a)}<span>${esc(a.name)}</span></div>`).join('')}`;
}

// Componentes que tienes y lo que puedes fabricar, primero lo que piden tus composiciones
function items() {
  const parts = Data.itemTiers.filter(i => i.category === 'component');
  const uses = id => live.comps.findIndex(c => c.make.includes(id));
  const rank = i => { const u = uses(i.id); return (u < 0 ? 10 : u) * 100 + TIERS.indexOf(i.tier) * 10 + i.avg; };
  const can = live.crafts.map(id => Data.itemBy.get(id)).filter(Boolean).sort((a, b) => rank(a) - rank(b));
  return `<h3>Puedes fabricar</h3>${can.map(i => { const u = uses(i.id); return `<div class="aug ${u >= 0 ? `w${u} mine` : ''}">${tierTag(i.tier)}${item(i.id)}<span>${esc(i.name)}${u >= 0 ? `<small>para ${esc(live.comps[u].name)}</small>` : ''}</span></div>`; }).join('') || '<p class="why">Hacen falta al menos dos componentes que combinen.</p>'}
    <h3>Tus componentes <small>se leen solos; clic añade, clic derecho quita</small></h3><div class="units">${parts.map(p => `<button type="button" class="part ${live.parts[p.id] ? 'have' : ''}" data-part="${esc(p.id)}" title="${esc(p.name)}">${item(p.id)}${live.parts[p.id] ? `<b>${live.parts[p.id]}</b>` : ''}</button>`).join('')}</div>`;
}

document.addEventListener(PRESS, e => {
  if (e.button) return;
  const t = e.target.closest('[data-tab], [data-rarity], [data-part], [data-pick], [data-pin], [data-ui], [data-scale]');
  if (!t) return;
  const d = t.dataset;
  if (d.pick) return window.api.action('pick', { id: d.pick });
  if (d.part) return window.api.action('part', { id: d.part, n: 1 });
  if (d.pin) return window.api.action('pin', { id: d.pin });
  if (d.scale) return window.api.action('scale', { by: Number(d.scale) });
  if (d.ui === 'hide') return window.api.action('hide');
  if (d.ui === 'big') big = !big;
  if (d.tab) tab = d.tab;
  if (d.rarity) rarity = d.rarity;
  paint();
});
document.addEventListener('contextmenu', e => { const p = e.target.closest('[data-part]'); if (p) { e.preventDefault(); window.api.action('part', { id: p.dataset.part, n: -1 }); } });
window.api.on('data', d => { Data.set(d); paint(); });
window.api.on('live', s => { live = s; paint(); });
window.api.on('ui', u => { if (u.toggle) big = !big; if (u.scale) ui.scale = u.scale; paint(); });
// La ventana mide justo lo que ocupa el panel: el resto de la pantalla sigue siendo del juego
new ResizeObserver(() => { const r = $('#panel').getBoundingClientRect(); window.api.action('size', { h: Math.ceil(r.height) }); }).observe($('#panel'));
window.api.init().then(s => { Data.set(s.data); live = s.live; ui = s.ui; paint(); });
