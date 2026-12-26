// Saca las decisiones de una partida grabada: electron tools/tft/vod.js <video> <carpeta de datos> <salida.json>
// Tambien retransmisiones: el video puede ser un .txt con la direccion (yt-dlp -g; Electron no
// admite direcciones como argumento) y no se guarda nada; --from=s y --for=s eligen el tramo.
// Necesita ffmpeg. Lee un fotograma cada 0,7 s, igual que la app en directo
const { app, nativeImage } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ShopReader, AugmentReader } = require('../../src/tft/main/vision');
const { HudReader } = require('../../src/tft/main/hud');
const { extract } = require('../../src/tft/main/decisions');

const [file, dir, out] = process.argv.slice(-3);
const video = file.endsWith('.txt') ? fs.readFileSync(file, 'utf8').trim() : file;
const opt = name => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1];
const span = [...(opt('from') ? ['-ss', opt('from')] : []), ...(opt('for') ? ['-t', opt('for')] : [])];
const W = 1280, H = 720, SIZE = W * H * 4;
app.setPath('userData', path.join(app.getPath('temp'), `tft-vod-${process.pid}`));

app.whenReady().then(async () => {
  const cache = path.join(dir, 'cache', 'tft');
  const newest = kind => path.join(cache, fs.readdirSync(cache).filter(f => f.startsWith(`${kind}-`)).sort().at(-1));
  const load = kind => fs.readdirSync(newest(kind)).map(f => {
    const img = nativeImage.createFromPath(path.join(newest(kind), f)), { width, height } = img.getSize();
    return { id: path.basename(f, '.png'), img: { w: width, h: height, data: img.toBitmap() } };
  }).filter(t => t.img.w);
  const set = JSON.parse(fs.readFileSync(path.join(cache, 'set.json'), 'utf8')), cost = new Map(set.champion.map(c => [c.id, c.cost]));
  const shop = new ShopReader(load('splash')), augments = new AugmentReader(load('augment')), hudReader = new HudReader(load('item'));
  const rows = [], offered = new Set();   // lecturas en bruto: la logica se puede repetir sin volver a leer el video
  let frames = 0, seen = 0, hidden = 0, gap = 0;

  const frame = data => {
    frames++;
    const img = { w: W, h: H, data };
    if (!shop.layout) { if (frames % 6 || !shop.locate(img)) return; }
    const found = hudReader.find(img, shop.layout), raw = found?.hud;
    if (found) shop.layout = found.layout;
    if (!raw) {
      // Mucho rato sin marcador: otro encuadre. Igual que en la app, se vuelve a buscar la tienda
      if (++gap % 40 === 0) { const old = shop.layout; if (!shop.locate(img)) shop.layout = old; }
      if (++hidden % 3) return;
      const o = augments.read(img);
      if (!o) return;
      o.flat().forEach(id => offered.add(id));
      if (JSON.stringify(rows.at(-1)?.offer) !== JSON.stringify(o)) rows.push({ offer: o });
      return;
    }
    gap = 0;
    const row = { hud: raw, slots: shop.read(img) };
    if (++seen % 9 === 0 && offered.size) row.chosen = augments.chosen(img, shop.layout, [...offered], hudReader.off);
    rows.push(row);
  };

  const ff = spawn('ffmpeg', ['-v', 'error', '-threads', '2', '-skip_frame', 'noref', ...span, '-i', video, '-vf', `fps=10/7,scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'bgra', '-'], { windowsHide: true });
  let buf = [], len = 0;
  for await (const chunk of ff.stdout) {
    buf.push(chunk); len += chunk.length;
    if (len < SIZE) continue;
    let all = Buffer.concat(buf);
    while (all.length >= SIZE) { frame(all.subarray(0, SIZE)); all = all.subarray(SIZE); }
    buf = [all]; len = all.length;
  }
  const games = extract(rows, id => cost.get(id) ?? null);
  fs.writeFileSync(out, JSON.stringify({ frames, seen, layout: shop.layout, games, rows }));
  console.log(path.basename(out), 'fotogramas', frames, 'con marcador', seen, 'partidas', games.length, games.map(g => `${g.rounds.length} rondas, nivel ${g.rounds.at(-1).levelEnd}`).join(' | '));
  app.exit();
}).catch(e => { console.log(e); app.exit(1); });
