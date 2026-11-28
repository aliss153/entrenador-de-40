'use strict';
/**
 * Pruebas de la EXPERIENCIA HUMANA: la persona controla sus turnos, piensa sin
 * límite de tiempo y la IA solo avanza cuando corresponde.
 * Se usa un reloj falso: ninguna prueba espera tiempo real.
 */
const fs = require('fs');
const path = require('path');
const { test, assert } = require('./harness');
const Game40 = require('../game40.js');
const Flow40 = require('../flow40.js');
const Coach = require('../coach40.js');
require('../ai40.js');

function makeClock() {
  const q = [];
  let n = 0;
  const clock = { calls: 0 };
  clock.schedule = (fn, ms) => { const t = { id: ++n, fn, ms, alive: true }; q.push(t); clock.calls++; return t.id; };
  clock.cancel = h => { const t = q.find(x => x.id === h); if (t) t.alive = false; };
  clock.pending = () => q.filter(t => t.alive).length;
  clock.runNext = () => { const t = q.find(x => x.alive); if (!t) return false; t.alive = false; t.fn(); return true; };
  clock.runAll = (max) => { let k = 0; while (k < (max || 500) && clock.runNext()) k++; return k; };
  return clock;
}

function setup(mode, o) {
  o = o || {};
  const clock = makeClock();
  const g = Game40.create({ mode, seed: o.seed || 3, dealer: o.dealer, humans: o.humans || ['yo'], level: o.level || 'basic', empty: !!o.scenario });
  if (o.scenario) g.setup(o.scenario);
  const flow = Flow40.create({ game: g, speed: o.speed || 'paused', holdAfterHuman: !!o.hold, handoff: !!o.handoff, schedule: clock.schedule, cancel: clock.cancel });
  return { g, flow, clock };
}
const uidOf = (g, rank, pid) => g.uidInHand(pid || 'yo', rank);
const S = g => g.getState();

// Cambia cartas ocultas sin tocar lo visible para `viewerId` (igual que en ai.test.js).
function swapHidden(g, viewerId) {
  const st = g.getState();
  let swaps = 0;
  st.players.forEach(p => {
    if (p.id === viewerId) return;
    const mine = st.cards.filter(c => c.location === 'HAND' && c.owner === p.id);
    st.deck.slice().forEach(du => {
      const d = st.cards.find(c => c.uid === du);
      const h = mine.find(c => c.rank !== d.rank);
      if (!h || swaps >= 6) return;
      h.location = 'DECK'; h.owner = null;
      d.location = 'HAND'; d.owner = p.id;
      st.deck[st.deck.indexOf(du)] = h.uid;
      mine.splice(mine.indexOf(h), 1, d);
      swaps++;
    });
  });
  return swaps;
}

/* ---------------------------- 1–3: el turno humano espera ---------------------------- */
test('Experiencia 1: la partida se detiene al llegar al turno humano (1v1 y 2v2, ritmo rápido)', () => {
  [['1v1', 0], ['2v2', 0]].forEach(([mode, dealer]) => {
    const { g, flow, clock } = setup(mode, { dealer, speed: 'fast' });
    assert.strictEqual(flow.status().aiTurn, true, 'empieza la IA');
    clock.runAll();
    const st = flow.status();
    assert.strictEqual(st.humanTurn, true, mode + ': debe esperar a la persona');
    assert.strictEqual(st.actorId, 'yo');
    assert.strictEqual(clock.pending(), 0, 'no queda ningún temporizador');
    assert.strictEqual(S(g).timeline.length, mode === '1v1' ? 1 : 3, 'solo jugó la IA que iba antes');
  });
});

test('Experiencia 2: la IA no ejecuta ninguna jugada durante el turno humano', () => {
  const { g, flow, clock } = setup('2v2', { dealer: 0, speed: 'fast' });
  clock.runAll();
  const before = g.snapshot();
  assert.strictEqual(flow.tick(), null, 'tick no actúa en turno humano');
  assert.deepStrictEqual(flow.advance(), { ok: false, reason: 'human-turn' });
  flow.setSpeed('slow'); flow.setSpeed('normal'); flow.setSpeed('fast'); flow.setSpeed('paused');
  assert.strictEqual(g.snapshot(), before, 'la partida no cambió');
  assert.strictEqual(g.aiMove(), null, 'ni siquiera el motor mueve a una persona');
  // El único método del controlador que ejecuta una jugada humana es confirm().
  const mutating = Object.keys(flow).filter(k => /play|auto|confirm/i.test(k));
  assert.deepStrictEqual(mutating, ['confirm']);
});

test('Experiencia 3: la persona puede esperar indefinidamente (sin temporizadores ni límite)', () => {
  const { g, flow, clock } = setup('1v1', { dealer: 0, speed: 'normal' });
  clock.runAll();
  const callsBefore = clock.calls;
  const snap = g.snapshot();
  for (let i = 0; i < 5000; i++) { clock.runAll(); flow.tick(); }       // «pasan» miles de ciclos de reloj
  const uid = g.legalUids('yo')[0];
  flow.select(uid); flow.clearDraft(); flow.select(uid);                  // pensar, probar, volver
  assert.strictEqual(clock.calls, callsBefore, 'pensar no programa ningún temporizador');
  assert.strictEqual(g.snapshot(), snap);
  assert.strictEqual(flow.status().humanTurn, true);
  assert.strictEqual(flow.hasPendingTimer(), false);
});

/* ---------------------------- 4–7: ella decide ---------------------------- */
test('Experiencia 4: se puede seleccionar una carta sin confirmar (no se juega nada)', () => {
  const { g, flow, clock } = setup('1v1', { dealer: 1, speed: 'fast' });
  const snap = g.snapshot();
  const hand = g.hand('yo');
  const r = flow.select(hand[0].uid);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(flow.getDraft().uid, hand[0].uid);
  flow.select(hand[1].uid);
  assert.strictEqual(flow.getDraft().uid, hand[1].uid, 'puede cambiar de idea');
  assert.strictEqual(flow.status().canConfirm, flow.getDraft().captureId !== undefined);
  assert.strictEqual(g.snapshot(), snap, 'nada se ejecutó');
  assert.strictEqual(clock.pending(), 0);
  assert.strictEqual(flow.select('K-9').ok, false, 'carta inexistente');
  flow.clearDraft();
  assert.strictEqual(flow.getDraft(), null);
});

test('Experiencia 5: puede elegir entre varias capturas (igualdad y distintas sumas) antes de confirmar', () => {
  const scenario = { hands: { yo: ['7', 'K'], rival: ['A', '2'] }, table: ['7', '3', '4', '2', '5'], turn: 'yo' };
  const { g, flow } = setup('1v1', { scenario });
  const uid = uidOf(g, '7');
  const sel = flow.select(uid);
  const ids = sel.options.map(o => o.type + ':' + o.ranks.join('+'));
  assert.ok(ids.includes('igualdad:7'));
  assert.ok(ids.includes('suma:3+4'));
  assert.ok(ids.includes('suma:2+5'));
  assert.strictEqual(sel.options.length, 3);
  assert.strictEqual(flow.status().canConfirm, false, 'hay que elegir primero');
  assert.strictEqual(flow.confirm().ok, false, 'no se puede confirmar sin elegir');
  const s34 = sel.options.find(o => o.ranks.join('+') === '3+4');
  const s25 = sel.options.find(o => o.ranks.join('+') === '2+5');
  flow.choose(s34.id);
  assert.deepStrictEqual(flow.preview().tableAfter.map(e => e.rank).sort(), ['2', '5', '7']);
  flow.choose(s25.id);   // cambia de idea
  assert.deepStrictEqual(flow.preview().tableAfter.map(e => e.rank).sort(), ['3', '4', '7']);
  assert.strictEqual(flow.choose('su:invalida').ok, false);
  const r = flow.confirm();
  assert.ok(r.ok);
  assert.strictEqual(r.entry.type, 'suma');
  assert.deepStrictEqual(r.entry.capturedRanks.slice(1).sort(), ['2', '5']);
});

test('Experiencia 6: puede decidir no capturar aunque exista una captura', () => {
  const scenario = { hands: { yo: ['7', 'K'], rival: ['A', '2'] }, table: ['7', '3'], turn: 'yo' };
  const { g, flow } = setup('1v1', { scenario });
  const sel = flow.select(uidOf(g, '7'));
  assert.ok(sel.options.length >= 1, 'hay captura disponible');
  assert.strictEqual(flow.choose(null).ok, true);
  const r = flow.confirm();
  assert.ok(r.ok);
  assert.strictEqual(r.entry.type, 'bota');
  assert.strictEqual(S(g).table.length, 3, 'la carta quedó en la mesa');
  assert.deepStrictEqual(S(g).scores, { A: 0, B: 0 });
});

test('Experiencia 7: puede continuar la escalera hasta donde quiera o detenerse', () => {
  const mk = () => setup('1v1', { scenario: { hands: { yo: ['4', 'K'], rival: ['A', '2'] }, table: ['4', '5', '6', '7', 'Q'], turn: 'yo' } });
  let t = mk();
  let sel = t.flow.select(uidOf(t.g, '4'));
  assert.strictEqual(sel.options[0].ladder.length, 3, '5, 6 y 7 (la Q no entra: falta la J)');
  assert.strictEqual(t.flow.setLadder(1).ok, false, 'antes de elegir captura no hay escalera');
  t.flow.choose(sel.options[0].id);
  assert.strictEqual(t.flow.setLadder(2).ok, true);
  assert.deepStrictEqual(t.flow.preview().tableAfter.map(e => e.rank), ['7', 'Q']);
  t.flow.setLadder(0);
  assert.deepStrictEqual(t.flow.preview().tableAfter.map(e => e.rank).sort(), ['5', '6', '7', 'Q']);
  assert.strictEqual(t.flow.setLadder(4).ok, false, 'más pasos de los posibles');
  t.flow.setLadder(1);
  const r = t.flow.confirm();
  assert.deepStrictEqual(r.entry.capturedRanks, ['4', '4', '5']);
  assert.strictEqual(S(t.g).table.length, 3);
  // detenerse (0) también es válido
  t = mk(); sel = t.flow.select(uidOf(t.g, '4')); t.flow.choose(sel.options[0].id);
  const r0 = t.flow.confirm();
  assert.deepStrictEqual(r0.entry.capturedRanks, ['4', '4']);
});

/* ---------------------------- 8–9: la IA espera y la velocidad no manda ---------------------------- */
test('Experiencia 8: el turno de la IA empieza solo después de confirmar la jugada humana', () => {
  // Ritmo rápido: aun así no hay IA programada mientras se decide.
  let t = setup('1v1', { dealer: 1, speed: 'fast' });
  assert.strictEqual(t.clock.pending(), 0);
  t.flow.select(t.g.legalUids('yo')[0]);
  assert.strictEqual(t.clock.pending(), 0, 'seleccionar no despierta a la IA');
  t.flow.choose(null);
  assert.strictEqual(t.clock.pending(), 0, 'elegir tampoco');
  assert.strictEqual(S(t.g).timeline.length, 0);
  assert.ok(t.flow.confirm().ok);
  assert.strictEqual(t.clock.pending(), 1, 'ahora sí se programa la IA');
  assert.strictEqual(S(t.g).timeline.length, 1, 'y todavía no ha jugado');
  t.clock.runAll();
  assert.strictEqual(t.flow.status().humanTurn, true);
  // Ritmo pausado: la IA solo juega con «Avanzar».
  t = setup('1v1', { dealer: 1, speed: 'paused' });
  t.flow.select(t.g.legalUids('yo')[0]); t.flow.choose(null); t.flow.confirm();
  assert.strictEqual(t.clock.pending(), 0);
  assert.strictEqual(t.flow.status().waiting, 'click');
  assert.strictEqual(S(t.g).timeline.length, 1);
  assert.strictEqual(t.flow.tick(), null, 'ni el temporizador (inexistente) ni tick juegan en pausa');
  assert.ok(t.flow.advance().ok);
  assert.strictEqual(S(t.g).timeline.length, 2);
  assert.strictEqual(t.flow.status().humanTurn, true);
  // Modo Aprender: espera «Continuar» tras tu jugada aunque el ritmo sea rápido.
  t = setup('2v2', { dealer: 3, speed: 'fast', hold: true });
  t.flow.select(t.g.legalUids('yo')[0]); t.flow.choose(null); t.flow.confirm();
  assert.strictEqual(t.clock.pending(), 0, 'retenida para que leas el resultado');
  assert.strictEqual(t.flow.status().held, true);
  assert.ok(t.flow.advance().ok, 'Continuar');
  assert.strictEqual(t.clock.pending(), 1, 'a partir de ahí sigue al ritmo elegido');
  t.clock.runAll();
  assert.strictEqual(t.flow.status().humanTurn, true);
});

test('Experiencia 9: la velocidad configurable no cambia las reglas ni el control humano', () => {
  const finalState = (speed, hold) => {
    const t = setup('2v2', { seed: 77, dealer: 3, speed, hold });
    let guard = 0;
    while (t.flow.status().phase === 'playing' && guard++ < 900) {
      const st = t.flow.status();
      if (st.humanTurn) {
        const sug = Coach.suggest(t.g.buildView('yo')).action;
        t.flow.select(sug.uid); t.flow.choose(sug.captureId); if (sug.ladder) t.flow.setLadder(sug.ladder);
        assert.ok(t.flow.confirm().ok);
      } else if (speed === 'paused' || t.flow.status().held) assert.ok(t.flow.advance().ok);
      else t.clock.runNext();
      if (t.flow.status().humanTurn) assert.strictEqual(t.clock.pending(), 0, 'turno humano sin temporizador (' + speed + ')');
    }
    assert.ok(guard < 900, 'la partida termina');
    return t.g.snapshot();
  };
  const base = finalState('paused', false);
  ['slow', 'normal', 'fast'].forEach(sp => assert.strictEqual(finalState(sp, false), base, 'ritmo ' + sp));
  assert.strictEqual(finalState('fast', true), base, 'con retención tras tu jugada');
  // Cambiar de ritmo en pleno turno humano no ejecuta nada.
  const t = setup('1v1', { dealer: 1, speed: 'paused' });
  const snap = t.g.snapshot();
  ['fast', 'slow', 'paused', 'normal'].forEach(sp => { t.flow.setSpeed(sp); assert.strictEqual(t.clock.pending(), 0); });
  assert.strictEqual(t.g.snapshot(), snap);
  assert.strictEqual(t.flow.setSpeed('turbo'), false);
});

test('Experiencia 9b: el ritmo por defecto es pausado y el deshacer vuelve a TU turno sin que juegue la IA', () => {
  const clock = makeClock();
  const g = Game40.create({ mode: '1v1', seed: 5, dealer: 0, humans: ['yo'], level: 'basic' });
  const flow = Flow40.create({ game: g, schedule: clock.schedule, cancel: clock.cancel });
  assert.strictEqual(flow.getSpeed(), 'paused');
  assert.strictEqual(clock.pending(), 0, 'empieza la IA pero espera tu clic');
  flow.advance();
  assert.ok(flow.status().humanTurn);
  flow.select(g.legalUids('yo')[0]); flow.choose(null); flow.confirm();
  flow.setSpeed('fast');
  assert.ok(flow.undo());
  assert.strictEqual(flow.status().humanTurn, true);
  assert.strictEqual(clock.pending(), 0, 'tras deshacer no se programa la IA');
});

test('Experiencia 9c: con dos personas en el mismo dispositivo, la mano exige confirmar el relevo', () => {
  const { g, flow } = setup('2v2', { dealer: 3, speed: 'paused', humans: ['yo', 'compa'], handoff: true });
  assert.strictEqual(flow.status().needsReveal, true);
  assert.strictEqual(flow.select(g.legalUids('yo')[0]).ok, false, 'sin revelar no se puede ni seleccionar');
  flow.reveal();
  assert.strictEqual(flow.select(g.legalUids('yo')[0]).ok, true);
  flow.choose(null); assert.ok(flow.confirm().ok);
  flow.advance();
  assert.strictEqual(flow.status().actorId, 'compa');
  assert.strictEqual(flow.status().needsReveal, true, 'el compañero también debe confirmar');
});

test('Experiencia Fin de Mano: Flow40 detiene temporizadores en hand_end y permite continuar o activar avance automático', () => {
  const clock = makeClock();
  const g = Game40.create({ mode: '1v1', seed: 1, empty: true, humans: ['yo'], pauseBetweenHands: true });
  g.setup({
    hands: { yo: ['7'] }, table: ['3', '4'], turn: 'yo', deal: 4, dealer: 1,
    captured: { yo: 19, rival: 4 }, scores: { A: 2, B: 0 }
  });
  const flow = Flow40.create({ game: g, speed: 'fast', handPause: true, schedule: clock.schedule, cancel: clock.cancel });
  const sel = flow.select(g.uidInHand('yo', '7'));
  flow.choose(sel.options[0].id);
  assert.ok(flow.confirm().ok);
  assert.strictEqual(flow.status().handEnd, true);
  assert.strictEqual(flow.status().canContinueHand, true);
  assert.strictEqual(flow.status().waiting, 'hand-end');
  assert.strictEqual(clock.pending(), 0, 'en fin de mano no corre ningún temporizador');
  assert.ok(flow.continueHand().ok);
  assert.strictEqual(g.getState().hand, 2);
  assert.strictEqual(flow.status().handEnd, false);

  // Con handPause=false continúa automáticamente a la siguiente mano sin violar el turno humano.
  const mutating = Object.keys(flow).filter(k => /play|auto|confirm/i.test(k));
  assert.deepStrictEqual(mutating, ['confirm']);
  const g2 = Game40.create({ mode: '1v1', seed: 1, empty: true, humans: ['yo'], pauseBetweenHands: true });
  g2.setup({ hands: { yo: ['7'] }, table: ['3', '4'], turn: 'yo', deal: 4, dealer: 1 });
  const flow2 = Flow40.create({ game: g2, speed: 'fast', handPause: false, schedule: clock.schedule, cancel: clock.cancel });
  const sel2 = flow2.select(g2.uidInHand('yo', '7'));
  flow2.choose(sel2.options[0].id);
  assert.ok(flow2.confirm().ok);
  assert.strictEqual(g2.getState().hand, 2, 'continúa a mano 2 cuando handPause=false');
  assert.strictEqual(g2.getState().phase, 'playing');
  if (flow2.status().humanTurn) assert.strictEqual(clock.pending(), 0);
});

/* ---------------------------- 10–11: el coach ---------------------------- */
test('Experiencia 10: el coach no revela cartas ocultas (misma respuesta aunque cambien las manos ajenas)', () => {
  let totalSwaps = 0;
  ['1v1', '2v2'].forEach(mode => {
    for (let seed = 1; seed <= 4; seed++) {
      const g = Game40.create({ mode, seed, humans: ['yo'], level: 'basic', dealer: mode === '1v1' ? 0 : 0 });
      g.runAI();
      if (S(g).phase !== 'playing') continue;
      const out = () => {
        const v = g.buildView('yo');
        const uid = v.legalUids[0];
        const opts = Coach.describeOptions(v, uid);
        const action = { captureId: opts.length > 1 ? opts[1].captureId : null, ladder: 0 };
        return JSON.stringify({
          opts, facts: Coach.previewFacts(v, uid, action),
          reflect: Coach.TOPICS.map(t => Coach.reflect(v, uid, action, t.id)),
          mem: Coach.memoryInsights(v), sit: Coach.situation(v), inf: Coach.inferences(v),
          h1: Coach.hint(v, 1), h2: Coach.hint(v, 2), sel: Coach.analyzeSelection(v, uid), hand: Coach.analyzeHand(v)
        });
      };
      const before = out();
      totalSwaps += swapHidden(g, 'yo');
      assert.strictEqual(out(), before, 'el coach dependió de información oculta');
      // ninguna cadena menciona un uid de otra mano
      const view = g.buildView('yo');
      S(g).players.filter(p => p.id !== 'yo').forEach(p => g.hand(p.id).forEach(c => {
        const pub = view.table.some(t => t.uid === c.uid) || view.captured.some(t => t.uid === c.uid);
        if (!pub) assert.ok(!before.includes('"' + c.uid + '"'), 'aparece la carta oculta ' + c.uid);
      }));
    }
  });
  assert.ok(totalSwaps > 10, 'la prueba sí alteró cartas ocultas');
  // La primera pista no dice qué jugar; la selección no destapa «lo mejor» por sí sola.
  const g = Game40.create({ mode: '1v1', seed: 2, humans: ['yo'], dealer: 1 });
  const v = g.buildView('yo');
  assert.strictEqual(Coach.hint(v, 1).action, null);
  assert.ok(!Coach.analyzeSelection(v, v.legalUids[0]).lines.some(l => /Lo mejor/.test(l.text)));
});

test('Experiencia 11: el coach describe correctamente las alternativas reales de una carta', () => {
  // 7 contra 3, 4 y J en mesa: capturar 3 + 4 o no capturar. Nada más.
  let t = setup('1v1', { scenario: { hands: { yo: ['7', 'A', 'K'], rival: ['2', '5'] }, table: ['3', '4', 'J'], turn: 'yo' } });
  let v = t.g.buildView('yo');
  let opts = Coach.describeOptions(v, uidOf(t.g, '7'));
  assert.deepStrictEqual(opts.map(o => o.label), ['No capturar: dejar el 7 en la mesa', 'Capturar 3 + 4 (suma)']);
  assert.deepStrictEqual(opts[0].leaves.slice().sort(), ['3', '4', '7', 'J']);
  assert.deepStrictEqual(opts[1].leaves, ['J']);
  assert.deepStrictEqual(opts[1].ladder, ['J'], 'tras 3+4 la escalera sigue con la J');
  const facts = Coach.previewFacts(v, uidOf(t.g, '7'), { captureId: opts[1].captureId, ladder: 0 }).map(l => l.text).join(' ');
  assert.ok(/3, 4/.test(facts) && /Mesa después: J/.test(facts), facts);
  // Reflexión: tras 3+4 solo queda la J → el rival solo podría igualarla (y nada más).
  const rr = Coach.reflect(v, uidOf(t.g, '7'), { captureId: opts[1].captureId, ladder: 0 }, 'rival').lines;
  assert.ok(rr.some(l => l.kind === 'dato' && /un J \(igualdad\)/.test(l.text)), JSON.stringify(rr));
  assert.ok(rr.some(l => l.kind === 'prob' && /Estimación/.test(l.text)));
  assert.ok(rr.some(l => l.kind === 'supuesto'));
  // Dejando el 7 en mesa el rival tendría más opciones que capturando.
  const rb = Coach.reflect(v, uidOf(t.g, '7'), { captureId: null, ladder: 0 }, 'rival').lines.map(l => l.text).join(' ');
  assert.ok(/un 7 \(igualdad[^)]*caída\)/.test(rb) && /un 3 /.test(rb), rb);
  // Caída posible y limpia: se etiquetan.
  t = setup('1v1', { scenario: { hands: { yo: ['5', 'K'], rival: ['A'] }, table: ['5'], lastThrown: { tableIndex: 0, playerId: 'rival' }, turn: 'yo' } });
  v = t.g.buildView('yo');
  opts = Coach.describeOptions(v, uidOf(t.g, '5'));
  assert.deepStrictEqual(opts[1].tags, ['CAÍDA +2']);
  const fall = Coach.reflect(v, uidOf(t.g, '5'), { captureId: opts[1].captureId, ladder: 0 }, 'fall').lines.map(l => l.text).join(' ');
  assert.ok(/no hay caída posible/.test(fall));
});

test('Experiencia 11b: la evaluación explica beneficio, riesgo y alternativas sin castigar por diferir de la IA', () => {
  // Mala decisión: botar A teniendo una caída a la mano.
  let t = setup('1v1', { scenario: { hands: { yo: ['5', 'K', 'A'], rival: ['2', '3', '4'] }, table: ['5', 'Q'], lastThrown: { tableIndex: 0, playerId: 'rival' }, turn: 'yo' } });
  t.flow.select(uidOf(t.g, 'A')); t.flow.choose(null);
  const ev = Coach.evaluatePlay(t.flow.confirm().entry);
  assert.strictEqual(ev.verdict, 'mejorable');
  assert.ok(ev.benefit.length >= 1 && ev.risk.length === 1);
  const alt = ev.alternatives[0];
  assert.ok(/capturar/.test(alt.label) && /punto/.test(alt.why), JSON.stringify(alt));
  assert.ok(/no por lo que pasó después/.test(ev.note));
  // Buena decisión: tomar la caída.
  t = setup('1v1', { scenario: { hands: { yo: ['5', 'K', 'A'], rival: ['2', '3', '4'] }, table: ['5', 'Q'], lastThrown: { tableIndex: 0, playerId: 'rival' }, turn: 'yo' } });
  const sel = t.flow.select(uidOf(t.g, '5'));
  t.flow.choose(sel.options.find(o => o.fall).id);
  const ev2 = Coach.evaluatePlay(t.flow.confirm().entry);
  assert.strictEqual(ev2.verdict, 'buena');
  assert.ok(/caída/.test(ev2.benefit.join(' ')));
  // Una jugada distinta de la de la IA pero comparable no se marca como mala.
  t = setup('1v1', { scenario: { hands: { yo: ['K', 'Q', '2'], rival: ['A', '3', '4'] }, table: [], turn: 'yo' } });
  t.flow.select(uidOf(t.g, 'K')); t.flow.choose(null);
  const ev3 = Coach.evaluatePlay(t.flow.confirm().entry);
  assert.ok(['buena', 'razonable'].includes(ev3.verdict), 'botar cualquier figura en mesa vacía no es un error: ' + ev3.verdict);
});

test('Experiencia 11c: las inferencias se etiquetan como inferencia + suposición, nunca como certeza', () => {
  const view = {
    viewerId: 'yo', deal: 1, hand_no: 1, players: [{ id: 'yo', name: 'YO' }, { id: 'rival', name: 'RIVAL' }],
    plays: [{ n: 1, deal: 1, playerId: 'rival', team: 'B', rank: '2', type: 'bota', tableBefore: ['5', 'K'], capturedRanks: [] }]
  };
  let lines = Coach.inferences(view);
  assert.strictEqual(lines[0].kind, 'infer');
  assert.ok(/5, K/.test(lines[0].text) && /quizá/.test(lines[0].text));
  assert.strictEqual(lines[1].kind, 'supuesto');
  assert.ok(/no es una certeza/.test(lines[1].text));
  // Si luego jugó una K, ya no se infiere que no la tuviera.
  view.plays.push({ n: 2, deal: 1, playerId: 'rival', team: 'B', rank: 'K', type: 'captura', tableBefore: ['5', 'K'], capturedRanks: ['K', 'K'] });
  lines = Coach.inferences(view);
  assert.ok(!/K/.test(lines[0].text.replace('RIVAL', '')) || !/5, K/.test(lines[0].text));
  // Una estimación siempre usa «Estimación/~»; ninguna línea de probabilidad afirma certeza.
  const g = Game40.create({ mode: '2v2', seed: 9, humans: ['yo'], level: 'basic', dealer: 3 });
  const v = g.buildView('yo');
  const uid = v.legalUids[0];
  Coach.TOPICS.forEach(tp => {
    (Coach.reflect(v, uid, { captureId: null, ladder: 0 }, tp.id).lines || []).filter(l => l.kind === 'prob')
      .forEach(l => assert.ok(/Estimación|~/.test(l.text) && !/seguro|certeza de que|seguramente/.test(l.text), l.text));
  });
});

/* ---------------------------- 12: las partidas terminan ---------------------------- */
function playThrough(t, byFlow) {
  let guard = 0;
  while (t.flow.status().phase === 'playing' && guard++ < 1500) {
    const st = t.flow.status();
    if (st.humanTurn) {
      if (st.needsReveal) t.flow.reveal();
      const id = t.flow.status().actorId;
      const sug = Coach.suggest(t.g.buildView(id)).action;
      assert.ok(t.flow.select(sug.uid).ok);
      assert.ok(t.flow.choose(sug.captureId).ok);
      if (sug.ladder) assert.ok(t.flow.setLadder(sug.ladder).ok);
      assert.ok(t.flow.confirm().ok);
    } else if (byFlow === 'advance') assert.ok(t.flow.advance().ok);
    else assert.ok(t.clock.runNext() || t.flow.advance().ok);
  }
  assert.ok(guard < 1500, 'bloqueo');
  return t;
}

test('Experiencia 12: las partidas terminan bien en 1v1, 2v2 con IA y 2v2 con compañero persona', () => {
  const cases = [
    ['1v1', { speed: 'paused', seed: 21 }, 'advance'],
    ['1v1', { speed: 'fast', seed: 22, hold: true }, 'timer'],
    ['2v2', { speed: 'paused', seed: 23 }, 'advance'],
    ['2v2', { speed: 'normal', seed: 24 }, 'timer'],
    ['2v2', { speed: 'paused', seed: 25, humans: ['yo', 'compa'], handoff: true }, 'advance']
  ];
  cases.forEach(([mode, o, how]) => {
    const t = playThrough(setup(mode, o), how);
    const st = S(t.g);
    assert.strictEqual(st.phase, 'finished', mode + ' ' + JSON.stringify(o));
    assert.ok(st.winner);
    assert.ok(t.g.validate().ok, t.g.validate().errors.join(';'));
    assert.strictEqual(t.flow.status().waiting, 'none');
    assert.strictEqual(t.flow.advance().ok, false);
  });
});

/* ---------------------------- la interfaz respeta el control ---------------------------- */
test('Interfaz: sin autopiloto ni doble clic que juegue por la persona; el ritmo por defecto es pausado', () => {
  const ROOT = path.join(__dirname, '..');
  const js = fs.readFileSync(path.join(ROOT, 'entrenador.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/autopilot|setAutopilot|autoHuman|dblclick/i.test(js), 'queda un camino automático para el turno humano');
  assert.ok(!/game\.play\(|\.aiMove\(|setTimeout\(/.test(js.replace(/setTimeout\(function \(\) \{ \$\('banner'\)[\s\S]*?\}, 1250\)/, '')) || /flow\./.test(js),
    'la interfaz debe jugar solo mediante Flow40');
  assert.ok(!/game\.play\(|game\.aiMove\(/.test(js), 'entrenador.js llama al motor directamente para jugar');
  assert.ok(/speed:\s*'paused'/.test(js), 'ritmo pausado por defecto');
  const html = fs.readFileSync(path.join(ROOT, 'entrenador_40_ecuatoriano.html'), 'utf8');
  ['Aprender', 'Practicar', 'Partida real', 'Avanzar'].forEach(w => assert.ok(html.includes(w), 'falta «' + w + '» en la interfaz'));
});
