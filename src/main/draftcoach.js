// Coach con IA durante la seleccion. En automatico pide el consejo solo en los momentos utiles, sin que
// haya que pulsar nada: al entrar (baneos), al acabar los baneos, cuando te toca elegir y con todo revelado.
// Cada respuesta tarda unos 6 s, por eso el primer consejo sale nada mas empezar
const { EventEmitter } = require('events');
const { log } = require('./log');

const MAX_AUTO = 6;        // consejos automaticos por seleccion, como mucho
const DATA_WAIT = 5000;    // espera maxima a que lleguen los baneos y picks de la app

const STAGES = {
  ban: 'Baneo', picks: 'Primeras opciones de pick', turn: 'Te toca elegir', final: 'Plan de partida', manual: 'Consejo pedido',
};

const empty = () => ({ loading: false, text: null, error: null, stage: null, label: null, runes: null });

// Momento actual de la seleccion que merece consejo, o null
function stageOf(d) {
  if (!d?.active || !d.role) return null;
  if (d.locked) return d.enemies.length && d.enemies.every(e => e.championId) ? 'final' : null;
  if (d.hasBans && !d.bansDone) return d.myBanDone ? null : 'ban';
  return d.turn === 'pick' ? 'turn' : 'picks';
}

class DraftCoach extends EventEmitter {
  // ask(stage) -> Promise<{ text, runes }>; ready(): hay datos de la app; enabled(): automatico activado
  constructor({ ask, ready, enabled }) {
    super();
    Object.assign(this, { ask, ready, enabled });
    this.state = empty();
    this.reset();
  }

  reset() {
    this.token = Symbol();   // descarta las respuestas de la seleccion anterior
    this.done = new Set();
    this.seen = null;
    this.count = 0;
    this.stage = null;
    this.since = Date.now();   // cuando empezo el momento actual (stageOf)
    this.busy = false;
    if (this.state.text || this.state.loading || this.state.error) this.set(empty());
  }

  set(patch) {
    this.state = { ...this.state, ...patch };
    this.emit('change', this.state);
  }

  // Se llama cada segundo con el estado de la seleccion
  tick(d) {
    if (!this.enabled() || this.busy || this.count >= MAX_AUTO) return;
    const stage = stageOf(d);
    if (!stage || this.done.has(stage)) return;
    // La espera a los datos cuenta desde cada momento: al acabar los baneos hay que recalcular los picks
    if (stage !== this.stage) { this.stage = stage; this.since = Date.now(); }
    if (!this.ready(stage) && Date.now() - this.since < DATA_WAIT) return;
    // Si te toca elegir y no ha cambiado nada desde el ultimo consejo de picks, vale el que hay
    const seen = JSON.stringify([d.allies.map(a => a.championId), d.enemies.map(e => e.championId), d.bans]);
    this.done.add(stage);
    if (stage === 'turn' && seen === this.seen) return;
    this.seen = seen;
    this.count++;
    this.run(stage).catch(e => log(`coach de seleccion (${stage}): ${e.message}`));
  }

  // Mientras llega uno nuevo se sigue viendo el anterior
  async run(stage = 'manual') {
    const token = this.token;
    const t0 = Date.now();
    const run = this.current = Symbol();
    this.busy = true;
    this.set({ loading: true, error: null });
    const mine = () => token === this.token && run === this.current;
    try {
      const { text, runes = null } = await this.ask(stage);
      log(`coach de seleccion (${stage}): respuesta en ${((Date.now() - t0) / 1000).toFixed(1)} s${mine() ? '' : ', descartada'}`);
      if (mine()) this.set({ loading: false, text, runes, stage, label: STAGES[stage], error: null });
      return { text };
    } catch (e) {
      if (mine()) this.set({ loading: false, error: e.message || 'No se pudo pedir el consejo' });
      throw e;
    } finally {
      if (mine()) this.busy = false;
    }
  }
}

module.exports = { DraftCoach, stageOf };
