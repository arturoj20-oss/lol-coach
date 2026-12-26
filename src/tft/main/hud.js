// Marcador: nivel, experiencia, oro, racha, tu vida, ronda y objetos sin equipar. Las cifras se comparan con muestras del
// propio juego (digits.json). Medidas de una captura de 1280x720, relativas a la tienda ya localizada
const { describe, dot, normalize, frame, REF, KNOWN } = require('./vision');

const DIGITS = require('./digits.json').map(([ch, v]) => ({ ch, v: normalize(Float32Array.from(v), 0) }));
const BOXES = { level: [256, 588, 24, 18], xp: [300, 588, 42, 18], odds: [414, 588, 24, 18], gold: [674, 588, 36, 20], stage: [508, 3, 34, 20], streak: [757, 585, 20, 18] };
const FLAME = [737, 588, 12, 12];                    // icono de la racha: naranja si ganas, azul si pierdes
const HEALTH = { x: 1189, w: 32, h: 18, from: 112, to: 536 };   // tu vida: la cifra grande de la lista de la derecha
const BAG = { x: 21.6, y: 188.5, pitch: 36, size: 25, slots: 10 };
const G = 12;
const MIN_DIGIT = 0.8, MIN_ITEM = 0.8;
// Experiencia que hace falta en cada nivel para subir al siguiente
const NEED = { 2: 2, 3: 6, 4: 10, 5: 20, 6: 36, 7: 60, 8: 68, 9: 68 };

// La palabra «nivel» cambia con el idioma del juego: el nivel sale de la experiencia que falta y, del 8 en adelante
// (8 y 9 piden lo mismo y 10 no pide), de la probabilidad de coste 2
const BY_NEED = [[68, null], [60, 7], [36, 6], [20, 5], [10, 4], [6, 3], [2, 2]];
const BY_ODDS = { 20: 8, 17: 9, 10: 10, 2: 11 };

const white = (img, x, y) => { const o = (y * img.w + x) * 4; return Math.min(img.data[o], img.data[o + 1], img.data[o + 2]); };
const color = (img, x, y) => { const o = (y * img.w + x) * 4; return Math.max(img.data[o], img.data[o + 1], img.data[o + 2]); };   // cifras de color

// Manchas claras de la zona, de izquierda a derecha: [x, y, ancho, alto]
function blobs(img, [X, Y, W, H], minH, tone = white) {
  let hi = 0;
  for (let y = Y; y < Y + H; y++) for (let x = X; x < X + W; x++) hi = Math.max(hi, tone(img, x, y));
  if (hi < 120) return [];
  const th = hi * 0.55, seen = new Uint8Array(W * H), out = [];
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
    if (seen[y * W + x] || tone(img, X + x, Y + y) < th) continue;
    let a = x, b = x, c = y, e = y;
    const q = [[x, y]];
    seen[y * W + x] = 1;
    while (q.length) {
      const [u, v] = q.pop();
      a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, v); e = Math.max(e, v);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const p = u + i, r = v + j;
        if (p < 0 || r < 0 || p >= W || r >= H || seen[r * W + p] || tone(img, X + p, Y + r) < th) continue;
        seen[r * W + p] = 1;
        q.push([p, r]);
      }
    }
    if (e - c + 1 >= minH) out.push([X + a, Y + c, b - a + 1, e - c + 1]);
  }
  return out.sort((p, q) => p[0] - q[0]);
}

function shape(img, [x, y, w, h], tone = white) {
  const v = new Float32Array(G * G), s = h / G, x0 = x + w / 2 - h / 2;
  for (let r = 0; r < G; r++) for (let c = 0; c < G; c++) {
    let t = 0;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const xx = Math.floor(x0 + (c + 0.25 + 0.5 * a) * s), yy = Math.floor(y + (r + 0.25 + 0.5 * b) * s);
      if (xx >= x && xx < x + w) t += tone(img, xx, yy);
    }
    v[r * G + c] = t / 4;
  }
  return normalize(v, 0);
}

function text(img, box, scale, minH = 7, tone = white) {
  let out = '';
  for (const b of blobs(img, box, Math.round(minH * scale), tone)) {
    const v = b[2] <= b[3] * 1.3 && shape(img, b, tone);
    if (!v) continue;
    let top = null;
    for (const d of DIGITS) { const s = dot(v, d.v); if (s > (top?.s ?? MIN_DIGIT)) top = { s, ch: d.ch }; }
    if (top) out += top.ch;
  }
  return out;
}

class HudReader {
  // items: [{ id, img }] con el icono de cada objeto
  constructor(items) {
    this.off = 0;   // desplazamiento de la barra de arriba y la columna de la izquierda
    this.items = items.map(t => ({ id: t.id, v: describe(t.img, t.img.w * 0.12, t.img.h * 0.12, t.img.w * 0.76, t.img.h * 0.76, 10, 10) })).filter(t => t.v);
  }

  // Lectura con la tienda donde estaba o, si no se ve, en el otro sitio habitual: { hud, layout } o null
  find(img, layout) {
    for (const l of [layout, ...KNOWN.filter(k => Math.abs(k.x - layout.x) > 0.01)]) { const hud = this.read(img, l); if (hud) return { hud, layout: l }; }
    return null;
  }

  // Tu vida. En la lista de jugadores solo la tuya esta en grande: las demas no se miran
  health(img, u) {
    const found = new Map();
    for (let y = HEALTH.from; y < HEALTH.to; y += 4) {
      const box = [img.w / 2 + (HEALTH.x - 640) * u + this.off, y * u, HEALTH.w * u, HEALTH.h * u].map(Math.round);
      if (box[0] + box[2] > img.w || box[1] + box[3] > img.h) continue;
      const big = blobs(img, box, Math.round(10 * u)).filter(b => b[1] > box[1] && b[1] + b[3] < box[1] + box[3]);
      if (!big.length || big.length > 3) continue;
      const t = text(img, box, u, 10);
      if (/^(100|[1-9]?\d)$/.test(t) && t !== '1' && t.length === big.length) found.set(Number(t), (found.get(Number(t)) || 0) + 1);
    }
    const [a, b] = [...found.entries()].sort((p, q) => q[1] - p[1]);
    return a && a[1] > (b?.[1] || 0) ? a[0] : null;
  }

  // Racha: positiva de victorias, negativa de derrotas
  streak(img, near, u) {
    const n = text(img, near(BOXES.streak), u);
    if (!/^\d{1,2}$/.test(n)) return null;
    const [x, y, w, h] = near(FLAME);
    let warm = 0;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const o = (j * img.w + i) * 4; warm += img.data[o + 2] - img.data[o]; }
    return warm > 0 ? Number(n) : -Number(n);
  }

  // { level, need, xp } en cualquier idioma, o null
  level(img, near, u) {
    const all = text(img, near(BOXES.xp), u);
    const plain = all.replace('/', '');
    const [need, exact] = BY_NEED.find(([n]) => plain.endsWith(String(n)) && /^(0|[1-9]\d?)$/.test(plain.slice(0, -String(n).length)) && Number(plain.slice(0, -String(n).length)) < n) || [];
    const xp = need ? Number(plain.slice(0, -String(need).length)) : null;
    const odds = /^\d{1,2}/.exec(text(img, near(BOXES.odds), u, 6, color))?.[0];
    // «36» puede ser 3/6 (nivel 3) o un x/36 (nivel 6) con la primera cifra perdida: lo aclara la tienda, 40 % de coste 2
    if (plain === '36' && odds !== '25') return odds === '40' ? { level: 6, need: 36, xp: null } : null;
    if (exact) return { level: exact, need, xp };
    const word = text(img, near(BOXES.level), u);
    const level = BY_ODDS[odds] || (/^([1-9]|10)$/.test(word) ? Number(word) : null);
    if (!level || (need && NEED[level] !== need)) return null;
    // «8/68» con el ultimo 8 mal leido: a nivel 8 y 9 siempre piden 68
    const rest = !need && NEED[level] === 68 ? /^(0|[1-9]\d?)6\d$/.exec(plain)?.[1] : null;
    return { level, need: NEED[level] || null, xp: need ? xp : rest != null && Number(rest) < 68 ? Number(rest) : null };
  }

  // { level, xp, need, gold, streak, health, stage: '3-2', bag: [id] }; null lo que no se ve
  read(img, layout) {
    const W = img.w, { u, x: X, y: Y, off } = frame(layout, W);
    const near = ([x, y, w, h]) => [X + (x - REF.x) * u, Y + (y - REF.y) * u, w * u, h * u].map(Math.round);
    const top = ([x, y, w, h], o) => [W / 2 + (x - 640) * u + o, y * u, w * u, h * u].map(Math.round);
    const lvl = this.level(img, near, u), gold = text(img, near(BOXES.gold), u), round = o => { const t = text(img, top(BOXES.stage, o), u); return /^[1-9][1-7]$/.test(t) ? `${t[0]}-${t[1]}` : null; };
    if (!lvl || !/^\d{1,3}$/.test(gold)) return null;   // tienda cerrada o tapada
    // La imagen entera puede estar desplazada (como la tienda) o solo la tienda: vale donde se lea la ronda
    let stage = null;
    for (const o of new Set([this.off, 0, off])) if ((stage = round(o))) { this.off = o; break; }
    return {
      ...lvl, gold: Number(gold), streak: this.streak(img, near, u), health: this.health(img, u),
      stage, bag: this.bag(img, u, this.off),
    };
  }

  // Objetos sin equipar, en la columna de la izquierda
  bag(img, u, off) {
    const out = [];
    for (let i = 0; i < BAG.slots; i++) {
      const cx = BAG.x * u + off, cy = img.h / 2 + (BAG.y + i * BAG.pitch - 360) * u;
      let top = null;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const k of [0.92, 1]) {
        const s = BAG.size * u * k * 0.88, v = describe(img, cx + dx - s / 2, cy + dy - s / 2, s, s, 10, 10);
        if (v) for (const t of this.items) { const score = dot(v, t.v); if (score > (top?.score ?? MIN_ITEM)) top = { score, id: t.id }; }
      }
      if (top) out.push(top.id);
    }
    return out;
  }
}

module.exports = { HudReader, NEED };
