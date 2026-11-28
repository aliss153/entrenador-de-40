'use strict';
/**
 * Compatibilidad con la calculadora existente: se carga la página real
 * (mismos <script> y mismos ids) en un DOM simulado y se ejercitan sus
 * funciones globales y la API Sim40.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { test, assert } = require('./harness');

const ROOT = path.join(__dirname, '..');
const CALC_HTML = fs.readFileSync(path.join(ROOT, 'contador_y_calculadora_de_probabilidades_40_ecuatoriano.html'), 'utf8');

function fakeEl(id) {
  const classes = new Set();
  return {
    id, innerHTML: '', textContent: '', className: '', value: id === 'nextOppCardsRange' ? '5' : '', style: {}, disabled: false,
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), toggle: c => (classes.has(c) ? classes.delete(c) : classes.add(c)), contains: c => classes.has(c) }
  };
}

function loadPage(html) {
  const ids = {};
  (html.match(/\bid="([^"]+)"/g) || []).forEach(m => { ids[m.slice(4, -1)] = true; });
  const els = {};
  const listeners = {};
  const timers = [];
  const sandbox = {
    console, Math, JSON, Date, Set, Object, Array, Number, String, Promise,
    document: { getElementById: id => (ids[id] ? (els[id] = els[id] || fakeEl(id)) : null) },
    setTimeout: (fn, ms) => { timers.push({ fn, ms: ms || 0 }); return timers.length; },
    clearTimeout: () => {},
    confirm: () => true
  };
  sandbox.window = sandbox;
  sandbox.addEventListener = (n, fn) => { (listeners[n] = listeners[n] || []).push(fn); };
  sandbox.dispatchEvent = () => true;
  const ctx = vm.createContext(sandbox);
  const scripts = (html.match(/<script src="\.\/([^"]+)"><\/script>/g) || []).map(s => s.match(/src="\.\/([^"]+)"/)[1]);
  scripts.forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
  const run = code => vm.runInContext(code, ctx);
  const fire = name => (listeners[name] || []).forEach(fn => fn({}));
  const flush = (max) => { let n = 0; while (timers.length && n < (max || 800)) { timers.shift().fn(); n++; } return n; };
  return { ctx, run, fire, flush, els, scripts, ids, el: id => els[id] };
}

// Probabilidad exacta independiente (BigInt) para contrastar la calculadora.
function C(n, k) { let r = 1n; for (let i = 1n; i <= BigInt(k); i++) r = r * (BigInt(n) - i + 1n) / i; return r; }
function exactAtLeastOne(N, K, n) {
  if (K <= 0 || n <= 0 || N <= 0) return 0;
  if (K >= N) return 100;
  if (n > N - K) return 100;
  const zero = Number(C(N - K, n)), tot = Number(C(N, n));
  return (1 - zero / tot) * 100;
}

test('Calculadora: la página carga sus scripts en orden y expone las funciones globales existentes', () => {
  const pg = loadPage(CALC_HTML);
  assert.deepStrictEqual(pg.scripts, ['prob40.js', 'rules40.js', 'game40.js', 'ai40.js', 'sim40-core.js']);
  pg.fire('load');
  ['addSeen', 'removeSeen', 'addInHand', 'removeInHand', 'playFromMyHand', 'resetRank', 'resetRankWithWarning',
    'toggleMnemonics', 'nextHandDeal', 'resetAll', 'setGameMode', 'updateNextOppCards', 'setHandPhase',
    'clearMyHandOnly', 'calcAtLeastOneProb', 'combinations', 'formatProb', 'render', 'initCounts', 'showToast'
  ].forEach(fn => assert.strictEqual(pg.run('typeof ' + fn), 'function', fn));
  assert.strictEqual(pg.run('typeof CARD_RANKS'), 'object');
  assert.strictEqual(pg.run('CARD_RANKS.length'), 10);
  assert.deepStrictEqual(JSON.parse(pg.run('JSON.stringify(CARD_RANKS.map(r => r.id))')), ['A', '2', '3', '4', '5', '6', '7', 'J', 'Q', 'K']);
  ['start', 'reset', 'setMode', 'togglePause', 'setAiDelay', 'undo', 'playCard', 'revealHand', 'syncCounter',
    'aiTurn', 'runAllAI', 'validate', 'buildView', 'detectCaptures', 'currentPlayer', 'getState', 'getTimeline', 'getHandoffFor'
  ].forEach(fn => assert.strictEqual(pg.run('typeof Sim40.' + fn), 'function', 'Sim40.' + fn));
});

test('Calculadora: la matemática hipergeométrica coincide con el cálculo exacto', () => {
  const pg = loadPage(CALC_HTML);
  let checked = 0;
  for (let N = 1; N <= 40; N += 3) for (let K = 0; K <= 4; K++) for (let n = 0; n <= 5; n++) {
    const got = pg.run(`calcAtLeastOneProb(${N}, ${K}, ${n})`);
    assert.ok(Math.abs(got - exactAtLeastOne(N, K, n)) < 1e-9, `N=${N} K=${K} n=${n}`);
    checked++;
  }
  assert.ok(checked > 100);
  assert.strictEqual(pg.run('formatProb(calcAtLeastOneProb(40, 4, 5))'), '43%');   // ≥1% se redondea a entero (comportamiento original)
  assert.strictEqual(pg.run('formatProb(0.4)'), '0.4%');   // <1% conserva un decimal
  assert.strictEqual(pg.run('formatProb(0)'), '0%');
});

test('Calculadora: se inicializa, cuenta cartas y calcula riesgos sin errores', () => {
  const pg = loadPage(CALC_HTML);
  pg.fire('load');
  assert.strictEqual((pg.el('cardsGrid').innerHTML.match(/<article/g) || []).length, 10);
  assert.strictEqual(Number(pg.el('totalUnseenEl').textContent), 40);
  pg.run("addSeen('K'); addSeen('K'); addInHand('7'); addInHand('7'); addSeen('A')");
  assert.strictEqual(Number(pg.el('totalAccountedEl').textContent), 5);
  assert.strictEqual(Number(pg.el('totalUnseenEl').textContent), 35);
  assert.ok(/2 \/ 5 cartas/.test(pg.el('myHandCounterBadge').textContent));
  pg.run("playFromMyHand('7')");
  assert.strictEqual(pg.run("state.counts['7'].inHand"), 1);
  assert.strictEqual(pg.run("state.counts['7'].seen"), 1);
  pg.run("setGameMode(2); setHandPhase(2); updateNextOppCards(3); toggleMnemonics(); nextHandDeal()");
  assert.strictEqual(pg.run('state.gameMode'), 2);
  assert.strictEqual(pg.run('state.nextOppCards'), 3);
  assert.strictEqual(pg.run('state.showMnemonics'), false);
  pg.run("addSeen('Q'); addSeen('Q'); addSeen('Q'); addSeen('Q'); addSeen('Q')");   // la 5.ª avisa, no rompe
  assert.strictEqual(pg.run("state.counts['Q'].seen"), 4);
  pg.run('clearMyHandOnly(); resetAll()');
  assert.strictEqual(Number(pg.el('totalUnseenEl').textContent), 40);
});

test('Sim40 (adaptador): 1 vs 1 completo desde la página de la calculadora', () => {
  const pg = loadPage(CALC_HTML);
  pg.fire('load');
  pg.run("Sim40.setMode('solo')");
  const v = pg.run('Sim40.start(7)');
  assert.strictEqual(v.ok, true);
  assert.strictEqual(pg.run('Sim40.getState().players.length'), 2, 'ya no existe YO vs 3 PC');
  assert.strictEqual(pg.el('simIntegrity').textContent, '40/40 OK');
  let moves = 0;
  for (let guard = 0; guard < 400; guard++) {
    pg.flush();
    const p = pg.run('Sim40.currentPlayer()');
    if (!p || pg.run("Sim40.getState().phase") === 'finished') break;
    assert.strictEqual(p.id, 'yo');
    const uid = pg.run("Sim40.getGame().legalUids('yo')[0]");
    assert.strictEqual(pg.run(`Sim40.playCard('${uid}')`), true);
    moves++;
  }
  assert.ok(moves > 5);
  assert.strictEqual(pg.run('Sim40.getState().phase'), 'finished');
  assert.ok(/Terminada/.test(pg.el('simStatus').textContent));
  assert.strictEqual(pg.run('Sim40.validate().ok'), true);
});

test('Sim40 (adaptador): 2 vs 2 con compañero humano, pantalla de relevo, undo y sincronía del contador', () => {
  const pg = loadPage(CALC_HTML);
  pg.fire('load');
  pg.run("Sim40.setMode('team')");
  pg.run('Sim40.start(21)');
  assert.strictEqual(pg.run('Sim40.getState().players.length'), 4);
  assert.strictEqual(pg.run("Sim40.getState().players.filter(p => p.human).length"), 2);
  assert.ok(/class="px-2 py-1/.test(pg.el('simHand').innerHTML), 'se muestran las cartas de YO');
  const first = pg.run("Sim40.getGame().legalUids('yo')[0]");
  assert.strictEqual(pg.run(`Sim40.playCard('${first}')`), true);
  pg.flush();                                   // juega rival1
  assert.strictEqual(pg.run('Sim40.currentPlayer().id'), 'compa');
  assert.ok(/Turno privado/.test(pg.el('simHand').innerHTML), 'pide relevo antes de la mano del compa');
  const compaCard = pg.run("Sim40.getGame().legalUids('compa')[0]");
  assert.strictEqual(pg.run(`Sim40.playCard('${compaCard}')`), false, 'antes de revelar la mano no se juega');
  assert.strictEqual(pg.run('Sim40.undo()'), true);
  assert.strictEqual(pg.run('Sim40.currentPlayer().id'), 'yo');
  assert.strictEqual(pg.run('Sim40.getState().table.length'), 0);
  assert.strictEqual(pg.run('Sim40.syncCounter()'), true);
  assert.strictEqual(pg.run('Object.values(state.counts).reduce((s, c) => s + c.inHand, 0)'), 5, 'solo mi mano de 5 cartas');
  assert.strictEqual(pg.run("Sim40.buildView('yo').hand.length"), 5);
  assert.strictEqual(pg.run('Sim40.detectCaptures("7", [{uid:"a",rank:"3"},{uid:"b",rank:"4"}]).length'), 1);
  pg.run('Sim40.togglePause()');
  assert.ok(/Pausada/.test(pg.el('simStatus').textContent));
  pg.run('Sim40.reset()');
  assert.strictEqual(pg.run('Sim40.getState()'), null);
});

test('Páginas: todos los ids que usa el código existen en el HTML', () => {
  const html = CALC_HTML;
  const ids = new Set((html.match(/\bid="([^"]+)"/g) || []).map(m => m.slice(4, -1)));
  const src = fs.readFileSync(path.join(ROOT, 'sim40-core.js'), 'utf8');
  const used = new Set();
  const re = /(?:getElementById|\bel)\(\s*['"]([A-Za-z0-9_]+)['"]\s*\)/g;
  let m;
  while ((m = re.exec(src))) used.add(m[1]);
  const missing = [...used].filter(i => !ids.has(i));
  assert.deepStrictEqual(missing, [], 'ids que faltan en la calculadora: ' + missing.join(', '));
});

test('Entrenador: los ids que usa entrenador.js existen en su HTML y los scripts cargan en orden', () => {
  const html = fs.readFileSync(path.join(ROOT, 'entrenador_40_ecuatoriano.html'), 'utf8');
  const ids = new Set((html.match(/\bid="([^"]+)"/g) || []).map(m => m.slice(4, -1)));
  const src = fs.readFileSync(path.join(ROOT, 'entrenador.js'), 'utf8');
  const used = new Set(['profileSeg', 'expSeg', 'modeSeg', 'partnerSeg', 'levelSeg', 'speedSeg', 'scoreA', 'scoreB']);   // ids armados dinámicamente
  const re = /\$\(\s*'([A-Za-z0-9_]+)'\s*\)/g;
  let m;
  while ((m = re.exec(src))) used.add(m[1]);
  const missing = [...used].filter(i => !ids.has(i));
  assert.deepStrictEqual(missing, [], 'ids que faltan: ' + missing.join(', '));
  const scripts = (html.match(/<script src="\.\/([^"]+)"><\/script>/g) || []).map(s => s.match(/src="\.\/([^"]+)"/)[1]);
  assert.deepStrictEqual(scripts, ['prob40.js', 'rules40.js', 'perros40.js', 'game40.js', 'ai40.js', 'coach40.js', 'flow40.js', 'tutorial40.js', 'entrenador.js']);
  scripts.forEach(f => assert.ok(fs.existsSync(path.join(ROOT, f)), f));
  assert.ok(!/YO vs 3 PC|3 PC/.test(html + src), 'ya no existe el modo YO vs 3 PC');
});

test('Entrenador: la interfaz no duplica reglas (no calcula puntos, capturas ni escaleras por su cuenta)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'entrenador.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/findCaptureOptions|ladderCandidates|addPoints|cartonPoints|planPlay/.test(src), 'entrenador.js llama a las reglas directamente');
  assert.ok(/game\.preview|game\.options|game\.play/.test(src));
});
