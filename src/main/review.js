// Revision de una partida terminada con el Claude Code del equipo
const { closest } = require('./advisor');

const SYSTEM = `Eres un entrenador de Teamfight Tactics. Recibes en JSON una partida ya terminada: el puesto del jugador (1 es el mejor de 8),
su tablero final con estrellas y objetos, la composición del meta que más se le parece con lo que lleva normalmente, los tiers de sus objetos
y cuántos rivales acabaron con cada una de sus fichas. No sabes su oro, su nivel, sus aumentos ni qué pasó en cada ronda: no lo supongas.

Responde en español de España, en markdown sencillo (## para títulos, - para listas), breve:
## Qué funcionó
Uno o dos puntos.
## Qué mejorar
Los dos o tres más importantes, concretos: objetos mal repartidos, fichas clave sin mejorar, rasgos sin completar, composición disputada.
## Para la próxima
Una sola cosa que practicar.
Usa solo las cifras de los datos y di cuándo algo es una suposición.`;

function reviewInput(game, data, tiers) {
  const name = id => data.champions.get(id)?.name || id;
  const item = id => data.items.get(id)?.name || id;
  const tier = new Map(tiers.items.map(i => [i.id, i.tier]));
  const deck = closest(data.decks, game.board.map(b => b.id));
  const rivals = {};
  for (const b of game.board) { const n = game.others.filter(o => o.units.includes(b.id)).length; if (n > 1) rivals[name(b.id)] = n; }
  return {
    puesto: game.place, clasificatoria: game.ranked, minutos: Math.round(game.seconds / 60),
    tablero: game.board.map(b => ({ campeon: name(b.id), coste: data.champions.get(b.id)?.cost, estrellas: b.stars, objetos: b.items.map(i => ({ nombre: item(i), tier: tier.get(i) || null })) })),
    composicion_parecida: deck && {
      nombre: deck.name, puesto_medio: deck.avg,
      fichas: deck.units.map(u => ({ campeon: name(u.id), estrellas: u.stars, principal: u.core, objetos: u.items.map(item) })),
    },
    rivales_con_tus_fichas: rivals,
  };
}

const review = async (claude, game, data, tiers) =>
  claude.ask({ system: SYSTEM, prompt: JSON.stringify(reviewInput(game, data, tiers)), model: 'sonnet', effort: 'medium', timeoutMs: 120000 });

module.exports = { review, reviewInput };
