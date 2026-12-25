// TFT Coach: ventana con las composiciones del parche y overlay con el coach en directo
const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, shell, desktopCapturer } = require('electron');
const path = require('path');
const fs = require('fs');
const { initLog, log } = require('./log');
const { initOpgg } = require('./opgg');
const { TftData } = require('./data');
const { LiveCoach } = require('./live');
const { Tiers } = require('./tiers');
const { History } = require('./history');
const { LocalClaude } = require('./localclaude');
const { review } = require('./review');
const { gameFocused } = require('./game');

const RENDERER = path.join(__dirname, '..', 'renderer');
const ICON = path.join(__dirname, '..', 'assets', 'icon.png');
const EOG = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'TFT', 'Saved', 'Logs', 'TFTEoGStats.json');
const OVERLAY = { width: 300, height: 560 };
const DECKS_EVERY = 3 * 3600 * 1000;

let win = null, overlay = null, tray = null, exiting = false, demo = null;
let data = null, tiers = null, live = null, history = null, claude = null, dir = null, loadError = null;

const send = (channel, d) => { for (const w of [win, overlay]) if (w && !w.isDestroyed()) w.webContents.send(channel, d); };
const readPrefs = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); } catch { return {}; } };
const savePrefs = patch => { try { fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ ...readPrefs(), ...patch }, null, 2)); } catch { } };

const snapshot = () => ({
  error: loadError, version: data.version || null,
  champions: Object.fromEntries(data.champions), items: Object.fromEntries(data.items), traits: Object.fromEntries(data.traits), decks: data.decks,
  augments: tiers.augments.map(a => ({ ...a, icon: data.augments.get(a.id)?.icon || a.image })), itemTiers: tiers.items, champTiers: tiers.champions,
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
  const { workArea } = screen.getPrimaryDisplay();
  const saved = readPrefs().overlay;
  const pos = saved && screen.getAllDisplays().some(d => saved.x >= d.bounds.x && saved.x < d.bounds.x + d.bounds.width && saved.y >= d.bounds.y && saved.y < d.bounds.y + d.bounds.height)
    ? saved : { x: workArea.x + workArea.width - OVERLAY.width - 16, y: workArea.y + Math.round(workArea.height * 0.22) };
  overlay = new BrowserWindow({
    ...OVERLAY, ...pos, transparent: true, frame: false, resizable: false, maximizable: false, fullscreenable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setContentProtection(true);   // que no salga en las capturas que se analizan
  overlay.loadFile(path.join(RENDERER, 'overlay.html'));
  overlay.on('moved', () => { const [x, y] = overlay.getPosition(); savePrefs({ overlay: { x, y } }); });
}

function updateOverlay(state) {
  if (!overlay || overlay.isDestroyed()) return;
  const want = !!demo || (state.playing && readPrefs().showOverlay !== false);
  if (want && !overlay.isVisible()) { overlay.showInactive(); overlay.setAlwaysOnTop(true, 'screen-saver'); }
  if (!want && overlay.isVisible()) overlay.hide();
}

const ACTIONS = {
  add: ({ id }) => live.adjust(id, 1),
  remove: ({ id }) => live.adjust(id, -1),
  part: ({ id, n }) => live.part(id, n < 0 ? -1 : 1),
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

function start() {
  dir = app.getPath('userData');
  initLog(dir);
  initOpgg(dir);
  data = new TftData(dir);
  tiers = new Tiers(dir);
  history = new History(dir, EOG);
  history.read();
  claude = new LocalClaude(path.join(dir, 'claude'));
  live = new LiveCoach({ data, tiers, dir, capture, focused: gameFocused, decode, eogFile: EOG });
  live.on('change', s => { send('live', s); updateOverlay(s); });
  live.on('game-over', () => { if (history.read()) send('history', games()); });
  ipcMain.handle('init', () => ({ data: snapshot(), history: games(), live: live.state, showOverlay: readPrefs().showOverlay !== false }));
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
  loadData();
  setInterval(loadData, DECKS_EVERY);
}

app.setName('TFT Coach');
app.setPath('userData', path.join(app.getPath('appData'), process.env.TFT_COACH_DIR || 'TFT Coach'));
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => win?.show());
  app.on('before-quit', () => { exiting = true; live?.stop(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start);
}
