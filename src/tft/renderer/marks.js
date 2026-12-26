// Marcas encima de las cartas de la tienda y de los aumentos. La ventana deja pasar los clics al juego
let live = null;

const CARD = { up: 27, down: 70, half: 64 };   // carta alrededor del centro de su ilustracion, con pantalla de 1280 de ancho

function shopMarks(k) {
  const l = live.layout;
  return live.marks.map((m, i) => {
    if (!m) return '';
    const cx = (l.x + i * l.pitch) * innerWidth, cy = l.y * innerWidth;
    return `<div class="mark w${m.comp ?? 'x'} ${m.up || m.strong ? 'up' : ''}" style="left:${cx - CARD.half * k}px;top:${cy - CARD.up * k}px;width:${CARD.half * 2 * k}px;height:${(CARD.up + CARD.down) * k}px"><b style="font-size:${10.5 * k}px">${m.up ? `Sube a ${stars(m.up)}` : m.comp == null ? 'Comodín' : `${m.got}/${m.need}`}</b></div>`;
  }).join('');
}

function offerMarks(k) {
  const cards = live.offer.map(ids => ids.map(id => Data.aug.get(id)).filter(Boolean).sort(byTier));
  const best = Math.min(...cards.map(c => (c.length ? TIERS.indexOf(c[0].tier) : 99)));
  return cards.map((c, i) => {
    const at = live.offerAt?.[i];
    if (!at) return '';
    // OP.GG no lo lista: se dice, para que no parezca que no se ha leido
    if (!c.length) return `<div class="amark" style="left:${at.x * innerWidth}px;top:${(at.y - at.size * 0.62) * innerWidth}px;font-size:${11 * k}px">Sin tier</div>`;
    const fit = c.map(a => live.helps[a.id]).find(n => n != null);
    return `<div class="amark ${TIERS.indexOf(c[0].tier) === best ? 'best' : ''}" style="left:${at.x * innerWidth}px;top:${(at.y - at.size * 0.62) * innerWidth}px;font-size:${11 * k}px">${c.map(a => tierTag(a.tier)).join(' o ')}${fit != null ? `<span>Encaja con ${esc(live.comps[fit].name)}</span>` : ''}</div>`;
  }).join('');
}

function paint() {
  const k = innerWidth / 1280;
  $('#marks').innerHTML = !live || !Data.aug ? '' : live.offer ? offerMarks(k) : live.visible && live.layout ? shopMarks(k) : '';
}

window.api.on('data', d => { Data.set(d); paint(); });
window.api.on('live', s => { live = s; paint(); });
window.api.init().then(s => { Data.set(s.data); live = s.live; paint(); });
