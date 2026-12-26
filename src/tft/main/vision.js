// Reconoce las cartas de la tienda comparando la captura con las ilustraciones oficiales (sin OCR y
// sin tocar el juego). Sin red ni Electron: trabaja con imagenes BGRA { w, h, data }.
const COLS = 14, ROWS = 9;
// Parte de la ilustracion que se compara: el centro, lejos del marco, del nombre y de los rasgos
const PATCH = { x: 0.3, y: 0.12, w: 0.4, h: 0.42 };
const ASPECT = 152 / 256;
const MIN_SCORE = 0.72;     // parecido minimo (correlacion, 1 = igual)
const MIN_MARGIN = 0.08;    // y ventaja sobre el segundo campeon distinto
const USUAL = { x: 0.33585, y: 0.50385, pitch: 0.10527, w: 0.0945 };   // medido en partidas reales
// Los dos sitios donde el juego pone la tienda en 16:9. Puede pasar de uno a otro en la misma partida
const KNOWN = [USUAL, { ...USUAL, x: 0.3014 }];
const SEARCH_W = 640;       // ancho al que se busca la tienda

// Medias por celda de un rectangulo: [B, G, R] por celda, normalizadas (media 0, norma 1) para que no
// importe el brillo (las cartas que no puedes pagar salen oscuras). null si el trozo es liso o se sale
function describe(img, x, y, w, h, cols = COLS, rows = ROWS) {
  if (x < 0 || y < 0 || x + w > img.w || y + h > img.h) return null;
  const n = cols * rows, out = new Float32Array(n * 3);
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor(y + h * r / rows), y1 = Math.max(y0 + 1, Math.floor(y + h * (r + 1) / rows));
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor(x + w * c / cols), x1 = Math.max(x0 + 1, Math.floor(x + w * (c + 1) / cols));
      let b = 0, g = 0, d = 0, k = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const i = (yy * img.w + xx) * 4;
        b += img.data[i]; g += img.data[i + 1]; d += img.data[i + 2]; k++;
      }
      const o = (r * cols + c) * 3;
      out[o] = b / k; out[o + 1] = g / k; out[o + 2] = d / k;
    }
  }
  return normalize(out);
}

function normalize(v, flat = 5) {
  let m = 0;
  for (const x of v) m += x;
  m /= v.length;
  let s = 0;
  for (let i = 0; i < v.length; i++) { v[i] -= m; s += v[i] * v[i]; }
  s = Math.sqrt(s);
  if (s / Math.sqrt(v.length) <= flat) return null;
  for (let i = 0; i < v.length; i++) v[i] /= s;
  return v;
}

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

function shrink(img, w) {
  const h = Math.round(img.h * w / img.w), data = new Uint8Array(w * h * 4);
  const fx = img.w / w, fy = img.h / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
    const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    let b = 0, g = 0, r = 0, k = 0;
    for (let yy = y0; yy < y1 && yy < img.h; yy++) for (let xx = x0; xx < x1 && xx < img.w; xx++) {
      const i = (yy * img.w + xx) * 4;
      b += img.data[i]; g += img.data[i + 1]; r += img.data[i + 2]; k++;
    }
    const o = (y * w + x) * 4;
    data[o] = b / k; data[o + 1] = g / k; data[o + 2] = r / k;
  }
  return { w, h, data };
}

// La misma descripcion sin color: las cartas que no puedes pagar salen en blanco y negro
function toGray(v) {
  const out = new Float32Array(v.length / 3);
  for (let i = 0; i < out.length; i++) out[i] = v[i * 3] * 0.114 + v[i * 3 + 1] * 0.587 + v[i * 3 + 2] * 0.299;
  return normalize(out, 0);
}

// Medidas de una captura de 1280x720 pasadas a esta: escala y desplazamiento lateral, segun donde este la tienda
const REF = { x: 429.9, y: 644.9, pitch: 134.75 };
function frame(layout, W) {
  const u = layout.pitch * W / REF.pitch, x = layout.x * W;
  return { u, x, y: layout.y * W, off: x - (W / 2 + (REF.x - 640) * u) };
}

class ShopReader {
  // templates: [{ id, img }] con la ilustracion completa de cada campeon
  constructor(templates) {
    const patch = (img, cols, rows) => describe(img, PATCH.x * img.w, PATCH.y * img.h, PATCH.w * img.w, PATCH.h * img.h, cols, rows);
    this.templates = templates.map(t => ({ id: t.id, fine: patch(t.img), coarse: patch(t.img, 7, 5) })).filter(t => t.fine && t.coarse);
    for (const t of this.templates) t.gray = toGray(t.fine);
    this.layout = null;   // en fracciones del ancho de la imagen: { x, y, pitch, w } (centro del trozo de la 1.a carta)
  }

  // Campeon que mejor encaja con la ilustracion de ancho w centrada en (cx, cy), probando alrededor
  match(img, cx, cy, w, reach = 2, scales = [0.97, 1, 1.03], sure = true, gray = false) {
    const pw = w * PATCH.w, ph = w * ASPECT * PATCH.h;
    const best = new Map();
    for (const s of scales) for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const c = describe(img, cx + dx - pw * s / 2, cy + dy - ph * s / 2, pw * s, ph * s), v = c && gray ? toGray(c) : c;
      if (!v) continue;
      for (const t of this.templates) {
        const score = dot(v, gray ? t.gray : t.fine);
        if (score > (best.get(t.id)?.score ?? -1)) best.set(t.id, { id: t.id, score, cx: cx + dx, cy: cy + dy, w: w * s });
      }
    }
    const [a, b] = [...best.values()].sort((p, q) => q.score - p.score);
    if (!a || (sure && (a.score < MIN_SCORE || a.score - (b?.score ?? 0) < MIN_MARGIN))) return null;
    return a;
  }

  // Busca las cinco cartas en fila y a la misma distancia en la parte baja de la pantalla. Lento (unos
  // segundos): solo hasta encontrarla. Devuelve la geometria o null
  locate(img) {
    // Lo normal: pantalla 16:9 con la interfaz sin escalar
    for (const l of KNOWN) { this.layout = l; if (this.read(img).filter(Boolean).length >= 3) return l; }
    this.layout = null;
    const small = shrink(img, SEARCH_W), k = img.w / SEARCH_W;
    const hits = [];
    for (let w = 44; w <= 130; w *= 1.09) {
      const pw = w * PATCH.w, ph = w * ASPECT * PATCH.h, step = Math.max(2, Math.round(pw / 14));
      for (let y = Math.floor(small.h * 0.68); y + ph < small.h; y += step) for (let x = 0; x + pw < small.w; x += step) {
        const v = describe(small, x, y, pw, ph, 7, 5);
        if (!v) continue;
        let top = 0;
        for (const t of this.templates) { const s = dot(v, t.coarse); if (s > top) top = s; }
        if (top > 0.7) hits.push({ cx: x + pw / 2, cy: y + ph / 2, w, score: top });
      }
    }
    // El mejor de cada zona, afinado en dos pasos (primero sin exigir nada: puede estar descentrado)
    hits.sort((a, b) => b.score - a.score);
    const spots = [];
    for (const h of hits) {
      if (spots.length >= 30) break;
      if (!spots.some(c => Math.abs(c.cx - h.cx) < h.w * 0.35 && Math.abs(c.cy - h.cy) < h.w * 0.25)) spots.push(h);
    }
    const cards = [];
    for (const h of spots) {
      const near = this.match(img, h.cx * k, h.cy * k, h.w * k, 3, [0.88, 0.94, 1, 1.06, 1.12], false);
      const m = near && this.match(img, near.cx, near.cy, near.w, 2, [0.96, 0.98, 1, 1.02, 1.04]);
      if (m && !cards.some(c => Math.abs(c.cx - m.cx) < m.w * 0.4 && Math.abs(c.cy - m.cy) < m.w * 0.3)) cards.push(m);
    }
    // Primera y quinta carta a la vista y al menos dos de las tres de en medio en su sitio
    let best = null;
    for (const a of cards) for (const e of cards) {
      const pitch = (e.cx - a.cx) / 4;
      if (pitch < a.w * 0.6 || pitch > a.w * 1.7) continue;
      const same = c => Math.abs(c.cy - a.cy) < a.w * 0.05 && Math.abs(c.w / a.w - 1) < 0.1;
      const row = [0, 1, 2, 3, 4].map(n => cards.find(c => same(c) && Math.abs(c.cx - a.cx - n * pitch) < pitch * 0.04)).filter(Boolean);
      const score = row.reduce((n, c) => n + c.score, 0);
      if (row.length >= 4 && score > (best?.score ?? 0)) best = { score, row, pitch, x: a.cx };
    }
    if (!best) return null;
    const mean = f => best.row.reduce((n, c) => n + f(c), 0) / best.row.length;
    this.layout = { x: best.x / img.w, y: mean(c => c.cy) / img.w, pitch: best.pitch / img.w, w: mean(c => c.w) / img.w };
    return this.layout;
  }

  // Los cinco huecos: id del campeon o null (vacio, tapado o sin reconocer)
  read(img) {
    const l = this.layout;
    if (!l) return null;
    return [0, 1, 2, 3, 4].map(i => {
      const at = [img, (l.x + i * l.pitch) * img.w, l.y * img.w, l.w * img.w];
      return (this.match(...at) || this.match(...at, 2, [0.97, 1, 1.03], true, true))?.id || null;
    });
  }
}

// ---------- Aumentos ----------
const ICON = 12;             // celdas por lado
const COARSE = 5;            // y en la primera pasada
const ICON_MIN = 0.82;
const CHOSEN_MIN = 0.8;
const TIE = 0.012;
const TWIN = 0.985;          // iconos casi iguales: no se pueden distinguir y se devuelven juntos

// Con color: los niveles de un mismo aumento (plata, oro, prismatico) solo cambian de tono
const icon = (img, x, y, size, cells = ICON) => describe(img, x, y, size, size, cells, cells);

// Los aumentos salen en tres cartas a la misma altura, con la segunda en el centro de la pantalla: se
// busca ahi un icono conocido y despues los otros dos, a la misma distancia a cada lado
class AugmentReader {
  constructor(templates) {
    this.groups = [];
    for (const t of templates) {
      const v = icon(t.img, 0, 0, Math.min(t.img.w, t.img.h));
      if (!v) continue;
      const twin = this.groups.find(g => dot(g.v, v) > TWIN);
      if (twin) twin.ids.push(t.id); else this.groups.push({ v, coarse: icon(t.img, 0, 0, Math.min(t.img.w, t.img.h), COARSE), ids: [t.id] });
    }
  }

  best(img, cx, cy, size, coarse = false) {
    const v = icon(img, cx - size / 2, cy - size / 2, size, coarse ? COARSE : ICON);
    let top = null;
    if (v) for (const g of this.groups) { const score = dot(v, coarse ? g.coarse : g.v); if (score > (top?.score ?? 0)) top = { score, ids: g.ids, cx, cy, size }; }
    return top;
  }

  // Ids de los iconos casi empatados con el mejor en ese sitio, el mejor primero
  close(img, p) {
    const v = icon(img, p.cx - p.size / 2, p.cy - p.size / 2, p.size);
    return this.groups.map(g => ({ ids: g.ids, score: dot(v, g.v) })).filter(g => g.score > p.score - TIE)
      .sort((a, b) => b.score - a.score).slice(0, 2).flatMap(g => g.ids);
  }

  around(img, p, reach, scales) {
    let top = null;
    const step = Math.max(1, p.size / 40);
    for (const s of scales) for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const m = this.best(img, p.cx + dx * step, p.cy + dy * step, p.size * s);
      if (m && m.score > (top?.score ?? 0)) top = m;
    }
    return top;
  }

  // Aumentos ya elegidos, junto a tu tablero. Solo se buscan los que te han ofrecido (ids): asi no se leen los de un rival
  chosen(img, layout, ids, off) {
    const groups = this.groups.filter(g => g.ids.some(id => ids.includes(id)));
    if (!groups.length) return [];
    const { u } = frame(layout, img.w), best = new Map();
    for (const size of [23, 25, 27]) for (let y = 159; y <= 169; y += 1.5) for (let x = 285; x <= 400; x += 1.5) {
      const s = size * u, v = icon(img, img.w / 2 + (x - 640) * u + off - s / 2, y * u - s / 2, s);
      if (v) for (const g of groups) { const score = dot(v, g.v); if (score > (best.get(g) ?? CHOSEN_MIN)) best.set(g, score); }
    }
    return [...best.keys()].map(g => g.ids.find(id => ids.includes(id)));
  }

  // Donde ya se vieron las cartas (at): basta con reconocer dos, la otra queda vacia
  readAt(img) {
    const got = this.at.map(p => this.around(img, { cx: p.x * img.w, cy: p.y * img.w, size: p.size * img.w }, 2, [0.97, 1, 1.03, 1.15]));
    return got.filter(m => m?.score >= ICON_MIN).length < 2 ? null : got.map(m => (m?.score >= ICON_MIN ? this.close(img, m) : []));
  }

  // Tres listas de ids (varias si comparten icono, vacia si no se reconoce) o null
  read(img) { return this.search(img) || (this.at ? this.readAt(img) : null); }

  search(img) {
    const small = shrink(img, SEARCH_W), k = img.w / SEARCH_W;
    const hits = [];
    for (let size = 26; size <= 100; size *= 1.12) {
      const step = Math.max(1, size / 12);
      for (let y = small.h * 0.18; y < small.h * 0.72; y += step) {
        const m = this.best(small, small.w / 2, y, size, true);
        if (m && m.score > 0.65) hits.push(m);
      }
    }
    const spots = [];
    for (const h of hits.sort((a, b) => b.score - a.score)) {
      if (spots.length < 5 && !spots.some(p => Math.abs(p.cy - h.cy) < h.size * 0.2 && Math.abs(p.size / h.size - 1) < 0.15)) spots.push(h);
    }
    for (const h of spots) {
      const near = this.around(img, { cx: h.cx * k, cy: h.cy * k, size: h.size * k }, 3, [0.94, 1, 1.06]);
      const mid = near && this.around(img, near, 1, [0.97, 1, 1.03]);
      if (!mid || mid.score < ICON_MIN) continue;
      let pair = null;
      for (let d = mid.size * 1.1; d < img.w * 0.36; d += mid.size / 14) {
        const a = this.best(img, mid.cx - d, mid.cy, mid.size, true), b = this.best(img, mid.cx + d, mid.cy, mid.size, true);
        const score = Math.min(a?.score ?? 0, b?.score ?? 0);
        if (score > (pair?.score ?? 0.5)) pair = { score, a, b };
      }
      if (!pair) continue;
      // La carta que tiene el raton encima se ve mas grande
      const [a, b] = [pair.a, pair.b].map(p => { const m = this.around(img, p, 2, [0.97, 1, 1.03]); return m.score >= ICON_MIN ? m : this.around(img, p, 4, [0.8, 0.87, 1.08, 1.15, 1.22]) || m; });
      if (a.score >= ICON_MIN && b.score >= ICON_MIN) {
        // Donde estan, en proporcion al ancho, para poder marcarlos
        this.at = [a, mid, b].map(p => ({ x: p.cx / img.w, y: mid.cy / img.w, size: mid.size / img.w }));
        return [a, mid, b].map(p => this.close(img, p));
      }
    }
    return null;
  }
}

module.exports = { ShopReader, AugmentReader, shrink, describe, dot, normalize, frame, REF, KNOWN };
