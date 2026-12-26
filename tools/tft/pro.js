// Actualiza a mano la base de partidas de Challenger: npm run pro -- <carpeta de datos>
const { ProDb } = require('../../src/tft/main/pro');
const dir = process.argv[2];
if (!dir) { console.log('Falta la carpeta de datos'); process.exit(1); }
const db = new ProDb(dir);
db.update({ progress: (n, total) => { if (n % 10 === 0) console.log(`${n} jugadores, ${total} partidas`); } }).then(r => console.log(r));
