// Comprueba que la interfaz y el proceso principal hablan de lo mismo: canales declarados en main.js,
// preload.js y app.js, y acciones que usa la interfaz. El simulador no pasa por preload.js, asi que un
// canal olvidado solo se nota en la app real (paso en la 1.2.17). Lo ejecuta release.ps1; a mano: npm run check
const fs = require('fs');
const path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const strings = s => [...s.matchAll(/'([\w-]+)'/g)].map(m => m[1]);
const list = (file, re) => strings(re.exec(read(file))?.[1] || '');
const errors = [];

const main = list('main/main.js', /const CHANNELS = \[(.*?)\]/s);
const preload = list('main/preload.js', /const CHANNELS = \[(.*?)\]/s);
const app = list('renderer/app.js', /for \(const ch of \[(.*?)\]\)/s);
if (!main.length || !preload.length || !app.length) errors.push('no se han encontrado las listas de canales');
for (const c of new Set([...main, ...app])) if (!preload.includes(c)) errors.push(`canal «${c}» sin declarar en preload.js: no llega a la ventana`);
for (const c of main) if (!app.includes(c)) errors.push(`canal «${c}» sin escuchar en app.js`);

const views = fs.readdirSync(path.join(__dirname, '..', 'src/renderer/views')).filter(f => f.endsWith('.js')).map(f => `renderer/views/${f}`);
const used = new Set(['renderer/app.js', ...views].flatMap(f => [...read(f).matchAll(/action\('(\w+)'/g)].map(m => m[1])));
const cases = f => new Set([...read(f).matchAll(/case '(\w+)':/g)].map(m => m[1]));
const real = cases('main/companion.js'), mock = cases('renderer/mock-api.js');
for (const a of used) {
  if (!real.has(a)) errors.push(`acción «${a}» sin hacer en companion.js`);
  if (!mock.has(a)) errors.push(`acción «${a}» sin simular en mock-api.js`);
}
for (const e of errors) console.error(`MAL: ${e}`);
if (errors.length) process.exit(1);
console.log(`Interfaz comprobada: ${preload.length} canales y ${used.size} acciones`);
