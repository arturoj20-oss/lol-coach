// Tus partidas, del archivo que escribe el juego al terminar (solo guarda la ultima). De los demas
// jugadores solo se guarda el puesto y el tablero: ni nombres ni identificadores
const fs = require('fs');
const path = require('path');
const { log } = require('./log');

const MAX = 200;

const board = p => (p.boardPieces || []).map(b => ({ id: b.championName, stars: b.starLevel || 1, items: b.itemNames || [] }));

// Tu jugador: el que mas sale en los registros del juego (cuantos archivos y, si empatan, cuantas veces)
function findMe(players, logs) {
  const score = players.map(p => {
    const hits = p.PUUID ? logs.map(t => t.split(p.PUUID).length - 1) : [];
    return hits.filter(Boolean).length * 1e6 + hits.reduce((a, b) => a + b, 0);
  });
  const best = Math.max(...score);
  return best > 0 && score.filter(s => s === best).length === 1 ? score.indexOf(best) : -1;
}

function summary(json, logs, at) {
  const s = json.statsBlock, i = findMe(s.players, logs);
  if (i < 0) return null;
  const me = s.players[i];
  if (!(me.ffaStanding >= 1)) return { playing: true };   // al empezar la partida, el puesto es -1
  // El juego tambien escribe el archivo a mitad de partida, con el puesto y la vida de ese momento: solo ha acabado
  // si te has quedado sin vida o eres el ultimo en pie
  if (me.health > 0 && s.players.some((p, k) => k !== i && p.health > 0)) return { playing: true };
  return {
    id: json.gameId, at, ranked: !!json.isRanked, queue: json.queueType, set: s.setCoreName, seconds: s.gameLengthSeconds,
    place: me.ffaStanding, board: board(me),
    others: s.players.filter((_, k) => k !== i).map(p => ({ place: p.ffaStanding, units: board(p).map(b => b.id) })).sort((a, b) => a.place - b.place),
  };
}

class History {
  constructor(dir, eogFile) {
    this.file = path.join(dir, 'history.json');
    this.eogFile = eogFile;
    this.games = [];
    try { this.games = JSON.parse(fs.readFileSync(this.file, 'utf8')).filter(g => g.place >= 1); } catch { }
  }

  // Lee la ultima partida terminada. Devuelve true si es nueva
  read() {
    try {
      if (!this.eogFile || !fs.existsSync(this.eogFile)) return false;
      const json = JSON.parse(fs.readFileSync(this.eogFile, 'utf8'));
      if (!json.gameId || this.games.some(g => g.id === json.gameId)) return false;
      const dir = path.dirname(this.eogFile);
      const logs = fs.readdirSync(dir).filter(f => /^TFT.*\.log$/.test(f)).map(f => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } });
      const game = summary(json, logs, fs.statSync(this.eogFile).mtimeMs);
      if (!game) { log('historial: no se sabe cuál es tu jugador'); return false; }
      if (game.playing) return false;
      this.games = [game, ...this.games].sort((a, b) => b.at - a.at).slice(0, MAX);
      this.save();
      return true;
    } catch (e) { log(`historial: ${e.message}`); return false; }
  }

  save() { try { fs.writeFileSync(this.file, JSON.stringify(this.games)); } catch (e) { log(`historial: ${e.message}`); } }
}

module.exports = { History, summary, findMe };
