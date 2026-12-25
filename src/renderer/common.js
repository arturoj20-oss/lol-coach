// Utilidades compartidas por la ventana y el overlay
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const dec = (v, n = 2) => Number(v).toFixed(n).replace('.', ',');
const pct = v => (v == null ? '–' : `${Math.round(v * 100)} %`);

const Data = {
  champions: {}, items: {}, traits: {}, decks: [],
  set(d) { Object.assign(this, d); },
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
const item = id => { const i = Data.items[id]; return i ? `<img class="item" src="${esc(i.icon)}" alt="${esc(i.name)}" title="${esc(i.name)}">` : ''; };
const stars = n => '★'.repeat(n);
const tierTag = t => `<span class="tier t-${esc(t)}">${esc(t || '–')}</span>`;

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act="add"], [data-act="remove"], [data-act="reset"]');
  if (t) window.api.action(t.dataset.act, { id: t.dataset.id });
});
