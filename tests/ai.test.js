'use strict';
const fs = require('fs');
const path = require('path');
const { test, assert } = require('./harness');
const Game40 = require('../game40.js');
const AI = require('../ai40.js');
const Coach = require('../coach40.js');
const sim = require('./simulate.js');

function deepFreeze(o) {
  Object.freeze(o);
  Object.keys(o).forEach(k => { if (o[k] && typeof o[k] === 'object' && !Object.isFrozen(o[k])) deepFreeze(o[k]); });
  return o;
}

// Cambia cartas OCULTAS (manos ajenas y mazo) sin tocar nada visible para `viewerId`.
function swapHidden(g, viewerId) {
  const S = g.getState();
  let swaps = 0;
  S.players.forEach(p => {
    if (p.id === viewerId) return;
    const mine = S.cards.filter(c => c.location === 'HAND' && c.owner === p.id);
    S.deck.slice().forEach(du => {
      const d = S.cards.find(c => c.uid === du);
      const h = mine.find(c => c.rank !== d.rank);
      if (!h || swaps >= 6) return;
      // intercambio de ubicaciones
      h.location = 'DECK'; h.owner = null;
      d.location = 'HAND'; d.owner = p.id;
      S.deck[S.deck.indexOf(du)] = h.uid;
      mine.splice(mine.indexOf(h), 1, d);
      swaps++;
    });
  });
  return swaps;
}

test('IA: la vista no contiene ninguna carta de manos ajenas', () => {
  ['1v1', '2v2'].forEach(mode => {
    const g = Game40.create({ mode, seed: 31, humans: [], level: 'strong' });
    for (let i = 0; i < 25; i++) {
      const S = g.getState();
      S.players.forEach(p => {
        const view = g.buildView(p.id);
        const json = JSON.stringify(view);
        S.players.filter(o => o.id !== p.id).forEach(o => {
          g.hand(o.id).forEach(c => {
            // un uid ajeno solo puede aparecer si ya es público (mesa o capturas); en la mano jamás
            const pub = view.table.some(t => t.uid === c.uid) || view.captured.some(t => t.uid === c.uid);
            assert.ok(!json.includes('"' + c.uid + '"') || pub, p.id + ' ve la carta oculta ' + c.uid + ' de ' + o.id);
          });
        });
        assert.deepStrictEqual(view.hand, g.hand(p.id));
      });
      if (!g.aiMove()) break;
    }
  });
});

test('IA: cambiar cartas ocultas no cambia su vista ni su decisión (todos los niveles)', () => {
  let totalSwaps = 0;
  ['1v1', '2v2'].forEach(mode => {
    for (let seed = 1; seed <= 6; seed++) {
      const g = Game40.create({ mode, seed, humans: [], undo: false });
      for (let k = 0; k < 7; k++) g.aiMove();
      const S = g.getState();
      if (S.phase !== 'playing') continue;
      const pid = g.currentPlayer().id;
      const before = g.buildView(pid);
      const decisions = AI.LEVELS.map(l => AI.choose(deepFreeze(JSON.parse(JSON.stringify(before))), l));
      const swaps = swapHidden(g, pid);
      totalSwaps += swaps;
      const after = g.buildView(pid);
      assert.deepStrictEqual(after, before, 'la vista cambió al alterar información oculta (swaps=' + swaps + ')');
      AI.LEVELS.forEach((l, i) => assert.deepStrictEqual(AI.choose(after, l), decisions[i], 'decisión distinta en ' + l));
    }
  });
  assert.ok(totalSwaps > 20, 'la prueba sí alteró cartas ocultas (' + totalSwaps + ' intercambios)');
});

test('IA: ai40.js solo depende de reglas y probabilidades (no importa el motor de partida)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'ai40.js'), 'utf8');
  assert.ok(!/Game40/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'ai40.js referencia Game40');
  assert.ok(!/getState|\.cards\b|\.deck\b/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'ai40.js toca el estado interno');
  const coach = fs.readFileSync(path.join(__dirname, '..', 'coach40.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/Game40|getState/.test(coach), 'coach40.js toca el estado interno');
});

test('IA: nunca propone jugadas ilegales y respeta la ronda obligatoria', () => {
  const g = Game40.create({ mode: '1v1', seed: 1, dealer: 0, humans: [], level: 'strong',
    stack: ['A', '2', '3', '5', '6', '4', '4', '4', 'K', 'Q'] });
  // dealer 0 → empieza el rival (índice 1); le tocó la ronda de 4
  const S = g.getState();
  assert.strictEqual(g.currentPlayer().id, 'rival');
  assert.strictEqual(S.forcedRank.rival, undefined, 'la ronda es de quien tiene 4,4,4');
  const g2 = Game40.create({ mode: '1v1', seed: 1, dealer: 1, humans: [], level: 'strong',
    stack: ['4', '4', '4', 'K', 'Q', 'A', '2', '3', '5', '6'] });
  AI.LEVELS.forEach(level => {
    const view = g2.buildView('yo');
    const a = AI.choose(view, level);
    assert.ok(view.legalUids.indexOf(a.uid) >= 0, level + ' juega una carta no permitida');
    assert.strictEqual(view.hand.find(c => c.uid === a.uid).rank, '4');
  });
});

test('IA: en 2v2 distingue compañero y rivales', () => {
  const g = Game40.create({ mode: '2v2', seed: 5, humans: [] });
  const v = g.buildView('yo');
  assert.strictEqual(v.partnerId, 'compa');
  assert.deepStrictEqual(v.players.filter(p => p.relation === 'rival').map(p => p.id).sort(), ['rival1', 'rival2']);
  assert.strictEqual(v.nextPlayerId, 'rival1', 'a mi derecha juega un rival');
  const vc = g.buildView('compa');
  assert.strictEqual(vc.partnerId, 'yo');
  assert.strictEqual(vc.nextPlayerId, 'rival2');
});

test('IA: aprovecha una caída disponible (medio y fuerte) y evita botar una carta muy expuesta', () => {
  const g = Game40.create({ mode: '1v1', seed: 1, empty: true, humans: [] });
  g.setup({ hands: { yo: ['5', 'K', 'A'], rival: ['2', '3', '4'] }, table: ['5', 'Q'], lastThrown: { tableIndex: 0, playerId: 'rival' }, turn: 'yo' });
  ['medium', 'strong'].forEach(level => {
    const a = AI.choose(g.buildView('yo'), level);
    assert.strictEqual(g.getState().cards.find(c => c.uid === a.uid).rank, '5', level + ' debía cobrar la caída');
    assert.ok(a.captureId && a.captureId.indexOf('ig:') === 0);
  });
});

test('IA fuerte: en 38 evita dar caída y busca la caída ganadora', () => {
  const g = Game40.create({ mode: '1v1', seed: 1, empty: true, humans: [] });
  g.setup({ hands: { yo: ['5', 'K', 'A'], rival: ['2', '3', '4'] }, table: ['5', 'Q'], lastThrown: { tableIndex: 0, playerId: 'rival' }, scores: { A: 38, B: 0 }, turn: 'yo' });
  const a = AI.choose(g.buildView('yo'), 'strong');
  const r = g.play(a);
  assert.ok(r.ok);
  assert.strictEqual(g.getState().phase, 'finished', 'la caída desde 38 gana');
});

test('Determinismo: la misma semilla produce la misma partida completa entre IA', () => {
  const run = () => { const r = sim.playOne('2v2', 4242, sim.levelsFor('2v2', 'strong', 'medium'), 50); return JSON.stringify(r); };
  assert.strictEqual(run(), run());
  const a = sim.playOne('1v1', 11, sim.levelsFor('1v1', 'medium', 'medium'), 50);
  const b = sim.playOne('1v1', 12, sim.levelsFor('1v1', 'medium', 'medium'), 50);
  assert.notStrictEqual(JSON.stringify(a), JSON.stringify(b));
});

test('Simulación: partidas completas 1v1 y 2v2 sin estados imposibles, bloqueos ni errores de puntaje', () => {
  const levels = ['basic', 'medium', 'strong'];
  ['1v1', '2v2'].forEach(mode => {
    levels.forEach(a => levels.forEach(b => {
      const r = sim.versus(mode, a, b, 12, 500);
      assert.deepStrictEqual(r.anomalies, [], mode + ' ' + a + ' vs ' + b + ': ' + JSON.stringify(r.anomalies.slice(0, 2)));
      assert.strictEqual(r.xWins + r.yWins, r.games, 'todas las partidas terminan');
    }));
  });
});

test('IA fuerte es claramente mejor que la básica (1v1 y 2v2), sin información oculta', () => {
  ['1v1', '2v2'].forEach(mode => {
    const r = sim.versus(mode, 'strong', 'basic', 80, 9000);
    assert.deepStrictEqual(r.anomalies, []);
    assert.ok(r.xRate >= 0.7, mode + ': la fuerte solo ganó ' + (100 * r.xRate).toFixed(1) + '%');
  });
});

test('IA fuerte supera a la media', () => {
  const r1 = sim.versus('1v1', 'strong', 'medium', 150, 20000);
  assert.ok(r1.xRate > 0.5, '1v1 fuerte vs media: ' + (100 * r1.xRate).toFixed(1) + '%');
});

/* ------------------------------------ coach ------------------------------------ */
test('Coach: la memoria es consistente (40 cartas) y no revela manos ajenas', () => {
  const g = Game40.create({ mode: '2v2', seed: 3, humans: ['yo'], level: 'medium' });
  g.runAI();
  const view = g.buildView('yo');
  const m = Coach.memory(view);
  assert.strictEqual(m.ranks.length, 10);
  const inHand = m.ranks.reduce((s, r) => s + r.inHand, 0);
  assert.strictEqual(inHand, view.hand.length);
  m.ranks.forEach(r => assert.strictEqual(r.seen + r.unseen, 4));
  const before = JSON.stringify(Coach.memory(view));
  swapHidden(g, 'yo');
  assert.strictEqual(JSON.stringify(Coach.memory(g.buildView('yo'))), before, 'el coach no depende de cartas ocultas');
});

test('Coach: analiza la selección, sugiere una jugada legal y distingue dato / probabilidad', () => {
  const g = Game40.create({ mode: '1v1', seed: 14, humans: ['yo'], level: 'medium' });
  g.runAI();
  const view = g.buildView('yo');
  const sel = Coach.analyzeSelection(view, view.legalUids[0]);
  assert.ok(sel.lines.length > 0 && sel.lines.length <= 6, 'pocas líneas');
  assert.ok(sel.lines.some(l => l.kind === 'dato') && sel.lines.some(l => l.kind === 'prob'));
  const sug = Coach.suggest(view);
  assert.ok(view.legalUids.indexOf(sug.action.uid) >= 0);
  const r = g.play(sug.action);
  assert.ok(r.ok, r.error);
  const ex = Coach.explainPlay(r.entry);
  assert.ok(ex.lines.length >= 2);
  const rev = Coach.review(r.entry);
  assert.strictEqual(rev.verdict, 'ok', 'seguir la sugerencia es siempre una buena decisión');
});

test('Coach: la revisión detecta una jugada claramente peor', () => {
  const g = Game40.create({ mode: '1v1', seed: 1, empty: true, humans: ['yo'] });
  g.setup({ hands: { yo: ['5', 'K', 'A'], rival: ['2', '3', '4'] }, table: ['5', 'Q'], lastThrown: { tableIndex: 0, playerId: 'rival' }, turn: 'yo' });
  const r = g.play({ uid: g.uidInHand('yo', 'A'), captureId: null, ladder: 0 });
  const rev = Coach.review(r.entry);
  assert.strictEqual(rev.verdict, 'mejor');
  assert.ok(/5/.test(rev.best));
});
