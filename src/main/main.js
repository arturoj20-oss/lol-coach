// TFT Coach: ventana con las composiciones del parche y overlay con el coach en directo
const { app, globalShortcut, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, shell, desktopCapturer } = require('electron');
const path = require('path');
const fs = require('fs');
const { initLog, log } = require('./log');
const { initOpgg } = require('./opgg');
const { TftData } = require('./data');
const { LiveCoach } = require('./live');
const { Tiers } = require('./tiers');
const { Insight } = require('./insight');
const { History } = require('./history');
const { LocalClaude } = require('./localclaude');
const { review } = require('./review');
const { gameFocused } = require('./game');

const RENDERER = path.join(__dirname, '..', 'renderer');
const ICON = path.join(__dirname, '..', 'assets', 'icon.png');
const EOG = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'TFT', 'Saved', 'Logs', 'TFTEoGStats.json');
const PANEL = { width: 232, height: 138, margin: 4 };   // panel del overlay, con una pantalla de 720 de alto
const SHORTCUTS = { 'Alt+C': () => overlay.webContents.send('ui', { toggle: true }), 'Alt+V': () => { hidden = !hidden; updateOverlay(live.state); } };
const DECKS_EVERY = 3 * 3600 * 1000;

let win = null, overlay = null, marks = null, hidden = false, moving = false, tray = null, exiting = false, demo = null;
let data = null, insight = null, learning = false, tiers = null, live = null, history = null, claude = null, dir = null, loadError = null;

const send = (channel, d) => { for (const w of [win, overlay, marks]) if (w && !w.isDestroyed()) w.webContents.send(channel, d); };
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

function createWindow() {
  win = new BrowserWindow({
    width: 1180, height: 760, minWidth: 900, minHeight: 600, show: false, icon: ICON, title: 'TFT Coach',
    backgroundColor: '#15181e', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.loadFile(path.join(RENDERER, 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  // Cerrar la ventana la manda a la bandeja
  win.on('close', e => { if (!exiting) { e.preventDefault(); win.hide(); } });
}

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
  const on = !!demo || (state.playing && readPrefs().showOverlay !== false), want = on && !hidden;
  if (!state.playing && !demo) hidden = false;
  shortcuts(on);
  for (const w of [marks, overlay]) {
    if (want && !w.isVisible()) {
      w.showInactive();
      w.setAlwaysOnTop(true, 'screen-saver');
      // Windows la recorta al crearla para no tapar la barra de tareas
      if (w === marks) w.setBounds(screen.getPrimaryDisplay().bounds);
    }
    if (!want && w.isVisible()) w.hide();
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
  scale: ({ by }) => { savePrefs({ scale: Math.min(1.4, Math.max(0.8, Math.round(((readPrefs().scale || 1) + Math.sign(by) * 0.1) * 10) / 10)) }); overlay.webContents.send('ui', { scale: uiScale() }); place(); },
  reset: () => live.reset(),
  // Revision con Claude: se guarda con la partida
  review: async ({ id }) => {
    const game = history.games.find(g => g.id === id);
    if (!game) throw new Error('No se encuentra esa partida');
    game.review = await review(claude, game, data, tiers);
    history.save();
    send('history', games());
  },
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
  if (learning || !insight.due || live.playing || !data.decks.length) return;
  learning = true;
  await insight.update(() => live.playing || exiting).catch(e => log(`Challenger: ${e.message}`));
  learning = false;
  insight.link(data.decks);
  send('data', snapshot());
}

function start() {
  dir = app.getPath('userData');
  initLog(dir);
  initOpgg(dir);
  data = new TftData(dir);
  tiers = new Tiers(dir);
  insight = new Insight(dir);
  history = new History(dir, EOG);
  history.read();
  claude = new LocalClaude(path.join(dir, 'claude'));
  live = new LiveCoach({ data, tiers, insight, dir, capture, focused: gameFocused, decode, eogFile: EOG });
  live.on('change', s => { send('live', s); updateOverlay(s); });
  live.on('game-over', () => { if (history.read()) send('history', games()); });
  ipcMain.handle('init', () => ({ data: snapshot(), history: games(), live: live.state, showOverlay: readPrefs().showOverlay !== false, ui: { scale: uiScale() } }));
  ipcMain.handle('action', (_, name, args) => { if (Object.hasOwn(ACTIONS, name)) return ACTIONS[name](args || {}); });
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('TFT Coach');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir', click: () => win.show() },
    { label: 'Salir', click: () => app.quit() },
  ]));
  tray.on('double-click', () => win.show());
  createWindow();
  createOverlay();
  createMarks();
  loadData();
  setInterval(loadData, DECKS_EVERY);
  setInterval(learn, 5 * 60 * 1000);
}

app.setName('TFT Coach');
app.setPath('userData', path.join(app.getPath('appData'), process.env.TFT_COACH_DIR || 'TFT Coach'));
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => win?.show());
  app.on('before-quit', () => { exiting = true; globalShortcut.unregisterAll(); live?.stop(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start);
}
