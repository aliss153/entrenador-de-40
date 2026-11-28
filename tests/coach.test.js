'use strict';
const { test, assert } = require('./harness');
const Game40 = require('../game40.js');
const AI = require('../ai40.js');
const Coach = require('../coach40.js');

function setupScene(spec) {
  const g = Game40.create({ mode: spec.mode || '1v1', seed: 1, empty: true, humans: ['yo'] });
  g.setup(spec);
  return g;
}

test('Regresión whyDiff: alternativa ganadora desde 38 no reporta "+60 punto(s) más"', () => {
  const g = setupScene({
    hands: { yo: ['5', 'K', 'A'], rival: ['2', '3', '4'] },
    table: ['5', 'Q'],
    lastThrown: { tableIndex: 0, playerId: 'rival' },
    scores: { A: 38, B: 20 },
    turn: 'yo'
  });
  const r = g.play({ uid: g.uidInHand('yo', 'A'), captureId: null, ladder: 0 });
  assert.ok(r.ok);
  const ev = Coach.evaluatePlay(r.entry);
  assert.strictEqual(ev.verdict, 'mejorable');
  assert.ok(ev.alternatives.length >= 1);
  const alt = ev.alternatives[0];
  assert.ok(!/\+60|\+58/.test(alt.why), 'no debe filtrar WIN=60 al texto: ' + alt.why);
  assert.ok(/ganaba la partida/i.test(alt.why), 'debe explicar que ganaba la partida: ' + alt.why);
  assert.ok(/punto/.test(alt.why), alt.why);
});

test('Regresión reasonsOf: respeta el umbral de 30 (sin cartón) y la regla de 38 (limpia)', () => {
  // En 30+: las cartas capturadas NO deben decir «cuentan para el cartón».
  const g30 = setupScene({
    hands: { yo: ['7', 'K'], rival: ['A'] },
    table: ['7', '2'],
    scores: { A: 32, B: 10 },
    turn: 'yo'
  });
  const sug30 = Coach.suggest(g30.buildView('yo'));
  assert.ok(sug30.reasons.every(t => !/cuentan para el cartón/i.test(t)), JSON.stringify(sug30.reasons));
  assert.ok(sug30.reasons.some(t => /desde 30 ya no hay cartón/i.test(t)), JSON.stringify(sug30.reasons));

  // En 38: dejar la mesa vacía por limpia NO debe prometer (+2).
  const g38 = setupScene({
    hands: { yo: ['7'], rival: ['A', '2'] },
    table: ['3', '4'],
    scores: { A: 38, B: 20 },
    turn: 'yo'
  });
  const sug38 = Coach.suggest(g38.buildView('yo'));
  assert.ok(sug38.reasons.every(t => !/limpia \(\+2\)/i.test(t)), JSON.stringify(sug38.reasons));
  assert.ok(sug38.reasons.some(t => /en 38 la limpia no suma/i.test(t)), JSON.stringify(sug38.reasons));
});

test('Regresión describeOptions: etiqueta limpia conseguida mediante escalera y respeta regla de 38', () => {
  const g = setupScene({
    hands: { yo: ['4', 'K'], rival: ['A'] },
    table: ['4', '5', '6'],
    scores: { A: 10, B: 10 },
    turn: 'yo'
  });
  const opts = Coach.describeOptions(g.buildView('yo'), g.uidInHand('yo', '4'));
  const cap = opts.find(o => o.kind === 'igualdad');
  assert.ok(cap);
  assert.strictEqual(cap.directLimpia, false);
  assert.strictEqual(cap.ladderLimpia, true);
  assert.ok(cap.tags.includes('LIMPIA +2 con escalera'), JSON.stringify(cap.tags));

  const g38 = setupScene({
    hands: { yo: ['4', 'K'], rival: ['A'] },
    table: ['4', '5', '6'],
    scores: { A: 38, B: 10 },
    turn: 'yo'
  });
  const opts38 = Coach.describeOptions(g38.buildView('yo'), g38.uidInHand('yo', '4'));
  const cap38 = opts38.find(o => o.kind === 'igualdad');
  assert.ok(cap38.tags.includes('LIMPIA con escalera (0 pts en 38)'), JSON.stringify(cap38.tags));
});

test('Regresión threats: considera rondas anunciadas públicas sin revelar cartas ocultas', () => {
  const g = Game40.create({
    mode: '1v1', seed: 1, dealer: 0, humans: ['yo'],
    stack: ['A', '2', '3', '5', '6', '4', '4', '4', 'K', 'Q']
  });
  // Repartió yo → juega primero rival (con ronda de 4). Simulamos escenario tras jugar ambos o setup directo con ronda activa de rival.
  const g2 = setupScene({
    hands: { yo: ['4', 'K'], rival: ['4', '4', '4', 'Q', 'J'] },
    table: [],
    turn: 'yo'
  });
  g2.getState().rondas.push({ hand: 1, deal: 1, playerId: 'rival', team: 'B', rank: '4', holdsRemaining: 3, status: 'activa' });
  const v = g2.buildView('yo');
  const th = Coach.threats(v, [{ uid: v.hand[0].uid, rank: '4' }], 'rival', { fallUid: v.hand[0].uid });
  assert.strictEqual(th.certainByRonda, true);
  assert.strictEqual(th.pAny, 1, 'por ronda anunciada sabemos que conserva el 4');
  assert.ok(th.certainRanks.includes('4'));
  assert.ok(th.items.some(i => i.rank === '4' && /ronda anunciada/.test(i.text)));

  const rr = Coach.reflect(v, v.hand[0].uid, { captureId: null, ladder: 0 }, 'rival').lines;
  assert.ok(rr.some(l => l.kind === 'dato' && /ronda anunciada/.test(l.text)), JSON.stringify(rr));
});

test('Regresión describe: sugiere acción legible detallando suma y escalera concretas', () => {
  const g = setupScene({
    hands: { yo: ['7', 'K'], rival: ['A', '2'] },
    table: ['3', '4', 'J'],
    turn: 'yo'
  });
  const sug = Coach.suggest(g.buildView('yo'));
  assert.ok(/3 \+ 4/.test(sug.text) && /escalera J/.test(sug.text), sug.text);
});

test('Coach contextual: resume la mano, recomienda sin revelar en etapa 1 y detalla en etapa 2', () => {
  const g = setupScene({
    hands: { yo: ['5', 'A', 'K'], rival: ['2', '3'] },
    table: ['5', '4'],
    lastThrown: { tableIndex: 0, playerId: 'rival' },
    turn: 'yo'
  });
  const v = g.buildView('yo');
  const sum = Coach.summarizeHand(v, 'beginner');
  assert.strictEqual(sum.counts.fall, 1);
  assert.ok(sum.highlights.fallUids.includes(g.uidInHand('yo', '5')));
  assert.ok(sum.lines.some(l => /CAÍDA/.test(l.text)));

  const r1 = Coach.recommend(v, 'beginner', 1);
  assert.strictEqual(r1.action, null);
  const r2 = Coach.recommend(v, 'beginner', 2);
  assert.ok(r2.action && r2.why.length >= 1 && r2.preview.ok);
  assert.strictEqual(r2.cardUid, g.uidInHand('yo', '5'));

  const prev = Coach.previewDecision(v, g.uidInHand('yo', '5'), r2.action, 'beginner');
  assert.ok(prev.gainLines.some(l => /Cartón de la mano: 0 → 2/.test(l.text)));
  assert.ok(prev.riskLines.every(l => !/%/.test(l.text)), 'principiante evita porcentajes crudos');

  const prevAdv = Coach.previewDecision(v, g.uidInHand('yo', '5'), r2.action, 'advanced');
  assert.ok(prevAdv.riskLines.some(l => /Estimación:/.test(l.text)));
});

test('Coach contextual: detecta micro-lecciones únicas, explica fin de mano y evalúa según perfil sin fugas', () => {
  const g = setupScene({
    hands: { yo: ['7', 'K'], rival: ['A'] },
    table: ['3', '4', 'J'],
    turn: 'yo'
  });
  const v = g.buildView('yo');
  const opts = Coach.describeOptions(v, g.uidInHand('yo', '7'));
  const m1 = Coach.detectRuleMoments(v, { options: opts }, {});
  assert.ok(m1 && m1.id === 'limpia' || m1.id === 'escalera_salto_7_j');
  const seen = {}; seen[m1.id] = true;
  const m2 = Coach.detectRuleMoments(v, { options: opts }, seen);
  assert.ok(!m2 || m2.id !== m1.id, 'no repite lecciones ya marcadas');

  const gEnd = Game40.create({ mode: '1v1', seed: 1, empty: true, humans: ['yo'], pauseBetweenHands: true });
  gEnd.setup({
    hands: { yo: ['K'] }, table: ['Q'], turn: 'yo', deal: 4, dealer: 1,
    captured: { yo: 22, rival: 6 }, scores: { A: 10, B: 4 }
  });
  gEnd.play({ uid: gEnd.uidInHand('yo', 'K'), captureId: null, ladder: 0 });
  const exp = Coach.explainHandEnd(gEnd.lastHandResult(), gEnd.getPlayers(), 'beginner');
  assert.ok(exp.lines.some(l => /\+8 pts de cartón/.test(l.text)), JSON.stringify(exp));

  // Evaluación por perfil
  const gBad = setupScene({
    hands: { yo: ['5', 'K', 'A'], rival: ['2', '3', '4'] },
    table: ['5', 'Q'],
    lastThrown: { tableIndex: 0, playerId: 'rival' },
    turn: 'yo'
  });
  const resBad = gBad.play({ uid: gBad.uidInHand('yo', 'A'), captureId: null, ladder: 0 });
  const evBeg = Coach.evaluatePlay(resBad.entry, { profile: 'beginner' });
  assert.strictEqual(evBeg.verdict, 'mejorable');
  assert.strictEqual(evBeg.canRetry, true);
  assert.ok(/caída/i.test(evBeg.diagnosis), evBeg.diagnosis);
});

test('Coach contextual: no filtra cartas ocultas al cambiar manos ajenas (3 perfiles)', () => {
  const g = Game40.create({ mode: '2v2', seed: 9, humans: ['yo'], level: 'basic', dealer: 3 });
  const before = () => {
    const v = g.buildView('yo');
    const uid = v.legalUids[0];
    return JSON.stringify(Coach.PROFILES.map(p => ({
      p,
      sum: Coach.summarizeHand(v, p),
      r1: Coach.recommend(v, p, 1),
      r2: Coach.recommend(v, p, 2),
      prev: Coach.previewDecision(v, uid, { captureId: null, ladder: 0 }, p),
      tip: Coach.detectRuleMoments(v, { options: Coach.describeOptions(v, uid) }, {})
    })));
  };
  const snapA = before();
  // Intercambiar cartas ocultas entre manos ajenas y mazo
  const S = g.getState();
  let swaps = 0;
  S.players.forEach(p => {
    if (p.id === 'yo') return;
    const mine = S.cards.filter(c => c.location === 'HAND' && c.owner === p.id);
    S.deck.slice().forEach(du => {
      const d = S.cards.find(c => c.uid === du);
      const h = mine.find(c => c.rank !== d.rank);
      if (!h || swaps >= 6) return;
      h.location = 'DECK'; h.owner = null;
      d.location = 'HAND'; d.owner = p.id;
      S.deck[S.deck.indexOf(du)] = h.uid;
      mine.splice(mine.indexOf(h), 1, d);
      swaps++;
    });
  });
  assert.ok(swaps > 0);
  assert.strictEqual(before(), snapA);
});
