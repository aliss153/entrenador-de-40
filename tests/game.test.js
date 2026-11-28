'use strict';
const { test, assert } = require('./harness');
const Game40 = require('../game40.js');

// Partida de escenario: sin reparto aleatorio, jugadores controlados a mano.
function scene(mode, spec, extra) {
  const g = Game40.create(Object.assign({ mode, empty: true, humans: ['yo', 'rival', 'rival1', 'rival2', 'compa'] }, extra || {}));
  g.setup(spec);
  return g;
}
const play = (g, pid, rank, captureId, ladder) => {
  const uid = g.uidInHand(pid, rank);
  assert.ok(uid, pid + ' no tiene ' + rank);
  return g.play({ uid, captureId: captureId || null, ladder: ladder || 0 });
};
const optOf = (g, pid, rank, type) => {
  const uid = g.uidInHand(pid, rank);
  return g.options(uid).filter(o => !type || o.type === type);
};
// Partida donde todos botan siempre la primera carta legal (sin capturar).
function botaGame(opts) {
  const g = Game40.create(Object.assign({ humans: ['yo', 'rival', 'rival1', 'rival2', 'compa'], undo: false }, opts));
  return g;
}
function botaTurns(g, n) {
  for (let i = 0; i < n && g.getState().phase === 'playing'; i++) {
    const p = g.currentPlayer();
    const r = g.play({ uid: g.legalUids(p.id)[0], captureId: null, ladder: 0 });
    assert.ok(r.ok, r.error);
  }
}

/* ------------------------- modalidades y repartos ------------------------- */
test('1 vs 1: dos jugadores (equipos A y B), 5 cartas c/u, 4 repartos por mano', () => {
  const g = Game40.create({ mode: '1v1', seed: 5 });
  const S = g.getState();
  assert.deepStrictEqual(S.players.map(p => p.id), ['yo', 'rival']);
  assert.deepStrictEqual(S.players.map(p => p.team), ['A', 'B']);
  assert.strictEqual(S.dealsPerHand, 4);
  S.players.forEach(p => assert.strictEqual(g.hand(p.id).length, 5));
  assert.strictEqual(S.deck.length, 30);
  assert.ok(g.validate().ok);
});

test('2 vs 2: cuatro jugadores, compañeros frente a frente, 2 repartos por mano', () => {
  const g = Game40.create({ mode: '2v2', seed: 5 });
  const S = g.getState();
  assert.deepStrictEqual(S.players.map(p => p.id), ['yo', 'rival1', 'compa', 'rival2']);
  assert.deepStrictEqual(S.players.map(p => p.seat), ['bottom', 'right', 'top', 'left']);
  assert.strictEqual(S.players[0].team, S.players[2].team, 'yo y compa son del mismo equipo');
  assert.notStrictEqual(S.players[0].team, S.players[1].team);
  assert.strictEqual(S.dealsPerHand, 2);
  S.players.forEach(p => assert.strictEqual(g.hand(p.id).length, 5));
  assert.strictEqual(S.deck.length, 20);
  assert.ok(g.validate().ok);
});

test('No existe el modo YO vs 3 PC: solo 1v1 y 2v2', () => {
  assert.strictEqual(Game40.create({ mode: 'solo', seed: 1 }).mode, '1v1');
  assert.strictEqual(Game40.create({ mode: '2v2', seed: 1 }).getState().players.length, 4);
  assert.strictEqual(Game40.create({ mode: '1v1', seed: 1 }).getState().players.length, 2);
});

test('En 2 vs 2 el compañero puede ser IA o persona (mismo dispositivo)', () => {
  const ai = Game40.create({ mode: '2v2', seed: 1, partner: 'ai' }).getState().players;
  assert.strictEqual(ai.find(p => p.id === 'compa').human, false);
  const hu = Game40.create({ mode: '2v2', seed: 1, partner: 'human' }).getState().players;
  assert.strictEqual(hu.find(p => p.id === 'compa').human, true);
});

test('Turnos: empieza la derecha del repartidor, avanza a la derecha y el reparto rota cada mano', () => {
  const g = botaGame({ mode: '2v2', seed: 11, dealer: 3 });
  const S = g.getState();
  assert.strictEqual(S.players[S.dealer].id, 'rival2');
  assert.strictEqual(g.currentPlayer().id, 'yo', 'a la derecha de quien reparte');
  const order = [];
  for (let i = 0; i < 4; i++) { order.push(g.currentPlayer().id); botaTurns(g, 1); }
  assert.deepStrictEqual(order, ['yo', 'rival1', 'compa', 'rival2'], 'bottom → derecha → arriba → izquierda');
  // Terminar la mano 1 (40 jugadas en total).
  botaTurns(g, 36);
  assert.strictEqual(S.hand, 2, 'empezó la mano 2');
  assert.strictEqual(S.players[S.dealer].id, 'yo', 'el repartidor rotó hacia la derecha');
  assert.strictEqual(g.currentPlayer().id, 'rival1');
  botaTurns(g, 40);
  assert.strictEqual(S.hand, 3);
  assert.strictEqual(S.players[S.dealer].id, 'rival1');
});

test('1 vs 1: 4 repartos de 5 cartas por mano y barajado nuevo de las 40 cartas', () => {
  const g = botaGame({ mode: '1v1', seed: 3, dealer: 1 });
  const S = g.getState();
  assert.strictEqual(S.deal, 1);
  botaTurns(g, 10); assert.strictEqual(S.deal, 2);
  botaTurns(g, 10); assert.strictEqual(S.deal, 3);
  botaTurns(g, 10); assert.strictEqual(S.deal, 4);
  assert.strictEqual(S.deck.length, 0);
  botaTurns(g, 10);
  assert.strictEqual(S.hand, 2, 'nueva mano');
  assert.strictEqual(S.deal, 1);
  assert.strictEqual(S.deck.length, 30, 'se barajaron las 40 cartas de nuevo');
  assert.strictEqual(S.table.length, 0, 'las cartas de la mesa no pasan a la mano siguiente');
  assert.ok(g.validate().ok);
  assert.strictEqual(S.handResults.length, 1);
  assert.strictEqual(S.handResults[0].leftover, 40, 'sin capturas: 40 cartas sobrantes en mesa no cuentan');
  assert.deepStrictEqual(S.handResults[0].cards, { A: 0, B: 0 });
});

test('Determinismo: misma semilla = mismas manos; otra semilla = otras', () => {
  const a = Game40.create({ mode: '2v2', seed: 77 }), b = Game40.create({ mode: '2v2', seed: 77 }), c = Game40.create({ mode: '2v2', seed: 78 });
  assert.deepStrictEqual(a.hand('yo'), b.hand('yo'));
  assert.deepStrictEqual(a.hand('rival2'), b.hand('rival2'));
  assert.strictEqual(a.getState().dealer, b.getState().dealer);
  assert.notDeepStrictEqual(a.hand('yo'), c.hand('yo'));
});

test('Integridad: 40 cartas válidas durante toda una mano', () => {
  const g = botaGame({ mode: '2v2', seed: 21 });
  for (let i = 0; i < 40; i++) { botaTurns(g, 1); assert.ok(g.validate().ok, g.validate().errors.join('; ')); }
});

/* --------------------------------- ronda --------------------------------- */
const stackFor = (yo, rival, extra) => yo.concat(rival, extra || []);

test('Ronda de tres: +2 para su equipo, queda en el historial y obliga a botar ese valor primero', () => {
  const g = Game40.create({ mode: '1v1', seed: 1, dealer: 1, humans: ['yo', 'rival'],
    stack: stackFor(['4', '4', '4', 'K', 'Q'], ['A', '2', '3', '5', '6']) });
  const S = g.getState();
  assert.strictEqual(S.scores.A, 2);
  assert.strictEqual(S.scores.B, 0);
  assert.ok(S.log.some(l => l.kind === 'ronda' && /RONDA/.test(l.text) && l.team === 'A'), 'anuncio en el historial');
  assert.deepStrictEqual(g.legalUids('yo').map(u => u.split('-')[0]), ['4', '4', '4']);
  const bad = g.play({ uid: g.uidInHand('yo', 'K'), captureId: null, ladder: 0 });
  assert.strictEqual(bad.ok, false, 'no se puede jugar otra carta antes');
});

test('Ronda de cuatro cartas iguales: victoria automática', () => {
  const g = Game40.create({ mode: '1v1', seed: 1, dealer: 1, startScores: { A: 0, B: 36 },
    stack: stackFor(['7', '7', '7', '7', 'K'], ['A', '2', '3', '5', '6']) });
  const S = g.getState();
  assert.strictEqual(S.phase, 'finished');
  assert.strictEqual(S.winner.team, 'A');
  assert.strictEqual(S.winner.reason, 'ronda4');
  assert.strictEqual(S.scores.A, 0, 'independiente del puntaje');
});

test('Ronda en cada reparto: también en el segundo', () => {
  const g = Game40.create({ mode: '1v1', seed: 1, dealer: 1, humans: ['yo', 'rival'],
    stack: stackFor(['A', '2', '3', '5', '6'], ['A', '2', '3', '5', '6'], ['K', 'K', 'K', 'Q', 'J', '4', '4', '4', '7', '7']) });
  const S = g.getState();
  assert.strictEqual(S.scores.A + S.scores.B, 0, 'sin ronda en el primer reparto');
  botaTurns(g, 10);
  assert.strictEqual(S.deal, 2);
  assert.strictEqual(S.scores.A, 2, 'ronda de K en el 2.º reparto');
  assert.strictEqual(S.scores.B, 2, 'ronda de 6 del otro equipo en el mismo reparto');
});

test('Ronda simultánea de ambos equipos: ambos reciben +2', () => {
  const g = Game40.create({ mode: '1v1', seed: 1, dealer: 1,
    stack: stackFor(['4', '4', '4', 'K', 'Q'], ['5', '5', '5', 'A', '2']) });
  const S = g.getState();
  assert.deepStrictEqual(S.scores, { A: 2, B: 2 });
  assert.strictEqual(S.log.filter(l => l.kind === 'ronda').length, 2);
});

test('Ronda en 2v2: se revisa a los cuatro jugadores', () => {
  const g = Game40.create({ mode: '2v2', seed: 1, dealer: 3,
    stack: ['A', '2', '3', '5', '6',  'A', '2', '3', '5', '6',  'J', 'J', 'J', 'Q', 'K',  'A', '2', '3', '5', '6'] });
  const S = g.getState();
  assert.strictEqual(S.scores.A, 2, 'la ronda de MI COMPA suma a su equipo');
});

/* -------------------------------- castigo -------------------------------- */
test('Castigo: el rival captura exactamente la carta anunciada por igualdad → +10 en total, sin caída aparte', () => {
  const g = scene('1v1', { hands: { yo: ['4', '4', 'K'], rival: ['4', 'A', 'Q'] }, table: ['J'], forcedRank: { yo: '4' }, turn: 'yo' });
  assert.ok(play(g, 'yo', '4').ok);
  assert.ok(g.getState().castigoWatch, 'queda pendiente el castigo');
  const opts = optOf(g, 'rival', '4', 'igualdad');
  assert.strictEqual(opts.length, 1);
  assert.strictEqual(opts[0].castigo, true);
  const r = play(g, 'rival', '4', opts[0].id);
  assert.ok(r.ok);
  assert.strictEqual(g.getState().scores.B, 10, '10 en total, no 12');
  assert.strictEqual(g.getState().scores.A, 0);
});

test('Castigo: si el rival captura otra carta (aunque sea igualdad del mismo valor) no hay castigo', () => {
  // Dos 4 en mesa: uno viejo y el 4 de la ronda. Capturar el viejo no es caída ni castigo.
  const g = scene('1v1', { hands: { yo: ['4', 'K'], rival: ['4', 'A'] }, table: ['4', 'J'], forcedRank: { yo: '4' }, turn: 'yo' });
  assert.ok(play(g, 'yo', '4').ok);
  const opts = optOf(g, 'rival', '4', 'igualdad');
  assert.strictEqual(opts.length, 2, 'se ofrecen ambos 4: la elección importa');
  const viejo = opts.find(o => !o.fall);
  assert.ok(opts.find(o => o.fall && o.castigo));
  play(g, 'rival', '4', viejo.id);
  assert.strictEqual(g.getState().scores.B, 0, 'sin castigo ni caída');
  assert.strictEqual(g.getState().castigoWatch, null, 'deja de estar pendiente');
});

test('Castigo: si el rival no captura en su ventana, el castigo deja de estar pendiente', () => {
  const g = scene('1v1', { hands: { yo: ['4', 'K', 'Q'], rival: ['A', '2'] }, table: ['J'], forcedRank: { yo: '4' }, turn: 'yo' });
  play(g, 'yo', '4');
  assert.ok(g.getState().castigoWatch);
  play(g, 'rival', 'A');
  assert.strictEqual(g.getState().castigoWatch, null);
});

test('Castigo: capturar por suma o en escalera la carta anunciada no activa el castigo', () => {
  const g = scene('1v1', { hands: { yo: ['4', 'K'], rival: ['7', '5', 'A'] }, table: ['3', 'J'], forcedRank: { yo: '4' }, turn: 'yo' });
  play(g, 'yo', '4');
  const suma = optOf(g, 'rival', '7', 'suma');
  assert.ok(suma.length >= 1, '3 + 4 suman 7');
  const r = play(g, 'rival', '7', suma[0].id);
  assert.ok(r.ok);
  assert.strictEqual(g.getState().scores.B, 0, 'ni castigo ni caída por suma');
});

test('Castigo: si el castigo lleva a 40 o más, victoria automática (32 + 10 = 42, sin tope)', () => {
  const g = scene('1v1', { hands: { yo: ['4', 'K'], rival: ['4', 'A'] }, table: ['J'], forcedRank: { yo: '4' }, scores: { A: 0, B: 32 }, turn: 'yo' });
  play(g, 'yo', '4');
  const o = optOf(g, 'rival', '4', 'igualdad')[0];
  play(g, 'rival', '4', o.id);
  const S = g.getState();
  assert.strictEqual(S.phase, 'finished');
  assert.strictEqual(S.winner.team, 'B');
  assert.strictEqual(S.winner.reason, 'castigo');
  assert.strictEqual(S.scores.B, 42, 'se registra el puntaje real');
});

test('Castigo con limpia: sigue siendo 10 en total', () => {
  const g = scene('1v1', { hands: { yo: ['4', 'K'], rival: ['4', 'A'] }, table: [], forcedRank: { yo: '4' }, turn: 'yo' });
  play(g, 'yo', '4');
  const o = optOf(g, 'rival', '4', 'igualdad')[0];
  play(g, 'rival', '4', o.id);
  assert.strictEqual(g.getState().scores.B, 10);
});

test('La ronda botada que se captura por el rival: la carta anunciada se bota en el primer turno incluso si podía capturar', () => {
  // Con un 4 en mesa, yo puedo capturar al jugar el 4 de la ronda... o botarlo: elijo botar.
  const g = scene('1v1', { hands: { yo: ['4', '4', '4'], rival: ['K'] }, table: ['4'], forcedRank: { yo: '4' }, turn: 'yo' });
  const opts = optOf(g, 'yo', '4', 'igualdad');
  assert.strictEqual(opts.length, 1);
  assert.ok(play(g, 'yo', '4', null).ok, 'botar es una opción válida: no se obliga a capturar');
  assert.strictEqual(g.getState().table.length, 2);
});

/* --------------------------------- caída --------------------------------- */
test('Caída: igualdad sobre la carta recién botada por el rival = +2', () => {
  const g = scene('1v1', { hands: { yo: ['5', 'K'], rival: ['A'] }, table: ['5', 'Q'], lastThrown: { tableIndex: 0, playerId: 'rival' }, turn: 'yo' });
  const o = optOf(g, 'yo', '5', 'igualdad')[0];
  assert.strictEqual(o.fall, true);
  play(g, 'yo', '5', o.id);
  assert.strictEqual(g.getState().scores.A, 2);
});

test('Caída: la captura por suma no produce caída', () => {
  const g = scene('1v1', { hands: { yo: ['7', 'K'], rival: ['A'] }, table: ['3', '4', 'Q'], lastThrown: { tableIndex: 1, playerId: 'rival' }, turn: 'yo' });
  const suma = optOf(g, 'yo', '7', 'suma')[0];
  play(g, 'yo', '7', suma.id);
  assert.strictEqual(g.getState().scores.A, 0);
});

test('Caída: igualdad con una carta vieja (no la recién botada) no es caída', () => {
  const g = scene('1v1', { hands: { yo: ['5', 'K'], rival: ['A'] }, table: ['5', '2', 'Q'], lastThrown: { tableIndex: 1, playerId: 'rival' }, turn: 'yo' });
  const o = optOf(g, 'yo', '5', 'igualdad')[0];
  assert.strictEqual(o.fall, false);
  play(g, 'yo', '5', o.id);
  assert.strictEqual(g.getState().scores.A, 0);
});

test('Caída: la carta recién botada capturada solo por escalera no cuenta como caída', () => {
  const g = scene('1v1', { hands: { yo: ['5', 'K'], rival: ['A'] }, table: ['5', '6', 'Q'], lastThrown: { tableIndex: 1, playerId: 'rival' }, turn: 'yo' });
  const o = optOf(g, 'yo', '5', 'igualdad')[0];
  play(g, 'yo', '5', o.id, 1);   // captura el 5 viejo y el 6 por escalera
  assert.strictEqual(g.getState().scores.A, 0);
  assert.strictEqual(g.getState().table.length, 1);
});

test('Caída válida seguida de escalera', () => {
  const g = scene('1v1', { hands: { yo: ['5', 'K'], rival: ['A'] }, table: ['5', '6', '7', 'Q'], lastThrown: { tableIndex: 0, playerId: 'rival' }, turn: 'yo' });
  const o = optOf(g, 'yo', '5', 'igualdad')[0];
  assert.strictEqual(o.ladder.length, 2);
  play(g, 'yo', '5', o.id, 2);
  assert.strictEqual(g.getState().scores.A, 2);
  assert.strictEqual(g.getState().table.length, 1);
});

test('Caída: la carta botada por un compañero no es caída', () => {
  const g = scene('2v2', { hands: { yo: ['5', 'K'], rival1: ['A'], compa: ['2'], rival2: ['3'] }, table: ['5', 'Q'], lastThrown: { tableIndex: 0, playerId: 'compa' }, turn: 'yo' });
  const o = optOf(g, 'yo', '5', 'igualdad')[0];
  assert.strictEqual(o.fall, false);
  play(g, 'yo', '5', o.id);
  assert.strictEqual(g.getState().scores.A, 0);
});

test('Cartas sobrantes de un reparto anterior no producen caída', () => {
  const g = scene('1v1', { hands: { yo: ['5'], rival: ['A'] }, table: ['K'], turn: 'yo', deal: 1, dealer: 1 });
  play(g, 'yo', '5');
  play(g, 'rival', 'A');
  const S = g.getState();
  assert.strictEqual(S.deal, 2, 'se repartió de nuevo');
  assert.strictEqual(S.lastThrown, null);
  assert.strictEqual(g.ctxFor('yo').fallUid, null);
  assert.strictEqual(g.ctxFor('rival').fallUid, null);
  g.hand(g.currentPlayer().id).forEach(c => {
    (g.options(c.uid) || []).forEach(o => assert.strictEqual(o.fall, false));
  });
});

/* --------------------------------- limpia --------------------------------- */
test('Limpia: capturar y dejar la mesa vacía = +2', () => {
  const g = scene('1v1', { hands: { yo: ['7', 'K'], rival: ['A'] }, table: ['3', '4'], turn: 'yo' });
  const s = optOf(g, 'yo', '7', 'suma')[0];
  play(g, 'yo', '7', s.id);
  assert.strictEqual(g.getState().scores.A, 2);
  assert.strictEqual(g.getState().table.length, 0);
});

test('Limpia tras la escalera que el jugador decide hacer; si se detiene antes, no hay limpia', () => {
  const mk = () => scene('1v1', { hands: { yo: ['4', 'K'], rival: ['A'] }, table: ['4', '5', '6'], turn: 'yo' });
  let g = mk();
  play(g, 'yo', '4', optOf(g, 'yo', '4', 'igualdad')[0].id, 2);
  assert.strictEqual(g.getState().scores.A, 2);
  g = mk();
  play(g, 'yo', '4', optOf(g, 'yo', '4', 'igualdad')[0].id, 1);
  assert.strictEqual(g.getState().scores.A, 0, 'quedó el 6 en mesa');
});

test('Botar sobre mesa vacía no es limpia y no da puntos', () => {
  const g = scene('1v1', { hands: { yo: ['7', 'K'], rival: ['A'] }, table: [], turn: 'yo' });
  play(g, 'yo', '7');
  assert.strictEqual(g.getState().scores.A, 0);
  assert.strictEqual(g.getState().table.length, 1);
});

test('Caída y limpia simultáneas: +2 en total, nunca +4', () => {
  const g = scene('1v1', { hands: { yo: ['5', 'K'], rival: ['A'] }, table: ['5'], lastThrown: { tableIndex: 0, playerId: 'rival' }, turn: 'yo' });
  play(g, 'yo', '5', optOf(g, 'yo', '5', 'igualdad')[0].id);
  assert.strictEqual(g.getState().scores.A, 2);
  assert.strictEqual(g.getState().table.length, 0);
});

test('Limpia en la última jugada de la mano y fin de mano', () => {
  const g = scene('1v1', { hands: { yo: ['7'] }, table: ['3', '4'], turn: 'yo', deal: 4, dealer: 1 });
  play(g, 'yo', '7', optOf(g, 'yo', '7', 'suma')[0].id);
  const S = g.getState();
  assert.strictEqual(S.scores.A, 2, 'limpia en la última jugada');
  assert.strictEqual(S.handResults.length, 1);
  assert.strictEqual(S.hand, 2, 'siguiente mano');
});

/* --------------------------------- cartón --------------------------------- */
function lastPlayScene(scores, capA, capB, extra) {
  return scene('1v1', Object.assign({
    hands: { yo: ['K'] }, table: [], turn: 'yo', deal: 4, dealer: 1,
    captured: { yo: capA, rival: capB }, scores
  }, extra || {}));
}

test('Cartón de fin de mano: 22 cartas capturadas = +8; 26 + 8 = 34 (no se limita a 30)', () => {
  const g = lastPlayScene({ A: 26, B: 0 }, 22, 5);
  play(g, 'yo', 'K');
  const S = g.getState();
  assert.strictEqual(S.handResults[0].carton.A, 8);
  assert.strictEqual(S.handResults[0].scoresBefore.A, 26);
  assert.strictEqual(S.scores.A, 34);
  assert.strictEqual(S.phase, 'playing');
});

test('Cartón: un equipo con 30 o más no genera cartón', () => {
  const g = lastPlayScene({ A: 30, B: 0 }, 25, 5);
  play(g, 'yo', 'K');
  assert.strictEqual(g.getState().scores.A, 30);
  assert.strictEqual(g.getState().handResults[0].carton.A, 0);
});

test('Cartón: menos de 20 cartas = 0; cartas de la mesa no cuentan', () => {
  const g = lastPlayScene({ A: 0, B: 0 }, 19, 3);
  play(g, 'yo', 'K');
  assert.deepStrictEqual(g.getState().scores, { A: 0, B: 0 });
  assert.strictEqual(g.getState().handResults[0].leftover, 1, 'la K botada queda en la mesa y no cuenta');
});

test('Cartón en 2v2: se suman las cartas de ambos compañeros', () => {
  const g = scene('2v2', { hands: { yo: ['K'] }, table: [], turn: 'yo', deal: 2, dealer: 3,
    captured: { yo: 10, compa: 12, rival1: 4, rival2: 4 } });
  play(g, 'yo', 'K');
  const S = g.getState();
  assert.deepStrictEqual(S.handResults[0].cards, { A: 22, B: 8 });
  assert.strictEqual(S.scores.A, 8);
});

test('Cartón desde menos de 38 puede llevar a la victoria (28 + 12 = 40)', () => {
  const g = lastPlayScene({ A: 28, B: 0 }, 25, 2);
  play(g, 'yo', 'K');
  assert.strictEqual(g.getState().phase, 'finished');
  assert.strictEqual(g.getState().winner.team, 'A');
  assert.strictEqual(g.getState().scores.A, 40);
});

/* ------------------------------- regla de 38 ------------------------------- */
test('Regla de 38: una limpia desde 38 no suma ni gana', () => {
  const g = scene('1v1', { hands: { yo: ['7', 'K'], rival: ['A'] }, table: ['3', '4'], scores: { A: 38, B: 0 }, turn: 'yo' });
  play(g, 'yo', '7', optOf(g, 'yo', '7', 'suma')[0].id);
  assert.strictEqual(g.getState().scores.A, 38);
  assert.strictEqual(g.getState().phase, 'playing');
});

test('Regla de 38: una caída desde 38 gana la partida (40)', () => {
  const g = scene('1v1', { hands: { yo: ['5', 'K'], rival: ['A'] }, table: ['5', 'Q'], lastThrown: { tableIndex: 0, playerId: 'rival' }, scores: { A: 38, B: 0 }, turn: 'yo' });
  play(g, 'yo', '5', optOf(g, 'yo', '5', 'igualdad')[0].id);
  const S = g.getState();
  assert.strictEqual(S.phase, 'finished');
  assert.strictEqual(S.winner.reason, 'caida');
  assert.strictEqual(S.scores.A, 40);
});

test('Regla de 38: caída + limpia desde 38 gana con +2 (no +4)', () => {
  const g = scene('1v1', { hands: { yo: ['5', 'K'], rival: ['A'] }, table: ['5'], lastThrown: { tableIndex: 0, playerId: 'rival' }, scores: { A: 38, B: 0 }, turn: 'yo' });
  play(g, 'yo', '5', optOf(g, 'yo', '5', 'igualdad')[0].id);
  assert.strictEqual(g.getState().scores.A, 40);
  assert.strictEqual(g.getState().winner.points, 40);
});

test('Regla de 38: ronda ordinaria desde 38 no gana ni suma; sí anota el anuncio', () => {
  const g = Game40.create({ mode: '1v1', seed: 1, dealer: 1, startScores: { A: 38, B: 0 },
    stack: stackFor(['4', '4', '4', 'K', 'Q'], ['A', '2', '3', '5', '6']) });
  assert.strictEqual(g.getState().phase, 'playing');
  assert.strictEqual(g.getState().scores.A, 38);
  assert.ok(g.getState().log.some(l => l.kind === 'ronda' && /regla de 38/.test(l.text)));
});

test('De 30 a 36 se sigue puntuando con caída y limpia', () => {
  const g = scene('1v1', { hands: { yo: ['7', 'K'], rival: ['A'] }, table: ['3', '4'], scores: { A: 30, B: 0 }, turn: 'yo' });
  play(g, 'yo', '7', optOf(g, 'yo', '7', 'suma')[0].id);
  assert.strictEqual(g.getState().scores.A, 32);
});

test('Tras la victoria no se puede seguir jugando', () => {
  const g = scene('1v1', { hands: { yo: ['5', 'K'], rival: ['A'] }, table: ['5', 'Q'], lastThrown: { tableIndex: 0, playerId: 'rival' }, scores: { A: 38, B: 0 }, turn: 'yo' });
  play(g, 'yo', '5', optOf(g, 'yo', '5', 'igualdad')[0].id);
  assert.strictEqual(g.play({ uid: g.uidInHand('yo', 'K') }).ok, false);
});

/* ---------------------------------- undo ---------------------------------- */
test('Undo: restaura el estado completo (incluido azar, mesa, historial y puntaje)', () => {
  const g = Game40.create({ mode: '1v1', seed: 8, humans: ['yo', 'rival'] });
  const before = JSON.parse(g.snapshot());
  const p = g.currentPlayer();
  assert.ok(g.play({ uid: g.legalUids(p.id)[0] }).ok);
  assert.notDeepStrictEqual(JSON.parse(g.snapshot()), before);
  assert.strictEqual(g.undo(), true);
  assert.deepStrictEqual(JSON.parse(g.snapshot()), before);
  assert.ok(g.validate().ok);
});

test('Undo: deshacer varias jugadas una a una devuelve cada estado anterior', () => {
  const g = Game40.create({ mode: '2v2', seed: 4, humans: ['yo', 'rival1', 'compa', 'rival2'] });
  const snaps = [JSON.parse(g.snapshot())];
  for (let i = 0; i < 6; i++) { botaTurns(g, 1); snaps.push(JSON.parse(g.snapshot())); }
  for (let i = 5; i >= 0; i--) { assert.ok(g.undo()); assert.deepStrictEqual(JSON.parse(g.snapshot()), snaps[i]); }
  assert.strictEqual(g.undo(), false, 'no hay más qué deshacer');
});

test('Undo con IA en medio: vuelve al inicio del último turno humano', () => {
  const g = Game40.create({ mode: '2v2', seed: 9, dealer: 3, humans: ['yo'], level: 'basic' });
  const before = JSON.parse(g.snapshot());
  assert.strictEqual(g.currentPlayer().id, 'yo');
  assert.ok(g.play({ uid: g.legalUids('yo')[0] }).ok);
  const n = g.runAI();
  assert.strictEqual(n, 3, 'juegan rival1, compa y rival2');
  assert.strictEqual(g.currentPlayer().id, 'yo');
  assert.ok(g.undo());
  assert.deepStrictEqual(JSON.parse(g.snapshot()), before, 'estado idéntico al inicio de mi turno');
  assert.strictEqual(g.currentPlayer().id, 'yo');
});

test('Undo restaura también una mano/reparto ya cambiados', () => {
  const g = Game40.create({ mode: '1v1', seed: 12, humans: ['yo', 'rival'] });
  botaTurns(g, 9);
  const before = JSON.parse(g.snapshot());
  botaTurns(g, 1);
  assert.strictEqual(g.getState().deal, 2);
  assert.ok(g.undo());
  assert.deepStrictEqual(JSON.parse(g.snapshot()), before);
});

/* ------------------------- pausa de fin de mano ------------------------- */
test('Pausa de fin de mano: entra en hand_end, expone resumen y mantiene determinismo', () => {
  const runMatch = (pauseBetweenHands) => {
    const g = Game40.create({ mode: '1v1', seed: 33, humans: [], pauseBetweenHands });
    let pauses = 0, guard = 0;
    while (g.getState().phase !== 'finished' && guard++ < 800) {
      if (g.getState().phase === 'hand_end') {
        pauses++;
        const v = g.validate();
        assert.ok(v.ok, v.errors.join('; '));
        assert.strictEqual(g.currentPlayer(), null);
        assert.strictEqual(g.aiMove(), null);
        const hr = g.lastHandResult();
        assert.ok(hr && hr.cardsByPlayer && Array.isArray(hr.leftoverRanks));
        assert.ok(hr.cartonStatus && hr.events && hr.nextDealerId);
        assert.ok(g.nextHand().ok);
      } else {
        assert.ok(g.aiMove().ok);
      }
    }
    return { snap: g.snapshot(), pauses };
  };
  const noPause = runMatch(false);
  const withPause = runMatch(true);
  assert.strictEqual(noPause.pauses, 0);
  assert.ok(withPause.pauses >= 1, 'debe pausar al menos una vez entre manos');
  const norm = (s) => {
    const o = JSON.parse(s);
    o.timeline = o.timeline.map(e => { const c = Object.assign({}, e); delete c.logTo; return c; });
    return JSON.stringify(o);
  };
  assert.strictEqual(norm(withPause.snap), norm(noPause.snap), 'pausar entre manos conserva determinismo exacto');
});

test('Pausa de fin de mano: undo desde hand_end restaura el último turno humano', () => {
  const g = Game40.create({ mode: '1v1', seed: 1, empty: true, humans: ['yo'], pauseBetweenHands: true });
  g.setup({
    hands: { yo: ['K'] }, table: ['3', '4'], turn: 'yo', deal: 4, dealer: 1,
    captured: { yo: 20, rival: 4 }, scores: { A: 2, B: 0 }
  });
  const before = JSON.parse(g.snapshot());
  assert.ok(play(g, 'yo', 'K').ok);
  assert.strictEqual(g.getState().phase, 'hand_end');
  assert.strictEqual(g.getState().scores.A, 8, 'cartón de 20 cartas = +6');
  assert.strictEqual(g.lastHandResult().cartonStatus.A, 'awarded');
  assert.strictEqual(g.undo(), true);
  assert.deepStrictEqual(JSON.parse(g.snapshot()), before);
  assert.strictEqual(g.getState().phase, 'playing');
  assert.strictEqual(g.getState().handResults.length, 0);
});
