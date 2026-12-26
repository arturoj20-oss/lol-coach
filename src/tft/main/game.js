// Ventana de TFT en primer plano (solo se mira el titulo de la ventana activa, no el juego)
const { log } = require('./log');

let title = () => '';
try {
  const user32 = require('koffi').load('user32.dll');
  const GetForegroundWindow = user32.func('void * __stdcall GetForegroundWindow()');
  const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(void *hWnd, _Out_ uint16_t *text, int max)');
  title = () => {
    const buf = new Uint16Array(256);
    const n = GetWindowTextW(GetForegroundWindow(), buf, 256);
    return String.fromCharCode(...buf.subarray(0, Math.max(0, n)));
  };
} catch (e) {
  log(`ventana activa: koffi no disponible (${e.message})`);
}

function gameFocused() {
  try { return /^\s*(tft|teamfight tactics)\s*(client)?\s*$/i.test(title()); } catch { return false; }
}

module.exports = { gameFocused };
