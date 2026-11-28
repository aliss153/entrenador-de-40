'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { test, assert } = require('./harness');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'entrenador_40_ecuatoriano.html'), 'utf8');

function makeClassList(initial) {
  const set = new Set((initial || '').split(/\s+/).filter(Boolean));
  return {
    add: (...cs) => cs.forEach(c => set.add(c)),
    remove: (...cs) => cs.forEach(c => set.delete(c)),
    toggle: (c, force) => {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      if (force) set.add(c); else set.delete(c);
      return !!force;
    },
    contains: c => set.has(c)
  };
}

function makeEl(id, tag, attrs, children) {
  const listeners = {};
  const attrMap = Object.assign({}, attrs || {});
  const el = {
    id: id || '',
    tagName: (tag || 'div').toUpperCase(),
    innerHTML: '',
    textContent: '',
    className: attrMap.class || '',
    hidden: !!attrMap.hidden,
    disabled: !!attrMap.disabled,
    checked: !!attrMap.checked,
    value: '',
    style: {},
    children: children || [],
    classList: makeClassList(attrMap.class || ''),
    getAttribute: k => (k in attrMap ? attrMap[k] : null),
    setAttribute: (k, v) => { attrMap[k] = String(v); },
    addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
    dispatch: (ev, evtObj) => (listeners[ev] || []).forEach(fn => fn(evtObj)),
    click: () => el.dispatch('click', { target: el }),
    focus: () => { el._focused = true; },
    querySelectorAll: sel => {
      if (sel === 'button') return el.children.filter(c => c.tagName === 'BUTTON');
      if (sel === 'li') return el.children.filter(c => c.tagName === 'LI');
      if (sel === '[data-welcome]') return el.children.filter(c => c.getAttribute('data-welcome') !== null);
      return [];
    },
    querySelector: () => null,
    closest: sel => {
      if (sel === 'button[data-profile]' && el.tagName === 'BUTTON' && el.getAttribute('data-profile') !== null) return el;
      if (sel === 'button[data-exp]' && el.tagName === 'BUTTON' && el.getAttribute('data-exp') !== null) return el;
      if (sel === 'button[data-mode]' && el.tagName === 'BUTTON' && el.getAttribute('data-mode') !== null) return el;
      if (sel === 'button[data-partner]' && el.tagName === 'BUTTON' && el.getAttribute('data-partner') !== null) return el;
      if (sel === 'button[data-level]' && el.tagName === 'BUTTON' && el.getAttribute('data-level') !== null) return el;
      if (sel === 'button[data-speed]' && el.tagName === 'BUTTON' && el.getAttribute('data-speed') !== null) return el;
      return null;
    }
  };
  return el;
}

function loadTrainer(opts) {
  opts = opts || {};
  const els = {};
  const tabs = [];
  const ids = {};
  (HTML.match(/\bid="([^"]+)"/g) || []).forEach(m => { ids[m.slice(4, -1)] = true; });
  Object.keys(ids).forEach(id => { els[id] = makeEl(id, 'div', { hidden: /\bid="${id}"[^>]*\bhidden\b/.test(HTML) }); });

  // Poblar hijos declarativos de controles segmentados / stepper / welcomeOverlay / tabs
  function addSegChildren(parentId, attrName, values) {
    values.forEach(v => els[parentId].children.push(makeEl('', 'button', { [attrName]: v })));
  }
  addSegChildren('profileSeg', 'data-profile', ['beginner', 'intermediate', 'advanced']);
  addSegChildren('expSeg', 'data-exp', ['learn', 'practice', 'real']);
  addSegChildren('modeSeg', 'data-mode', ['1v1', '2v2']);
  addSegChildren('partnerSeg', 'data-partner', ['ai', 'human']);
  addSegChildren('levelSeg', 'data-level', ['basic', 'medium', 'strong']);
  addSegChildren('speedSeg', 'data-speed', ['paused', 'slow', 'normal', 'fast']);
  ['1', '2', '3', '4', '5'].forEach(n => els.stepper.children.push(makeEl('', 'li', { 'data-step': n })));
  ['beginner', 'intermediate', 'advanced'].forEach(w => els.welcomeOverlay.children.push(makeEl('', 'button', { 'data-welcome': w })));
  ['memory', 'history'].forEach(t => tabs.push(makeEl('', 'button', { class: 'tab', 'data-tab': t })));

  const docListeners = {};
  const timers = [];
  const store = Object.assign({}, opts.storage || {});
  const sandbox = {
    console, Math, JSON, Date, Set, Object, Array, Number, String, Promise, parseInt,
    innerWidth: opts.innerWidth || 1280,
    confirm: () => true,
    localStorage: {
      getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    setTimeout: (fn, ms) => { const h = timers.length + 1; timers.push({ id: h, fn, ms: ms || 0, alive: true }); return h; },
    clearTimeout: h => { const t = timers.find(x => x.id === h); if (t) t.alive = false; },
    document: {
      body: makeEl('body', 'body'),
      activeElement: null,
      getElementById: id => els[id] || null,
      querySelectorAll: sel => (sel === '.tab' ? tabs : []),
      addEventListener: (ev, fn) => { (docListeners[ev] = docListeners[ev] || []).push(fn); }
    }
  };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  const scripts = (HTML.match(/<script src="\.\/([^"]+)"><\/script>/g) || []).map(s => s.match(/src="\.\/([^"]+)"/)[1]);
  scripts.forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
  return {
    ctx, els, tabs, docListeners, timers,
    T40: ctx.Trainer40,
    clickChild: (parentId, attrObj) => {
      const child = makeEl('', 'button', attrObj);
      child.closest = sel => (sel && Object.keys(attrObj).some(k => sel.indexOf(k) >= 0)) ? child : null;
      els[parentId].dispatch('click', { target: child });
    }
  };
}

test('UI: cuando la IA comienza en ritmo pausado muestra explicación contextual y botones directos', () => {
  const app = loadTrainer({ storage: { entrenador40_prefs: JSON.stringify({ welcomed: true, profile: 'intermediate' }) } });
  // Forzar una partida donde reparte YO (0) y empieza RIVAL en ritmo pausado.
  app.T40.newGame(1, { dealer: 0 });
  const st = app.T40.getFlow().status();
  assert.strictEqual(st.aiTurn, true);
  assert.strictEqual(st.waiting, 'click');
  assert.ok(/Turno de RIVAL/.test(app.els.actionPanel.innerHTML), app.els.actionPanel.innerHTML);
  assert.ok(/Ver jugada de RIVAL/.test(app.els.actionPanel.innerHTML));
  assert.ok(/Tus cartas se activarán/.test(app.els.handStatus.textContent));

  // Al pulsar el botón contextual de avanzar en actionPanel, la IA juega y se habilita el turno humano.
  app.clickChild('actionPanel', { 'data-act': 'advance' });
  assert.strictEqual(app.T40.getFlow().status().humanTurn, true);
});

test('UI regresión: evalCache se limpia al Deshacer y no repite evaluación de jugada anulada', () => {
  const app = loadTrainer({ storage: { entrenador40_prefs: JSON.stringify({ welcomed: true, profile: 'beginner' }) } });
  const g = app.T40.getGame();
  const flow = app.T40.getFlow();
  g.setup({
    hands: { yo: ['5', 'A', 'K'], rival: ['2', '3'] },
    table: ['5', 'Q'],
    lastThrown: { tableIndex: 0, playerId: 'rival' },
    turn: 'yo'
  });
  app.T40.render();

  // 1) Jugada mejorable: botar As teniendo caída con 5
  flow.select(g.uidInHand('yo', 'A'));
  flow.choose(null);
  flow.confirm();
  assert.ok(/v-mejorable/.test(app.els.inlineFeedback.innerHTML), app.els.inlineFeedback.innerHTML);

  // 2) Deshacer con el botón UI
  app.els.undoBtn.click();
  assert.strictEqual(app.els.inlineFeedback.hidden, true);

  // 3) Jugar ahora la caída (5 sobre 5) en el mismo índice de jugada
  const opts = g.options(g.uidInHand('yo', '5'));
  flow.select(g.uidInHand('yo', '5'));
  flow.choose(opts.find(o => o.fall).id);
  flow.confirm();
  assert.ok(/v-buena/.test(app.els.inlineFeedback.innerHTML), 'no debe reutilizar evalCache viejo: ' + app.els.inlineFeedback.innerHTML);
});

test('UI: cambio en caliente de los 3 perfiles y las 3 modalidades sin reiniciar partida', () => {
  const app = loadTrainer({ storage: { entrenador40_prefs: JSON.stringify({ welcomed: true, profile: 'beginner' }) } });
  const g = app.T40.getGame();
  const snapBefore = g.snapshot();

  // Cambiar a Intermedio y Practicar en caliente
  app.clickChild('profileSeg', { 'data-profile': 'intermediate' });
  app.clickChild('expSeg', { 'data-exp': 'practice' });
  assert.strictEqual(app.T40.cfg.profile, 'intermediate');
  assert.strictEqual(app.T40.cfg.exp, 'practice');
  assert.strictEqual(app.T40.getGame(), g, 'no reinicia la instancia de partida');
  assert.strictEqual(g.snapshot(), snapBefore, 'no altera cartas ni puntajes');

  // Verificar leyenda de Memoria visible en Aprender y Practicar
  assert.ok(/En tu mano/.test(app.els.memoryLegend.innerHTML), app.els.memoryLegend.innerHTML);

  // Cambiar a Avanzado y Partida real
  app.clickChild('profileSeg', { 'data-profile': 'advanced' });
  app.clickChild('expSeg', { 'data-exp': 'real' });
  assert.strictEqual(app.T40.cfg.profile, 'advanced');
  assert.strictEqual(app.T40.cfg.exp, 'real');
  assert.strictEqual(g.snapshot(), snapBefore);

  // Volver a Principiante + Aprender
  app.clickChild('profileSeg', { 'data-profile': 'beginner' });
  app.clickChild('expSeg', { 'data-exp': 'learn' });
  assert.ok(/En tu mano/.test(app.els.memoryLegend.innerHTML));
});

test('UI regresión: skipAnim conserva avisos de eventos y Fin de Mano muestra tarjeta y continúa', () => {
  const app = loadTrainer({ storage: { entrenador40_prefs: JSON.stringify({ welcomed: true, profile: 'intermediate' }) } });
  app.els.skipAnim.checked = true;
  app.els.skipAnim.dispatch('change', { target: app.els.skipAnim });
  assert.strictEqual(app.T40.cfg.skip, true);

  const g = app.T40.getGame();
  const flow = app.T40.getFlow();
  g.setup({
    hands: { yo: ['5'] }, table: ['5'], turn: 'yo', deal: 4, dealer: 1,
    lastThrown: { tableIndex: 0, playerId: 'rival' },
    captured: { yo: 20, rival: 4 }, scores: { A: 2, B: 0 }
  });
  flow.select(g.uidInHand('yo', '5'));
  flow.choose(g.options(g.uidInHand('yo', '5'))[0].id);
  flow.confirm();

  assert.ok(/¡CAÍDA!/.test(app.els.banner.innerHTML), 'el banner de caída debe mostrarse aunque skipAnim esté activo');
  assert.strictEqual(app.els.handEndCard.hidden, false, 'muestra tarjeta de Fin de Mano');
  assert.ok(/Cartón: \+8/.test(app.els.handEndCard.innerHTML), app.els.handEndCard.innerHTML);

  app.clickChild('handEndCard', { 'data-hand-act': 'next' });
  assert.strictEqual(app.els.handEndCard.hidden, true);
  assert.strictEqual(g.getState().hand, 2);
});

test('UI móvil y tutorial: feedback visible fuera del cajón móvil y tutorial recorre paso a paso', () => {
  // Verificar ubicación estructural en HTML: inlineFeedback y handEndCard fuera de <aside id="coach">
  const coachStart = HTML.indexOf('<aside class="coach" id="coach">');
  assert.ok(HTML.indexOf('id="inlineFeedback"') < coachStart, 'inlineFeedback debe estar en .table-col fuera del drawer móvil');
  assert.ok(HTML.indexOf('id="handEndCard"') < coachStart, 'handEndCard debe estar fuera del drawer móvil');

  const app = loadTrainer({ innerWidth: 390, storage: { entrenador40_prefs: JSON.stringify({ welcomed: true, profile: 'beginner' }) } });
  app.els.coachBtn.click();
  assert.strictEqual(app.els.coach.classList.contains('open'), true, 'en móvil coachBtn abre el drawer');

  app.els.tutorialBtn.click();
  assert.strictEqual(app.els.tutorialBar.hidden, false);
  assert.ok(/Módulo 1 de 7/.test(app.els.tutStepLabel.textContent));

  const flow = app.T40.getFlow();
  const uid1 = app.T40.getGame().legalUids('yo')[0];
  flow.select(uid1);
  flow.confirm();
  assert.strictEqual(app.els.tutNextBtn.hidden, false);
  app.els.tutNextBtn.click();
  assert.ok(/Módulo 2 de 7/.test(app.els.tutStepLabel.textContent));
});
