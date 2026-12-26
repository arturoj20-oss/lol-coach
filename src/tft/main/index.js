// TFT dentro de LoL Coach: overlay con el coach en directo y datos de la pestaña TFT, que es un marco (iframe) de la
// ventana principal. No carga nada hasta que hace falta: al abrir la pestaña, en una sala de TFT o con el juego abierto
const { app, globalShortcut, BrowserWindow, ipcMain, nativeImage, screen, desktopCapturer } = require('electron');
const path = require('path');
const fs = require('fs');
const { initLog, log } = require('./log');
const { initOpgg } = require('./opgg');
const { TftData } = require('./data');
const { LiveCoach } = require('./live');
const { Tiers } = require('./tiers');
const { Insight } = require('./insight');
const { History } = require('./history');
const { Journal } = require('./journal');
const { LocalClaude } = require('../../main/localclaude');
const { review } = require('./review');
const { gameFocused } = require('./game');

const RENDERER = path.join(__dirname, '..', 'renderer');
const EOG = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'TFT', 'Saved', 'Logs', 'TFTEoGStats.json');
const PANEL = { width: 232, height: 138, margin: 4 };   // panel del overlay, con una pantalla de 720 de alto
const SHORTCUTS = { 'Alt+C': () => overlay.webContents.send('tft:ui', { toggle: true }), 'Alt+V': () => { hidden = !hidden; updateOverlay(live.state); } };
const DECKS_EVERY = 3 * 3600 * 1000;
const GAME_EVERY = 3000;   // ms entre miradas a si el juego esta abierto, mientras no ha arrancado

let frame = null, overlay = null, marks = null, bar = null, hidden = false, moving = false, exiting = false, demo = null, watch = null, getTheme = () => 'dark', enabled = () => false;
let data = null, insight = null, learning = false, tiers = null, live = null, history = null, journal = null, keepJournal = false, claude = null, dir = null, loadError = null;

// frame: el marco de la pestaña TFT; webContents.send solo llega al marco principal, que es el de LoL
const toTab = (channel, d) => { try { if (frame && !frame.isDestroyed()) frame.send(`tft:${channel}`, d); } catch { frame = null; } };
const send = (channel, d) => { toTab(channel, d); for (const w of [overlay, marks, bar]) if (w && !w.isDestroyed()) w.webContents.send(`tft:${channel}`, d); };
const readPrefs = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); } catch { return {}; } };
const savePrefs = patch => { try { fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ ...readPrefs(), ...patch }, null, 2)); } catch { } };

const snapshot = () => ({
  error: loadError, version: data.version || null,
  champions: Object.fromEntries(data.champions), items: Object.fromEntries(data.items), traits: Object.fromEntries(data.traits), decks: data.decks,
  augments: tiers.augments.map(a => ({ ...a, icon: data.augments.get(a.id)?.icon || a.image })), itemTiers: tiers.items, champTiers: tiers.champions, traitTiers: tiers.traits,
});
const games = () => ({ games: history.games, ai: claude.available() });

async function capture(width) {
  const display = screen.getPrimaryDisplay();
  const height = Math.round(width * display.size.height / display.size.width);
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width, height } });
  const img = (sources.find(s => s.display_id === String(display.id)) || sources[0])?.thumbnail;
  return img && !img.isEmpty() ? img : null;
}

const decode = file => {
  const img = nativeImage.createFromPath(file), { width, height } = img.getSize();
  return { w: width, h: height, data: img.toBitmap() };
};

// Recibe clics (para corregir las fichas) pero no el foco: el juego no se entera
function createOverlay() {
  overlay = new BrowserWindow({
    width: PANEL.width, height: PANEL.height, transparent: true, frame: false, resizable: false, maximizable: false, fullscreenable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setContentProtection(true);   // que no salga en las capturas que se analizan
  overlay.loadFile(path.join(RENDERER, 'overlay.html'));
  overlay.on('moved', () => {
    if (moving) return;
    const b = overlay.getBounds(), s = screen.getDisplayMatching(b).bounds, up = b.y + b.height / 2 > s.y + s.height / 2;
    savePrefs({ panel: { x: b.x, y: up ? b.y + b.height : b.y, up } });
  });
  place(PANEL.height);
}

// Barra de componentes, arriba a la izquierda: entre el boton de gestos y la ronda. Se puede arrastrar
function createBar() {
  bar = new BrowserWindow({
    width: 300, height: 34, transparent: true, frame: false, resizable: false, maximizable: false, fullscreenable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  bar.setAlwaysOnTop(true, 'screen-saver');
  bar.setContentProtection(true);
  bar.loadFile(path.join(RENDERER, 'items.html'));
  bar.on('moved', () => { if (!moving) { const { x, y } = bar.getBounds(); savePrefs({ bar: { x, y } }); } });
}

function placeBar(width, height) {
  if (exiting || bar.isDestroyed()) return;
  const { bounds } = screen.getPrimaryDisplay(), k = bounds.height / 720, saved = readPrefs().bar;
  const inside = saved && screen.getAllDisplays().some(d => saved.x >= d.bounds.x && saved.x < d.bounds.x + d.bounds.width && saved.y >= d.bounds.y && saved.y < d.bounds.y + d.bounds.height);
  moving = true;
  bar.setBounds({ ...(inside ? saved : { x: bounds.x + Math.round(46 * k), y: bounds.y + Math.round(3 * k) }), width, height });
  setTimeout(() => { moving = false; }, 50);
}

// Marcas sobre las cartas: ocupa toda la pantalla y deja pasar el raton
function createMarks() {
  marks = new BrowserWindow({
    ...screen.getPrimaryDisplay().bounds, transparent: true, frame: false, resizable: false, movable: false, fullscreenable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, show: false, enableLargerThanScreen: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  marks.setIgnoreMouseEvents(true);
  marks.setAlwaysOnTop(true, 'screen-saver');
  marks.setContentProtection(true);
  marks.loadFile(path.join(RENDERER, 'marks.html'));
}

const uiScale = () => Math.round(screen.getPrimaryDisplay().bounds.height / 720 * (readPrefs().scale || 1) * 100) / 100;

// Esquina a la que esta pegado el panel: abajo a la derecha, que el juego deja libre, o donde se haya arrastrado.
// En la mitad de abajo crece hacia arriba, y al reves
function place(h = overlay.isDestroyed() ? 0 : overlay.getBounds().height) {
  if (exiting || overlay.isDestroyed()) return;
  const { bounds } = screen.getPrimaryDisplay(), k = uiScale(), width = Math.ceil(PANEL.width * k), saved = readPrefs().panel;
  const spot = saved && screen.getAllDisplays().some(d => saved.x >= d.bounds.x && saved.x < d.bounds.x + d.bounds.width && saved.y >= d.bounds.y && saved.y <= d.bounds.y + d.bounds.height)
    ? saved : { x: bounds.x + bounds.width - width - Math.round(PANEL.margin * k), y: bounds.y + bounds.height - Math.round(PANEL.margin * k), up: true };
  moving = true;
  overlay.setBounds({ x: spot.x, y: spot.up ? spot.y - h : spot.y, width, height: h });
  setTimeout(() => { moving = false; }, 50);
}

// Atajos solo mientras se ve el overlay, para no quitarselos a otros programas
function shortcuts(on) {
  for (const [key, fn] of Object.entries(SHORTCUTS)) {
    if (on && !globalShortcut.isRegistered(key)) globalShortcut.register(key, fn);
    if (!on && globalShortcut.isRegistered(key)) globalShortcut.unregister(key);
  }
}

function updateOverlay(state) {
  if (!overlay || overlay.isDestroyed()) return;
  const on = enabled() && (!!demo || (state.playing && readPrefs().showOverlay !== false)), want = on && !hidden;
  if (!state.playing && !demo) hidden = false;
  shortcuts(on);
  for (const w of [marks, overlay, bar]) {
    const show = want && (w !== bar || readPrefs().showItems !== false);
    if (show && !w.isVisible()) {
      w.showInactive();
      w.setAlwaysOnTop(true, 'screen-saver');
      // Windows la recorta al crearla para no tapar la barra de tareas
      if (w === marks) w.setBounds(screen.getPrimaryDisplay().bounds);
    }
    if (!show && w.isVisible()) w.hide();
  }
}

const ACTIONS = {
  add: ({ id }) => live.adjust(id, 1),
  remove: ({ id }) => live.adjust(id, -1),
  part: ({ id, n }) => live.part(id, n < 0 ? -1 : 1),
  pick: ({ id }) => live.pick(id),
  pin: ({ id }) => live.pin(id),
  hide: () => { hidden = true; updateOverlay(live.state); },
  size: ({ h }) => { if (h > 20 && h < 4000) place(Math.round(h)); },
  itemsSize: ({ w, h }) => { if (w > 20 && w < 4000 && h > 10 && h < 4000) placeBar(Math.round(w), Math.round(h)); },
  items: ({ on }) => { savePrefs({ showItems: !!on }); updateOverlay(live.state); },
  scale: ({ by }) => { savePrefs({ scale: Math.min(1.4, Math.max(0.8, Math.round(((readPrefs().scale || 1) + Math.sign(by) * 0.1) * 10) / 10)) }); for (const w of [overlay, bar]) w.webContents.send('tft:ui', { scale: uiScale() }); place(); },
  reset: () => live.reset(),
  // Revision con Claude: se guarda con la partida
  review: async ({ id }) => {
    const game = history.games.find(g => g.id === id);
    if (!game) throw new Error('No se encuentra esa partida');
    game.review = await review(claude, game, data, tiers);
    history.save();
    send('history', games());
  },
  journal: ({ on }) => { keepJournal = !!on; savePrefs({ journal: keepJournal }); },
  overlay: ({ on }) => { savePrefs({ showOverlay: !!on }); updateOverlay(live.state); },
  // Overlay a la vista 20 s fuera de la partida, para colocarlo
  test: () => { clearTimeout(demo); demo = setTimeout(() => { demo = null; updateOverlay(live.state); }, 20000); updateOverlay(live.state); },
  reload: () => { loadData(); },
};

async function loadData() {
  try {
    if (!data.champions.size) await data.load();
    await Promise.all([data.loadDecks(), tiers.load()]);
    tiers.link(data);
    insight.link(data.decks);
    loadError = null;
  } catch (e) {
    log(`datos: ${e.message}`);
    loadError = 'No se han podido cargar los datos de TFT. Comprueba la conexión.';
  }
  send('data', snapshot());
  if (data.champions.size && !live.worker && !live.starting) {
    live.starting = true;
    await live.start().catch(e => { log(`coach: ${e.message}`); live.fail(e.message); }).finally(() => { live.starting = false; });
  }
  live.push();
}

// Partidas y guias de Challenger: despacio, cada pocos dias y nunca durante una partida
async function learn() {
  if (learning || !enabled() || !insight.due || live.playing || !data.decks.length) return;
  learning = true;
  await insight.update(() => live.playing || exiting).catch(e => log(`Challenger: ${e.message}`));
  learning = false;
  insight.link(data.decks);
  send('data', snapshot());
}

function start() {
  if (live || exiting || !enabled()) return;
  clearInterval(watch);
  dir = path.join(app.getPath('appData'), process.env.TFT_COACH_DIR || 'TFT Coach');
  fs.mkdirSync(dir, { recursive: true });
  initLog(dir);
  initOpgg(dir);
  data = new TftData(dir);
  tiers = new Tiers(dir);
  insight = new Insight(dir);
  history = new History(dir, EOG);
  history.read();
  claude = new LocalClaude(path.join(dir, 'claude'));
  live = new LiveCoach({ data, tiers, insight, dir, capture, focused: () => enabled() && gameFocused(), decode, eogFile: EOG });
  journal = new Journal(dir, id => data.champions.get(id)?.name || data.augments.get(id)?.name || id);
  keepJournal = readPrefs().journal === true;
  live.on('change', s => { send('live', s); updateOverlay(s); if (keepJournal) journal.add(s); });
  live.on('eog', () => { if (history.read()) { live.gameOver(); send('history', games()); } });
  createOverlay();
  createMarks();
  createBar();
  loadData();
  setInterval(() => { if (enabled()) loadData(); }, DECKS_EVERY);
  setInterval(learn, 5 * 60 * 1000);
}

// theme(): tema de la ventana ('dark' o 'light'); on(): el usuario ha activado TFT en Ajustes (config.tft)
function init({ theme, on }) {
  getTheme = theme;
  enabled = on;
  ipcMain.handle('tft:init', e => {
    start();
    if (!live) throw new Error('TFT está desactivado en Ajustes');
    if (e.senderFrame?.parent) frame = e.senderFrame;
    return { data: snapshot(), history: games(), live: live.state, showOverlay: readPrefs().showOverlay !== false, showItems: readPrefs().showItems !== false, journal: keepJournal, theme: getTheme(), ui: { scale: uiScale() } };
  });
  ipcMain.handle('tft:action', (_, name, args) => { if (live && Object.hasOwn(ACTIONS, name)) return ACTIONS[name](args || {}); });
  watch = setInterval(() => { if (enabled() && gameFocused()) start(); }, GAME_EVERY);
}

function stop() {
  exiting = true;
  clearInterval(watch);
  for (const key of Object.keys(SHORTCUTS)) globalShortcut.unregister(key);
  live?.stop();
}

module.exports = { init, start, stop, refresh: () => { if (live) updateOverlay(live.state); }, setTheme: () => toTab('theme', getTheme()) };
