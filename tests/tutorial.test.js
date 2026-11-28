'use strict';
const { test, assert } = require('./harness');
const Game40 = require('../game40.js');
const Flow40 = require('../flow40.js');
const Tutorial40 = require('../tutorial40.js');

test('Tutorial: 7 módulos completos se validan sobre el motor real sin duplicar reglas', () => {
  const modules = new Set(Tutorial40.STEPS.map(s => s.moduleIndex));
  assert.deepStrictEqual([...modules], [1, 2, 3, 4, 5, 6, 7]);

  const sess = Tutorial40.createSession(Game40);

  // Paso 1: objetivo y botar
  let cur = sess.current();
  assert.strictEqual(cur.step.id, 'm1-objetivo');
  assert.ok(cur.game.validate().ok);
  let r = cur.game.play({ uid: cur.game.legalUids('yo')[0], captureId: null, ladder: 0 });
  assert.strictEqual(sess.evaluateEntry(r.entry).passed, true);
  sess.next();

  // Paso 2A: igualdad (probamos fallo por botar y recuperación con retry)
  cur = sess.current();
  assert.strictEqual(cur.step.id, 'm2a-igualdad');
  let bad = cur.game.play({ uid: cur.game.uidInHand('yo', '6'), captureId: null, ladder: 0 });
  let evBad = sess.evaluateEntry(bad.entry);
  assert.strictEqual(evBad.passed, false);
  assert.ok(/igualdad/i.test(evBad.feedback));
  sess.retry();
  cur = sess.current();
  let opt6 = cur.game.options(cur.game.uidInHand('yo', '6')).find(o => o.type === 'igualdad');
  r = cur.game.play({ uid: cur.game.uidInHand('yo', '6'), captureId: opt6.id, ladder: 0 });
  assert.strictEqual(sess.evaluateEntry(r.entry).passed, true);
  sess.next();

  // Paso 2B: suma con As = 1
  cur = sess.current();
  assert.strictEqual(cur.step.id, 'm2b-suma');
  let optSum = cur.game.options(cur.game.uidInHand('yo', '6')).find(o => o.type === 'suma');
  assert.ok(optSum);
  r = cur.game.play({ uid: cur.game.uidInHand('yo', '6'), captureId: optSum.id, ladder: 0 });
  assert.strictEqual(sess.evaluateEntry(r.entry).passed, true);
  sess.next();

  // Paso 3: escalera con salto 7 -> J
  cur = sess.current();
  assert.strictEqual(cur.step.id, 'm3-escalera');
  let optEsc = cur.game.options(cur.game.uidInHand('yo', '6')).find(o => o.type === 'igualdad');
  assert.ok(optEsc.ladder.length >= 2);
  r = cur.game.play({ uid: cur.game.uidInHand('yo', '6'), captureId: optEsc.id, ladder: 2 });
  assert.strictEqual(sess.evaluateEntry(r.entry).passed, true);
  sess.next();

  // Paso 4: caída sobre el 5 recién botado (habiendo dos 5 en mesa)
  cur = sess.current();
  assert.strictEqual(cur.step.id, 'm4-caida');
  let opts5 = cur.game.options(cur.game.uidInHand('yo', '5'));
  assert.strictEqual(opts5.length, 2);
  let old5 = opts5.find(o => !o.fall);
  r = cur.game.play({ uid: cur.game.uidInHand('yo', '5'), captureId: old5.id, ladder: 0 });
  assert.strictEqual(sess.evaluateEntry(r.entry).passed, false, 'elegir el 5 viejo no es caída');
  sess.retry();
  cur = sess.current();
  let fall5 = cur.game.options(cur.game.uidInHand('yo', '5')).find(o => o.fall);
  r = cur.game.play({ uid: cur.game.uidInHand('yo', '5'), captureId: fall5.id, ladder: 0 });
  assert.strictEqual(sess.evaluateEntry(r.entry).passed, true);
  sess.next();

  // Paso 5A: limpia (+2)
  cur = sess.current();
  assert.strictEqual(cur.step.id, 'm5a-limpia');
  let optLim = cur.game.options(cur.game.uidInHand('yo', '7')).find(o => o.type === 'suma');
  r = cur.game.play({ uid: cur.game.uidInHand('yo', '7'), captureId: optLim.id, ladder: 0 });
  assert.strictEqual(sess.evaluateEntry(r.entry).passed, true);
  sess.next();

  // Paso 5B: caída + limpia = +2 total
  cur = sess.current();
  assert.strictEqual(cur.step.id, 'm5b-caida-limpia');
  let optCL = cur.game.options(cur.game.uidInHand('yo', '4'))[0];
  r = cur.game.play({ uid: cur.game.uidInHand('yo', '4'), captureId: optCL.id, ladder: 0 });
  assert.strictEqual(cur.game.getState().scores.A, 6, '4 + 2 = 6 (no +4)');
  assert.strictEqual(sess.evaluateEntry(r.entry).passed, true);
  sess.next();

  // Paso 6A: cartón y hand_end
  cur = sess.current();
  assert.strictEqual(cur.step.id, 'm6a-carton');
  let optC = cur.game.options(cur.game.uidInHand('yo', '5'))[0];
  r = cur.game.play({ uid: cur.game.uidInHand('yo', '5'), captureId: optC.id, ladder: 0 });
  assert.strictEqual(cur.game.getState().phase, 'hand_end');
  assert.strictEqual(cur.game.lastHandResult().carton.A, 8);
  assert.strictEqual(sess.evaluateEntry(r.entry).passed, true);
  sess.next();

  // Paso 6B: ronda obligatoria
  cur = sess.current();
  assert.strictEqual(cur.step.id, 'm6b-ronda');
  assert.strictEqual(cur.game.legalUids('yo').length, 3);
  r = cur.game.play({ uid: cur.game.legalUids('yo')[0], captureId: null, ladder: 0 });
  assert.strictEqual(sess.evaluateEntry(r.entry).passed, true);
  sess.next();

  // Paso 7: regla de 38 (limpia por suma NO gana; caída sí)
  cur = sess.current();
  assert.strictEqual(cur.step.id, 'm7-regla38');
  let optSum7 = cur.game.options(cur.game.uidInHand('yo', '7')).find(o => o.type === 'suma');
  bad = cur.game.play({ uid: cur.game.uidInHand('yo', '7'), captureId: optSum7.id, ladder: 0 });
  assert.strictEqual(sess.evaluateEntry(bad.entry).passed, false);
  sess.retry();
  cur = sess.current();
  const flow = Flow40.create({ game: cur.game, speed: 'paused', handPause: true });
  let optCaida6 = cur.game.options(cur.game.uidInHand('yo', '6')).find(o => o.fall);
  flow.select(cur.game.uidInHand('yo', '6'));
  flow.choose(optCaida6.id);
  r = flow.confirm();
  const fin = sess.evaluateEntry(r.entry);
  assert.strictEqual(fin.passed, true);
  assert.strictEqual(fin.done, true);
  assert.strictEqual(cur.game.getState().phase, 'finished');
  assert.ok(cur.game.validate().ok);
});
