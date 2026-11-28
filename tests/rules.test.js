'use strict';
const { test, assert } = require('./harness');
const R = require('../rules40.js');
const Perros = require('../perros40.js');

const T = (...ranks) => ranks.map((r, i) => ({ uid: 'T' + i + r, rank: r }));
const C = (rank, uid) => ({ uid: uid || 'H-' + rank, rank });

/* ------------------------------ baraja ------------------------------ */
test('Baraja: 40 cartas, cuatro copias de cada valor, UID únicos', () => {
  const d = R.buildDeck();
  assert.strictEqual(d.length, 40);
  assert.strictEqual(new Set(d.map(c => c.uid)).size, 40);
  R.RANKS.forEach(r => assert.strictEqual(d.filter(c => c.rank === r).length, 4, 'copias de ' + r));
  assert.deepStrictEqual(R.RANKS, ['A', '2', '3', '4', '5', '6', '7', 'J', 'Q', 'K']);
});

test('Valores: A vale 1, J/Q/K no son numéricas', () => {
  assert.strictEqual(R.VALUE.A, 1);
  ['J', 'Q', 'K'].forEach(r => assert.strictEqual(R.isNumeric(r), false));
  ['A', '2', '7'].forEach(r => assert.strictEqual(R.isNumeric(r), true));
});

test('Azar: la misma semilla produce el mismo barajado; otra semilla, otro', () => {
  const a = R.shuffle(R.buildDeck().map(c => c.uid), { rng: 99 });
  const b = R.shuffle(R.buildDeck().map(c => c.uid), { rng: 99 });
  const c = R.shuffle(R.buildDeck().map(c => c.uid), { rng: 100 });
  assert.deepStrictEqual(a, b);
  assert.notDeepStrictEqual(a, c);
});

/* ------------------------------ igualdad ------------------------------ */
test('Igualdad con cartas repetidas en mesa: solo se captura una', () => {
  const table = T('7', '7', 'K');
  const opts = R.findCaptureOptions('7', table, {});
  const ig = opts.filter(o => o.type === 'igualdad');
  assert.strictEqual(ig.length, 1, 'una sola opción de igualdad');
  const plan = R.planPlay(table, C('7'), { captureId: ig[0].id, ladder: 0 }, {});
  assert.strictEqual(plan.ok, true);
  assert.strictEqual(plan.capturedUids.length, 2, 'la carta jugada + una carta');
  assert.strictEqual(plan.tableAfter.filter(e => e.rank === '7').length, 1, 'queda un 7 en mesa');
});

/* -------------------------------- suma -------------------------------- */
test('Suma: 7 captura 3+4, 6 captura 4+2, 6 captura 5+A', () => {
  const has = (rank, table, a, b) => R.findCaptureOptions(rank, table, {}).some(o =>
    o.type === 'suma' && o.ranks.slice().sort().join() === [a, b].sort().join());
  assert.ok(has('7', T('3', '4', 'K'), '3', '4'));
  assert.ok(has('6', T('4', '2', 'K'), '4', '2'));
  assert.ok(has('6', T('5', 'A', 'K'), '5', 'A'), 'A vale 1 y participa en sumas');
  assert.ok(has('2', T('A', 'A', 'K'), 'A', 'A'), '2 = A + A');
});

test('Suma: se rechazan sumas de tres o más cartas', () => {
  // 1+2+3 = 6 pero no se permite sumar tres cartas.
  const opts = R.findCaptureOptions('6', T('A', '2', '3'), {});
  assert.strictEqual(opts.filter(o => o.type === 'suma').length, 0);
  // Una suma siempre usa exactamente dos cartas.
  R.findCaptureOptions('7', T('3', '4', 'A', '2', '5'), {}).filter(o => o.type === 'suma')
    .forEach(o => assert.strictEqual(o.uids.length, 2));
});

test('Suma: J, Q y K no participan y no pueden sumar', () => {
  assert.strictEqual(R.findCaptureOptions('7', T('J', 'Q', 'K'), {}).length, 0);
  assert.strictEqual(R.findCaptureOptions('J', T('3', '4', '7'), {}).filter(o => o.type === 'suma').length, 0,
    'una figura jugada no captura por suma');
});

test('Suma: opciones equivalentes se ofrecen una sola vez; sumas distintas, todas', () => {
  const opts = R.findCaptureOptions('7', T('3', '3', '4', '2', '5'), {}).filter(o => o.type === 'suma');
  const keys = opts.map(o => o.ranks.join('+')).sort();
  assert.deepStrictEqual(keys, ['2+5', '3+4']);
});

test('Elección: igualdad y suma disponibles a la vez; el jugador toma solo una', () => {
  const table = T('7', '3', '4');
  const opts = R.findCaptureOptions('7', table, {});
  assert.ok(opts.some(o => o.type === 'igualdad') && opts.some(o => o.type === 'suma'));
  const suma = opts.find(o => o.type === 'suma');
  const plan = R.planPlay(table, C('7'), { captureId: suma.id, ladder: 0 }, {});
  assert.deepStrictEqual(plan.tableAfter.map(e => e.rank), ['7'], 'el 7 de la mesa no se lleva');
  assert.strictEqual(plan.type, 'suma');
});

test('No se puede pedir una captura inexistente ni una escalera sin captura', () => {
  assert.strictEqual(R.planPlay(T('3'), C('7'), { captureId: 'ig:zzz', ladder: 0 }, {}).ok, false);
  assert.strictEqual(R.planPlay(T('3'), C('7'), { captureId: null, ladder: 1 }, {}).ok, false);
});

/* ------------------------------ escalera ------------------------------ */
test('Escalera desordenada: no importa el orden físico en mesa', () => {
  const table = T('K', '6', '5', '4');
  const opt = R.findCaptureOptions('4', table, {})[0];
  const lad = R.ladderCandidates('4', table.filter(e => !opt.uids.includes(e.uid)));
  assert.deepStrictEqual(lad.map(e => e.rank), ['5', '6'], 'K no entra: falta el 7');
  const plan = R.planPlay(table, C('4'), { captureId: opt.id, ladder: 2 }, {});
  assert.deepStrictEqual(plan.tableAfter.map(e => e.rank), ['K']);
});

test('Escalera después de una suma: 7 con 3+4 continúa J-Q-K', () => {
  const table = T('3', '4', 'J', 'Q', 'K');
  const suma = R.findCaptureOptions('7', table, {}).find(o => o.type === 'suma');
  const plan = R.planPlay(table, C('7'), { captureId: suma.id, ladder: 3 }, {});
  assert.strictEqual(plan.ok, true);
  assert.strictEqual(plan.capturedUids.length, 1 + 2 + 3);
  assert.strictEqual(plan.tableAfter.length, 0);
  assert.strictEqual(plan.events.limpia, true);
});

test('Escalera opcional: se puede no continuar o detenerse antes', () => {
  const table = T('4', '5', '6', '7');
  const opt = R.findCaptureOptions('4', table, {})[0];
  const p0 = R.planPlay(table, C('4'), { captureId: opt.id, ladder: 0 }, {});
  const p1 = R.planPlay(table, C('4'), { captureId: opt.id, ladder: 1 }, {});
  const p3 = R.planPlay(table, C('4'), { captureId: opt.id, ladder: 3 }, {});
  assert.deepStrictEqual(p0.tableAfter.map(e => e.rank), ['5', '6', '7']);
  assert.deepStrictEqual(p1.tableAfter.map(e => e.rank), ['6', '7']);
  assert.deepStrictEqual(p3.tableAfter.map(e => e.rank), []);
  assert.strictEqual(R.planPlay(table, C('4'), { captureId: opt.id, ladder: 4 }, {}).ok, false, 'más pasos de los disponibles');
});

test('Escalera: una sola copia por valor y se detiene al faltar un valor', () => {
  const table = T('4', '5', '5', '6', '6', '7', 'Q');
  const opt = R.findCaptureOptions('4', table, {})[0];
  const rest = table.filter(e => !opt.uids.includes(e.uid));
  const lad = R.ladderCandidates('4', rest);
  assert.deepStrictEqual(lad.map(e => e.rank), ['5', '6', '7'], 'Q no entra: falta la J');
  assert.strictEqual(new Set(lad.map(e => e.rank)).size, lad.length);
});

test('Escalera: A→2→…→7→J→Q→K y K es el último (no vuelve a A)', () => {
  const lad1 = R.ladderCandidates('A', T('2', '3', '4'));
  assert.deepStrictEqual(lad1.map(e => e.rank), ['2', '3', '4']);
  const lad2 = R.ladderCandidates('K', T('A', '2', '3'));
  assert.strictEqual(lad2.length, 0);
  const lad3 = R.ladderCandidates('6', T('7', 'J', 'Q', 'K'));
  assert.deepStrictEqual(lad3.map(e => e.rank), ['7', 'J', 'Q', 'K']);
});

/* -------------------------------- cartón -------------------------------- */
test('Cartón: todos los ejemplos confirmados', () => {
  const exp = { 0: 0, 10: 0, 19: 0, 20: 6, 21: 8, 22: 8, 23: 10, 24: 10, 25: 12, 26: 12, 27: 14, 28: 14, 29: 16 };
  Object.keys(exp).forEach(k => assert.strictEqual(R.cartonPoints(+k), exp[k], 'cartón de ' + k));
});

test('Cartón: solo genera con menos de 30 puntos', () => {
  assert.strictEqual(R.cartonApplies(0), true);
  assert.strictEqual(R.cartonApplies(29), true);
  assert.strictEqual(R.cartonApplies(30), false);
  assert.strictEqual(R.cartonApplies(38), false);
});

/* ----------------------------- puntaje/victoria ----------------------------- */
test('Cartón 26 + 8 = 34: no se limita a 30', () => {
  const r = R.addPoints(26, R.cartonPoints(22), 'carton');
  assert.strictEqual(r.score, 34);
  assert.strictEqual(r.won, false);
});

test('Regla de 38: limpia, ronda y cartón no puntúan ni ganan; caída gana', () => {
  ['limpia', 'ronda', 'carton'].forEach(k => {
    const r = R.addPoints(38, 2, k);
    assert.strictEqual(r.score, 38, k);
    assert.strictEqual(r.won, false, k);
    assert.strictEqual(r.ignored, true, k);
  });
  const c = R.addPoints(38, 2, 'caida');
  assert.strictEqual(c.score, 40);
  assert.strictEqual(c.won, true);
});

test('Castigo: +10 gana aunque no estén en 38 y no se limita a 38/40', () => {
  const r = R.addPoints(32, 10, 'castigo');
  assert.strictEqual(r.score, 42);
  assert.strictEqual(r.won, true);
  assert.strictEqual(R.addPoints(28, 10, 'castigo').won, false);
});

test('Ronda de cuatro: victoria automática sin tocar el marcador', () => {
  const r = R.addPoints(12, 0, 'ronda4');
  assert.strictEqual(r.won, true);
  assert.strictEqual(r.score, 12);
});

test('Llegar a 30 no termina la partida y de 30 a 36 se puntúa con caída/limpia', () => {
  assert.strictEqual(R.addPoints(30, 2, 'limpia').score, 32);
  assert.strictEqual(R.addPoints(36, 2, 'caida').score, 38);
  assert.strictEqual(R.addPoints(36, 2, 'caida').won, false);
});

test('Ronda: detecta tres (ronda) y cuatro (victoria)', () => {
  assert.deepStrictEqual(R.detectRonda(['4', '4', '4', 'K', 'Q']), { rank: '4', count: 3 });
  assert.deepStrictEqual(R.detectRonda(['7', '7', '7', '7', 'K']), { rank: '7', count: 4 });
  assert.strictEqual(R.detectRonda(['4', '4', 'K', 'K', 'Q']), null);
});

/* -------------------------------- perros -------------------------------- */
test('Perros: representación de los ejemplos confirmados', () => {
  const rep = p => { const r = Perros.represent(p); return [r.flipped, r.visible]; };
  assert.deepStrictEqual(rep(0), [0, 0]);
  assert.deepStrictEqual(rep(2), [0, 1]);
  assert.deepStrictEqual(rep(4), [0, 2]);
  assert.deepStrictEqual(rep(8), [0, 4]);
  assert.deepStrictEqual(rep(10), [1, 0]);
  assert.deepStrictEqual(rep(12), [1, 1]);
  assert.deepStrictEqual(rep(38), [3, 4]);
  assert.deepStrictEqual(rep(40), [4, 0]);
  assert.deepStrictEqual(rep(42), [4, 0], 'más de 40 sigue mostrando 4 volteados');
});

test('Perros: 14 perros en total y diferencias para animar', () => {
  assert.strictEqual(Perros.TOTAL, 14);
  assert.strictEqual(Object.keys(Perros.INVENTORY).reduce((s, k) => s + Perros.INVENTORY[k], 0), 14);
  const d = Perros.diff(8, 10);
  assert.strictEqual(d.flips, 1);
  assert.strictEqual(d.returned, 4, 'las cuatro visibles se devuelven');
  assert.strictEqual(Perros.diff(2, 4).added, 1);
  // Nunca hay más de 8 cartas en uso y siempre los puntos coinciden.
  for (let p = 0; p <= 40; p += 2) {
    const r = Perros.represent(p);
    assert.strictEqual(r.total, p);
    assert.ok(r.cards.length <= 8);
  }
});
