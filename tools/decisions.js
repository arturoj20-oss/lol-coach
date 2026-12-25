// Junta las partidas leidas por tools/vod.js en decisions.json, que usa la app:
// node tools/decisions.js <carpeta con los .json> <carpeta pro> [vods.json con el puesto de cada partida]
// Sin nombres ni enlaces: solo las rondas
const fs = require('fs');
const path = require('path');
const { extract, toRows } = require('../src/main/decisions');

const [dir, out, info] = process.argv.slice(2);
const places = new Map(info ? JSON.parse(fs.readFileSync(info, 'utf8')).map(v => [v.id, v.p]) : []);
const costs = new Map(JSON.parse(fs.readFileSync(path.join(out, 'costs.json'), 'utf8')));
const rows = [];
let games = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const found = extract(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).rows, id => costs.get(id) ?? null).sort((a, b) => b.rounds.length - a.rounds.length)[0];
  if (!found || found.rounds.length < 15) { console.log(f, 'descartada'); continue; }
  rows.push(...toRows(found, ++games, places.get(path.basename(f, '.json')) ?? null));
}
fs.writeFileSync(path.join(out, 'decisions.json'), JSON.stringify({ at: Date.now(), games, rows }));
console.log(games, 'partidas,', rows.length, 'rondas');
