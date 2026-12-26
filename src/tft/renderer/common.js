// Utilidades compartidas por la ventana y el overlay
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const dec = (v, n = 2) => Number(v).toFixed(n).replace('.', ',');
const pct = v => (v == null ? '–' : `${Math.round(v * 100)} %`);

const Data = {
  champions: {}, items: {}, traits: {}, decks: [], augments: [], itemTiers: [], champTiers: [], traitTiers: [],
  set(d) {
    Object.assign(this, d);
    this.aug = new Map(this.augments.map(a => [a.id, a]));
    this.itemBy = new Map(this.itemTiers.map(i => [i.id, i]));
  },
  name(id) { return this.champions[id]?.name || id; },
  cost(id) { return this.champions[id]?.cost || 1; },
};

// Ficha: icono con el borde de su coste. act: accion al pulsarla
function unit(id, { cls = '', act = '', badge = '', tip = '' } = {}) {
  const c = Data.champions[id];
  const tag = act ? 'button' : 'span';
  return `<${tag} class="unit c${Math.min(5, Data.cost(id))} ${cls}" ${act ? `type="button" data-act="${act}"` : ''} data-id="${esc(id)}" title="${esc(tip || Data.name(id))}">
    ${c ? `<img src="${esc(c.icon)}" alt="${esc(c.name)}">` : esc(id)}${badge ? `<b>${esc(badge)}</b>` : ''}</${tag}>`;
}
const item = id => {
  const i = Data.items[id], t = Data.itemBy?.get(id)?.tier;
  return i ? `<img class="item" src="${esc(i.icon)}" alt="${esc(i.name)}" title="${esc(i.name)}${t ? ` (tier ${t})` : ''}">` : '';
};
const TIERS = ['OP', 'S', 'A', 'B', 'C', 'D', ''];
const RARITY = { silver: 'Plata', gold: 'Oro', prismatic: 'Prismático' };
const byTier = (a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier);
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const augIcon = a => `<img class="aug-ico" src="${esc(a.icon)}" alt="">`;
const stars = n => '★'.repeat(n);
const tierTag = t => `<span class="tier t-${esc(t)}">${esc(t || '–')}</span>`;

// En el overlay vale con apretar: se repinta a menudo y, si lo hace antes de soltar el raton, el clic se pierde
const PRESS = document.body.classList.contains('ov') ? 'pointerdown' : 'click';

document.addEventListener(PRESS, e => {
  if (e.button) return;
  const t = e.target.closest('[data-act="add"], [data-act="remove"], [data-act="reset"]');
  if (t) window.api.action(t.dataset.act, { id: t.dataset.id });
});
// Un icono que no carga no deja el dibujo de imagen rota
document.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.classList.add('broken'); }, true);
