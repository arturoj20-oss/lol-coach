// Junta las partidas leidas por tools/tft/vod.js en decisions.json, que usa la app, y entrena el modelo de oro:
// node tools/tft/decisions.js <carpeta pro> <vods.json con el puesto de cada partida, o -> <carpeta con los .json>...
// Sin nombres ni enlaces: solo las rondas
const fs = require('fs');
const path = require('path');
const { extract, toRows } = require('../../src/tft/main/decisions');
const { train } = require('../../src/tft/main/model');

const [out, info, ...dirs] = process.argv.slice(2);
const places = new Map(info && info !== '-' ? JSON.parse(fs.readFileSync(info, 'utf8')).map(v => [v.id, v.p]) : []);
const costs = new Map(JSON.parse(fs.readFileSync(path.join(out, 'costs.json'), 'utf8')));
const rows = [];
let games = 0;
for (const f of dirs.flatMap(d => fs.readdirSync(d).filter(n => n.endsWith('.json')).map(n => path.join(d, n)))) {
  // Una retransmision trae varias partidas; las que empiezan o acaban a medias no valen
  const found = extract(JSON.parse(fs.readFileSync(f, 'utf8')).rows, id => costs.get(id) ?? null).filter(g => g.rounds.length >= 15);
  const place = places.get(path.basename(f, '.json')) ?? null;
  for (const g of found) rows.push(...toRows(g, ++games, found.length === 1 ? place : null));
}
const trees = train(rows.filter(r => r.x && r.level < 10 && r.stage >= '2-1' && r.stage <= '6-1'));
// Con tres decimales basta
const short = t => (Array.isArray(t) ? t.map(v => Number(v.toFixed(3))) : { ...t, l: short(t.l), r: short(t.r) });
fs.writeFileSync(path.join(out, 'decisions.json'), JSON.stringify({ at: Date.now(), games, rows: rows.map(({ x, y, ...r }) => r), trees: trees && trees.map(short) }));
console.log(games, 'partidas,', rows.length, 'rondas');
