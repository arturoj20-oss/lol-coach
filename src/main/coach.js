// Coach con IA (Claude): analisis post-partida y consejo de picks/baneos en la seleccion.
// Dos formas de llamarlo (config.ai):
// - 'local': Claude Code instalado en el equipo, con la suscripcion del usuario (por defecto)
// - 'api': API de Anthropic con la clave de %APPDATA%\LoL Coach\anthropic-key.txt
// Sin ninguna de las dos el resto de la app funciona igual.
const fs = require('fs');
const path = require('path');
const Anthropic = require('@anthropic-ai/sdk');
const { LocalClaude } = require('./localclaude');
const { runeChoices } = require('./draft');
const { ROLE_NAMES } = require('./util');

const MODEL = 'claude-opus-5-5';

const SYSTEM = `Eres un entrenador de League of Legends que analiza partidas de un jugador de nivel Esmeralda.
Recibes en JSON las estadísticas de una partida suya: resumen, rival de línea, diferencias de oro/XP/CS
minuto a minuto contra ese rival, muertes con minuto y posición en el mapa (coordenadas 0-14870; la base azul
está abajo a la izquierda), comparación con su media y avisos ya detectados.

Responde en español de España, en markdown sencillo (títulos con ##, listas con -), con:
## Resumen
Dos o tres frases sobre cómo fue la partida y en qué momento se decidió.
## Qué mejorar
Tres puntos concretos y accionables, apoyados en los datos (cita minutos y cifras).
## Qué mantener
Uno o dos puntos positivos.
Sé directo y no repitas los datos sin interpretarlos. No inventes información que no esté en los datos.`;

const DRAFT_SYSTEM = `Eres un entrenador de League of Legends que ayuda en la selección de campeones a un jugador
de nivel Esmeralda. Recibes en JSON el estado de la selección: la fase (baneos o picks y si es su turno), su rol,
los campeones aliados con su rol, los enemigos ya visibles, los baneos, su pool de campeones con partidas y
porcentaje de victorias, los picks que recomienda la app (puntuación y motivos basados en OP.GG y su historial)
y los baneos recomendados. Si ya tiene campeón, también las piedras angulares más jugadas con él (runas_mas_jugadas).

Lo va a leer en unos segundos durante la selección: sé muy breve. Responde en español de España, en markdown
sencillo (títulos con ##, listas con -), con estas secciones:
## Baneo
Solo si la fase es de baneos: un campeón y por qué en una línea, y una alternativa. Si ya pasaron los baneos, omite la sección.
Si viene baneo_automatico, la app va a banear a ese campeón: di solo por qué conviene, en una línea.
## Pick
Los dos mejores campeones para ESTA partida (pueden coincidir o no con los de la app), una línea cada uno con el
motivo concreto: rivales, composición, tipo de daño, su soltura con el campeón. Si ya ha bloqueado, valora su pick.
## Runas
Solo si viene runas_mas_jugadas: elige UNA de esa lista, nunca otra, la que mejor funcione contra los campeones enemigos
visibles. Una línea con el motivo concreto (aguante, movilidad, alcance, control o daño de los rivales, y tu rival de línea)
y otra con cuándo sería mejor la segunda opción. Ten en cuenta las cifras: con pocas partidas o diferencias de 1 o 2 puntos
no demuestran nada, y las de fuentes distintas no se comparan entre sí; si nada en los rivales pide otra cosa, la más jugada.
Si la lista solo tiene una, confírmala en una línea. Con rivales sin revelar, di que es provisional.
## Plan
Dos o tres puntos sobre cómo jugar la composición: condición de victoria, qué rival vigilar, fuerza en la partida
temprana o tardía.
Usa solo las cifras que vengan en los datos; lo demás, razónalo con conocimiento general del juego sin inventar
porcentajes. Si faltan enemigos por revelar, dilo y céntrate en lo que hay.
Si has escrito la sección Runas, añade al final del todo una línea aparte con el id de la elegida, así: RUNA=1234`;

const PLAN_SYSTEM = `Eres un entrenador de League of Legends. Recibes en JSON las tendencias de un jugador en un rol: cada métrica con
su media, la de sus rivales directos en esas mismas partidas (gente de su nivel), la de sus victorias y sus derrotas,
y la de sus 10 últimas partidas; además, sus tramos de la partida (parte de los duelos que gana a su rival directo, 0,5 = igualados),
sus campeones principales frente al resto, sus objetivos personales y sus rutas de jungla si juega ahí. Adapta los consejos a su rol.

Responde en español de España, en markdown sencillo (títulos con ##, listas con -), con:
## Tu prioridad
Lo único que más le conviene trabajar ahora y por qué, con las cifras.
## Cómo practicarlo
Tres pasos concretos para sus próximas 10 partidas: antes, durante y al revisar la partida.
## No te preocupes por
Una o dos cosas que ya hace bien.
Sé directo. Que una cifra sea peor en las derrotas no demuestra que sea la causa: perder también la empeora. Con pocas
partidas, dilo. No inventes cifras ni tiempos del juego que no estén en los datos.`;

class Coach {
  constructor(dir, champions, config) {
    this.keyFile = path.join(dir, 'anthropic-key.txt');
    this.champions = champions;
    this.config = config;
    this.local = new LocalClaude(path.join(dir, 'claude'));
  }

  key() {
    try { return fs.readFileSync(this.keyFile, 'utf8').trim(); } catch { return ''; }
  }

  hasKey() {
    return this.key().startsWith('sk-ant-');
  }

  // Comprueba la clave con una peticion minima antes de guardarla
  async saveKey(value) {
    const client = new Anthropic({ apiKey: value.trim() });
    await client.models.retrieve(MODEL);
    fs.writeFileSync(this.keyFile, value.trim(), 'utf8');
  }

  removeKey() {
    fs.rmSync(this.keyFile, { force: true });
  }

  status() {
    const mode = this.config.get().ai === 'api' ? 'api' : 'local';
    const local = this.local.available();
    const api = this.hasKey();
    return { mode, local, api, ready: mode === 'local' ? local : api, autoDraft: this.config.get().autoDraftCoach ?? mode === 'local' };
  }

  // Llama a Claude por la via elegida y devuelve el texto
  async run({ system, input, model, effort, timeoutMs }) {
    const { mode, ready } = this.status();
    if (mode === 'local') {
      if (!ready) throw new Error('No se encuentra Claude Code en este equipo. Instálalo o usa una clave de Anthropic en Ajustes');
      return this.local.ask({ system, prompt: JSON.stringify(input), model, effort, timeoutMs });
    }
    if (!ready) throw new Error('Añade tu clave de Anthropic en Ajustes para usar el coach con IA');
    const client = new Anthropic({ apiKey: this.key() });
    let response;
    try {
      response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort },
        system,
        messages: [{ role: 'user', content: JSON.stringify(input) }],
      });
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) throw new Error('La clave de Anthropic no es válida');
      if (error instanceof Anthropic.RateLimitError) throw new Error('Demasiadas peticiones a la IA, prueba en un rato');
      if (error instanceof Anthropic.APIError) throw new Error(`Error de la IA (${error.status}): ${error.message}`);
      throw error;
    }
    if (response.stop_reason === 'refusal') throw new Error('La IA no ha podido responder a esto');
    const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    if (!text) throw new Error('La IA no ha devuelto ninguna respuesta');
    return text;
  }

  async analyze(analysis) {
    const name = id => this.champions.name(id) || String(id);
    const s = analysis.summary;
    const input = {
      partida: {
        cola: s.queue, campeon: name(s.championId), rol: s.role, resultado: s.win ? 'victoria' : 'derrota',
        duracion_min: Math.round(s.durationSec / 60), kda: `${s.kills}/${s.deaths}/${s.assists}`,
        cs: s.cs, cs_min: s.csPerMin, vision: s.visionScore, participacion: s.killParticipation, dano: s.damage,
        objetos: s.items.filter(Boolean).map(id => this.champions.ddragon?.items?.[id]?.name || id),
      },
      rival_de_linea: analysis.opponent ? name(analysis.opponent.championId) : null,
      al_minuto_10: analysis.at10, al_minuto_15: analysis.at15,
      diferencias_por_minuto: analysis.timeline,
      muertes: analysis.deaths.map(d => ({ minuto: Math.round(d.t / 6) / 10, x: d.x, y: d.y, asesino: d.killerChampionId ? name(d.killerChampionId) : 'torre/súbdito' })),
      comparacion_con_tu_media: analysis.comparison,
      avisos: analysis.tips,
      objetivos_epicos: (analysis.objectives || []).map(o => ({ objetivo: o.key, minuto: Math.round(o.t / 6) / 10, equipo: o.ally ? 'tuyo' : 'rival', participaste: o.took, moriste_justo_antes: o.diedBefore })),
      objetivos_personales: (analysis.goals || []).map(g => ({ nombre: g.label, meta: g.target, valor: g.value, cumplido: g.met })),
    };
    return { text: await this.run({ system: SYSTEM, input, model: 'opus', effort: 'medium' }) };
  }

  // Plan de practica con las tendencias de Entrenar
  async trainingPlan(report) {
    if (report.games < report.minGames) throw new Error(`Hacen falta al menos ${report.minGames} clasificatorias en este rol`);
    const r = v => v == null ? null : Math.round(v * 100) / 100;
    const input = {
      rol: ROLE_NAMES[report.role] || report.role, partidas: report.games, victorias: report.wins,
      metricas: report.metrics.map(m => ({
        nombre: m.label, mejor_si: m.up ? 'sube' : 'baja', tu_media: r(m.me), rivales: r(m.rival),
        en_victorias: r(m.win), en_derrotas: r(m.loss), ultimas_10: r(m.recent),
      })),
      tramos: report.phases.filter(p => p.score != null).map(p => ({
        minutos: p.to ? `${p.from}-${p.to}` : `${p.from}+`, partidas: p.games, duelos_ganados: r(p.score), oro_por_minuto_contra_rival: r(p.gold),
        diferencias_claras: p.metrics.filter(m => Math.abs(m.t) >= 2).map(m => ({ nombre: m.label, tu_media: r(m.me), rivales: r(m.rival), a_favor: m.t > 0 })),
      })),
      campeones: { principales: report.pool.top.map(c => ({ campeon: this.champions.name(c.championId), partidas: c.games, victorias: c.wins })), resto: report.pool.rest, distintos_en_las_ultimas: report.pool.recent },
      objetivos: report.goals.map(g => ({ nombre: g.label, meta: g.target, cumplido: `${g.last.filter(x => x.met).length} de ${g.last.length}` })),
      rutas: report.routes ? { campeon: this.champions.name(report.routes.championId), lado_azul: report.routes[100], lado_rojo: report.routes[200] } : null,
    };
    return { text: await this.run({ system: PLAN_SYSTEM, input, model: 'opus', effort: 'medium' }) };
  }

  // Consejo de baneo y pick con el estado de la seleccion. Solo campeones y roles: nunca nombres de jugadores
  // stage: momento de la seleccion (draftcoach.js)
  // Devuelve { text, runes }; runes: { championId, keystone, name } de la piedra angular que recomienda, o null
  async draftAdvice(draft, recs, pool, stage = 'manual', autoBan = null) {
    if (!draft?.active) throw new Error('No estás en la selección de campeones');
    const name = id => (id > 0 ? this.champions.name(id) || String(id) : null);
    const role = r => ROLE_NAMES[r] || r || 'desconocido';
    // Por si la lista de picks aun no se ha recalculado: fuera los ya baneados o elegidos
    const gone = new Set([...draft.bans.ally, ...draft.bans.enemy, ...draft.enemies.map(e => e.championId), ...draft.allies.filter(a => !a.isMe).map(a => a.championId)]);
    const matchup = draft.matchup?.me === draft.myChampionId ? draft.matchup : null;
    const perk = id => this.champions.ddragon?.runes?.[id]?.name || String(id);
    // Runas solo con algun rival a la vista: se eligen contra ellos
    const choices = draft.enemies.some(e => e.championId) && draft.myChampionId && draft.build?.championId === draft.myChampionId ? runeChoices(draft.build) : [];
    const SOURCE = { opgg: 'OP.GG', ugg: 'U.GG', otp: 'mains Master+' };
    const input = {
      fase: stage === 'final' ? 'todo elegido: céntrate en las runas y el plan'
        : stage === 'ban' || draft.turn === 'ban' ? 'baneos (te toca banear)' : draft.turn === 'pick' ? 'picks (te toca elegir)' : draft.phase || 'selección',
      tu_rol: role(draft.role),
      tu_campeon: name(draft.myChampionId), bloqueado: draft.locked,
      tu_enfrentamiento: matchup ? { rival: name(matchup.vs), victorias: `${Math.round(matchup.winRate * 1000) / 10}%`, partidas: matchup.games, fuente: 'U.GG Esmeralda+' } : null,
      aliados: draft.allies.filter(a => !a.isMe).map(a => ({ rol: a.position ? role(a.position) : 'sin asignar', campeon: name(a.championId) || 'eligiendo' })),
      enemigos: draft.enemies.map(e => name(e.championId) || 'sin revelar'),
      baneos: { aliados: draft.bans.ally.map(name), enemigos: draft.bans.enemy.map(name) },
      runas_mas_jugadas: choices.length ? choices.map(c => ({
        id: c.keystone, piedra_angular: perk(c.keystone), build: c.label, resto_de_la_pagina: c.perks.slice(1, 6).map(perk),
        datos: c.sources.map(s => ({ fuente: SOURCE[s.source] || s.source, partidas: s.games, victorias: s.winRate != null ? `${Math.round(s.winRate * 1000) / 10}%` : null, ...(s.vs ? { solo_contra: name(s.vs) } : {}) })),
      })) : null,
      tu_pool_en_el_rol: pool.map(p => ({ campeon: name(p.championId), partidas: p.games, victorias: `${Math.round(p.wins / p.games * 100)}%` })),
      picks_recomendados_por_la_app: draft.picks.filter(p => !gone.has(p.championId)).map(p => ({
        campeon: name(p.championId), puntuacion: p.score, tier: p.metaTier,
        victorias_meta: p.metaWinRate != null ? `${Math.round(p.metaWinRate * 1000) / 10}%` : null, motivos: p.reasons,
      })),
      baneo_automatico: autoBan,
      baneos_recomendados: recs ? {
        mejores_para_esta_seleccion: (recs.best?.items || []).map(i => `${i.name}: ${i.tip}`),
        titulos: [recs.global?.title, recs.mine?.title, recs.counter?.title].filter(Boolean),
        global: (recs.global?.items || []).map(i => `${i.name} (${i.text})`),
        para_ti: (recs.mine?.items || []).map(i => `${i.name} (${i.text})`),
        contra_tu_campeon_preferido: (recs.counter?.items || []).map(i => `${i.name} (${i.text})`),
      } : null,
    };
    const out = await this.run({ system: DRAFT_SYSTEM, input, model: 'sonnet', effort: 'low', timeoutMs: 60000 });
    // La marca RUNA=id es para el boton de la tarjeta: no se ensena, y solo vale si es una de la lista
    const mark = /^[\s*`-]*RUNA\s*=\s*(\d+)[\s*`.]*$/gim;
    const id = Number([...out.matchAll(mark)].pop()?.[1]);
    const rune = choices.find(c => c.keystone === id);
    return { text: out.replace(mark, '').trim(), runes: rune ? { championId: draft.myChampionId, keystone: id, name: perk(id) } : null };
  }
}

module.exports = { Coach };
