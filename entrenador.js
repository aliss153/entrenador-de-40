/**
 * entrenador.js — interfaz del entrenador de 40 ecuatoriano.
 *
 * Solo dibuja y reenvía acciones. Los turnos los gobierna Flow40: el turno
 * humano NO tiene temporizadores ni autojugadas; la IA espera tu clic en
 * «Avanzar» (ritmo pausado, por defecto) o avanza al ritmo elegido, pero nunca
 * mientras decides. Las reglas viven en rules40.js / game40.js.
 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var R = window.Rules40, G = window.Game40, C = window.Coach40, P = window.Perros40, F = window.Flow40, T = window.Tutorial40;

  var SUITS = ['oros', 'copas', 'espadas', 'bastos'];
  var GLYPH = { oros: '◉', copas: '♥', espadas: '♠', bastos: '♣' };
  var BANNER_KINDS = { ronda: 1, caida: 1, limpia: 1, castigo: 1, carton: 1, victoria: 1 };
  var FLY = { bottom: ['0px', '110px'], top: ['0px', '-110px'], left: ['-150px', '0px'], right: ['150px', '0px'] };
  var KIND_LABEL = { dato: 'Conocido', infer: 'Inferencia', prob: 'Probabilidad', supuesto: 'Suposición', consejo: 'Idea', aviso: 'Ojo' };
  var LEVEL_NAME = { basic: 'básica', medium: 'media', strong: 'fuerte' };
  var SPEED_NAME = { paused: 'pausado', slow: 'lento', normal: 'normal', fast: 'rápido' };

  /* Eje 1: Perfil de experiencia (controla densidad, lenguaje, herramientas y referencia). */
  var PROFILES = {
    beginner: {
      label: 'Principiante',
      showCardTags: true,
      showHandSummary: true,
      showJustInTime: true,
      showPerrosDefault: false,
      showMemoryPanel: false,
      showProbs: false,
      showBreakdown: false,
      defaultExp: 'learn',
      defaultLevel: 'basic'
    },
    intermediate: {
      label: 'Intermedio',
      showCardTags: false,
      showHandSummary: true,
      showJustInTime: false,
      showPerrosDefault: true,
      showMemoryPanel: true,
      showProbs: true,
      showBreakdown: false,
      defaultExp: 'practice',
      defaultLevel: 'medium'
    },
    advanced: {
      label: 'Avanzado',
      showCardTags: false,
      showHandSummary: false,
      showJustInTime: false,
      showPerrosDefault: true,
      showMemoryPanel: true,
      showProbs: true,
      showBreakdown: true,
      defaultExp: 'real',
      defaultLevel: 'strong'
    }
  };

  /* Eje 2: Modalidad de entrenamiento (controla cuándo interviene el entrenador). */
  var MODES = {
    learn: {
      label: 'Aprender', speed: 'paused', hold: true,
      steps: true, markers: true, reflect: 'visible', feedback: 'full', hints: true, lessons: true, insights: true,
      desc: 'Cinco pasos guiados, explicaciones antes y después, ayudas opcionales y sin prisa. La IA espera tras tu jugada.'
    },
    practice: {
      label: 'Practicar', speed: 'paused', hold: false,
      steps: false, markers: false, reflect: 'collapsed', feedback: 'brief', hints: true, lessons: false, insights: true,
      desc: 'Juegas libre. El coach solo responde si se lo pides (pistas, reflexión, análisis).'
    },
    real: {
      label: 'Partida real', speed: 'normal', hold: false,
      steps: false, markers: false, reflect: 'hidden', feedback: 'none', hints: false, lessons: false, insights: false,
      desc: 'Sin explicaciones constantes. Puedes consultar historial y memoria según tu perfil. Tus turnos siguen siendo manuales.'
    }
  };

  function loadPrefs() {
    try {
      var raw = window.localStorage && window.localStorage.getItem('entrenador40_prefs');
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }
  function savePrefs(patch) {
    try {
      if (!window.localStorage) return;
      var cur = loadPrefs();
      Object.keys(patch).forEach(function (k) { cur[k] = patch[k]; });
      window.localStorage.setItem('entrenador40_prefs', JSON.stringify(cur));
    } catch (e) {}
  }

  var savedPrefs = loadPrefs();
  var initProfile = PROFILES[savedPrefs.profile] ? savedPrefs.profile : 'beginner';
  var cfg = {
    profile: initProfile,
    exp: 'learn', mode: '1v1', partner: 'ai', level: 'basic',
    speed: 'paused', skip: false, memoryHidden: false,
    showPerros: PROFILES[initProfile].showPerrosDefault, handPause: true
  };
  var game = null, flow = null, tut = null;
  var ui = {
    lastLen: -1, draftKey: '', reflectTopic: null, thinkOpen: false, hint: null, hintLevel: 0, moreEval: false,
    tab: PROFILES[initProfile].showMemoryPanel ? 'memory' : 'history', seenLog: 0, bannerQueue: [], bannerBusy: false, prevScores: { A: 0, B: 0 },
    animatedEntry: 0, evalCache: {}, seenRules: savedPrefs.seenRules || {}, dismissedTipId: null,
    lastTutN: -1
  };

  /* ------------------------------ utilidades ------------------------------ */
  function PR() { return PROFILES[cfg.profile] || PROFILES.beginner; }
  function M() { return MODES[cfg.exp] || MODES.learn; }
  function S() { return game.getState(); }
  function twoHumans() { return !tut && cfg.mode === '2v2' && cfg.partner === 'human'; }
  function lab(r) { return R.label(r); }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function capturedBy(pid) { return S().cards.filter(function (c) { return c.location === 'CAPTURED' && c.owner === pid; }).length; }
  function capturedByTeam(team) {
    var teamIds = {};
    S().players.forEach(function (p) { if (p.team === team) teamIds[p.id] = true; });
    return S().cards.filter(function (c) { return c.location === 'CAPTURED' && teamIds[c.owner]; }).length;
  }
  function seatOf(pid) { var seat = 'bottom'; S().players.forEach(function (p) { if (p.id === pid) seat = p.seat; }); return seat; }
  function playerName(pid) { var n = pid; S().players.forEach(function (p) { if (p.id === pid) n = p.name; }); return n; }
  function narrow() { return window.innerWidth <= 1050; }
  function focusKey() {
    var a = document.activeElement;
    if (!a || !a.getAttribute) return null;
    if (a.getAttribute('data-uid')) return { kind: 'uid', val: a.getAttribute('data-uid') };
    if (a.getAttribute('data-act')) return { kind: 'act', val: a.getAttribute('data-act'), key: a.getAttribute('data-key') || '', i: a.getAttribute('data-i') || '' };
    return null;
  }
  function restoreFocus(fk) {
    if (!fk) return;
    var el = null;
    if (fk.kind === 'uid') el = $('handCards').querySelector('[data-uid="' + fk.val + '"]');
    else if (fk.kind === 'act') {
      var sel = '[data-act="' + fk.val + '"]';
      if (fk.key) sel += '[data-key="' + fk.key + '"]';
      if (fk.i) sel += '[data-i="' + fk.i + '"]';
      el = $('actionPanel').querySelector(sel);
    }
    if (el && !el.disabled && typeof el.focus === 'function') el.focus();
  }

  /** Quién ve la mano ahora: siempre «yo», salvo dos personas en el mismo dispositivo. */
  function handOwner(st) {
    if (!twoHumans()) return 'yo';
    return st.humanTurn ? st.actorId : null;
  }
  function canAct(st) { return !!(st.humanTurn && !st.needsReveal); }
  function viewFor(st) {
    var owner = handOwner(st);
    if (owner && (!twoHumans() || canAct(st))) return game.buildView(owner);
    var v = game.buildView('yo'); v.hand = []; v.legalUids = [];
    return v;
  }

  function cardHtml(c, cls, tag, attrs, extraTagHtml) {
    var n = parseInt(String(c.uid).split('-')[1], 10) || 1;
    var suit = SUITS[(n - 1) % 4];
    var face = R.isFace(c.rank);
    var corner = '<span class="corner"><span>' + c.rank + '</span><i>' + GLYPH[suit] + '</i></span>';
    return '<' + tag + ' class="card s-' + suit + (face ? ' face' : '') + (cls ? ' ' + cls : '') + '" ' + (attrs || '') + '>' +
      (extraTagHtml || '') +
      corner +
      '<span class="center">' + c.rank + (c.rank === 'A' ? '<small>As=1</small>' : '') + '</span>' +
      corner.replace('class="corner"', 'class="corner br"') +
      '</' + tag + '>';
  }

  function linesHtml(lines) {
    return lines.map(function (l) {
      return '<div class="cl ' + l.kind + '"><small>' + (KIND_LABEL[l.kind] || '') + '</small>' + esc(l.text) + '</div>';
    }).join('');
  }

  /* --------------------------------- marcador --------------------------------- */
  function dogsHtml(team) {
    var showInTut = tut && tut.current().step.id === 'm6a-carton';
    if (!cfg.showPerros && !showInTut) return '';
    var rep = P.represent(S().scores[team]);
    var d = P.diff(ui.prevScores[team], S().scores[team]);
    var flipped = '', visible = '';
    var fi = rep.cards.filter(function (c) { return c.kind === 'flipped'; });
    var vi = rep.cards.filter(function (c) { return c.kind === 'visible'; });
    fi.forEach(function (c, i) {
      flipped += '<div class="dog flipped' + (d.flips > 0 && i === fi.length - 1 ? ' flip-in' : '') + '" title="Perro volteado: 10 puntos"></div>';
    });
    vi.forEach(function (c, i) {
      var isNew = d.added > 0 && i >= vi.length - d.added && S().scores[team] > ui.prevScores[team];
      var joker = c.label === 'JOKER';
      visible += '<div class="dog' + (joker ? ' joker' : '') + (isNew ? ' pop-in' : '') + '" title="Perro visible: 2 puntos">' +
        (joker ? '★' : c.label) + '<small>2</small></div>';
    });
    if (!flipped && !visible) return '<div class="dogs"><span class="dogs-empty">Perros: sin puntos aún (visible=2, volteado=10)</span></div>';
    return '<div class="dogs">' +
      (flipped ? '<div class="dogs-group" title="Volteados">' + flipped + '</div>' : '') +
      (visible ? '<div class="dogs-group" title="Visibles">' + visible + '</div>' : '') +
      '<span class="dogs-caption">Perros: visible=2 pts · volteado=10 pts</span></div>';
  }

  function renderScore() {
    var s = S();
    ['A', 'B'].forEach(function (t) {
      var sc = s.scores[t];
      var pct = Math.min(100, sc / 40 * 100);
      var pills = '';
      if (sc >= 30) pills += '<span class="pill" title="Desde 30 puntos ya no se genera cartón al fin de mano">Sin cartón</span>';
      if (sc >= 38 && sc < 40) pills += '<span class="pill warn" title="En 38 solo caída, castigo o 4 iguales ganan">38: solo caída gana</span>';
      if (s.winner && s.winner.team === t) pills += '<span class="pill win">¡Victoria!</span>';
      var bump = sc > ui.prevScores[t];
      var cartonHtml = '';
      if (sc < R.CARTON_CUTOFF) {
        var cap = capturedByTeam(t);
        var cmPct = Math.min(100, Math.round(cap / 20 * 100));
        cartonHtml = '<div class="carton-meter' + (cap >= 20 ? ' ready' : '') + '" title="Con 20 o más cartas al fin de mano sumas puntos extra de cartón">' +
          '<span>Cartón mano: <b>' + cap + '/20</b>' + (cap >= 20 ? ' ✓' : '') + '</span>' +
          '<div class="cm-bar"><div class="cm-fill" style="width:' + cmPct + '%"></div></div></div>';
      }
      $('score' + t).className = 'team-score' + (t === 'A' ? ' is-me' : '');
      $('score' + t).innerHTML =
        '<div class="ts-head"><span class="ts-name">' + esc(game.teamName(t)) + '</span>' + pills +
        '<span class="ts-num' + (bump ? ' bump' : '') + '">' + sc + '<small>/40</small></span></div>' +
        '<div class="progress"><div class="fill" style="width:' + pct + '%"></div>' +
        '<div class="tick" style="left:75%" title="30 pts: fin del cartón"><span>30</span></div>' +
        '<div class="tick t38" style="left:95%" title="38 pts: solo caída o castigo ganan"><span>38</span></div>' +
        '<div class="tick t40" style="left:calc(100% - 2px)" title="40 pts: victoria"><span>40</span></div></div>' +
        cartonHtml + dogsHtml(t);
    });
    ui.prevScores = { A: s.scores.A, B: s.scores.B };
    var dealer = s.dealer >= 0 ? s.players[s.dealer].name : '—';
    $('matchInfo').innerHTML = '<b>Mano ' + s.hand + '</b><span>Reparto ' + s.deal + '/' + s.dealsPerHand + '</span><span>Reparte ' + esc(dealer) + '</span>';
  }

  /* ------------------------------- asientos y mesa ------------------------------- */
  function renderSeats(st) {
    var s = S();
    var hosts = { top: $('seatTop'), left: $('seatLeft'), right: $('seatRight'), bottom: $('seatBottom') };
    Object.keys(hosts).forEach(function (k) { hosts[k].innerHTML = ''; hosts[k].className = 'seat seat-' + k; });
    $('board').className = 'board ' + (s.mode === '2v2' ? 'm2' : 'm1');
    var last = s.timeline[s.timeline.length - 1];
    s.players.forEach(function (p) {
      var host = hosts[p.seat];
      if (!host || p.seat === 'bottom') return;
      var n = game.hand(p.id).length;
      var rel = p.team === 'A' ? 'Compañero' : 'Rival';
      var ronda = s.rondas.filter(function (r) { return r.hand === s.hand && r.deal === s.deal && r.playerId === p.id && r.holdsRemaining > 0; })[0];
      var dealer = s.dealer >= 0 && s.players[s.dealer].id === p.id;
      var backs = '';
      for (var i = 0; i < Math.min(5, n); i++) backs += '<div class="card-back"></div>';
      var flash = last && last.actorId === p.id && last.n !== ui.animatedEntry && last.type !== 'bota';
      host.className += (st.actorId === p.id ? ' active' : '') + (flash ? ' flash' : '');
      host.innerHTML =
        '<div class="s-name">' + esc(p.name) + (dealer ? ' <span class="badge" title="Reparte esta mano">Reparte</span>' : '') + '</div>' +
        '<div class="s-tag">' + rel + (p.human ? '' : ' · IA ' + esc(LEVEL_NAME[p.ai] || p.ai)) + '</div>' +
        '<div class="backs">' + backs + '</div>' +
        '<div class="s-meta"><span>mano <b>' + n + '</b></span><span>capturas <b>' + capturedBy(p.id) + '</b></span></div>' +
        (ronda ? '<span class="badge ronda">Ronda de ' + lab(ronda.rank) + '</span>' : '');
    });
  }

  function renderTable(st) {
    var s = S();
    var entries = game.tableEntries();
    var last = s.timeline[s.timeline.length - 1];
    var prev = flow.preview();
    var act = canAct(st);
    var view = act ? viewFor(st) : null;
    var fallUid = (view && (M().markers || PR().showCardTags)) ? view.fallUid : null;
    var recTargets = (ui.hint && ui.hint.level >= 2 && ui.hint.targetUids) ? ui.hint.targetUids : [];
    $('tableCards').innerHTML = entries.map(function (e) {
      var cls = '', attrs = '';
      if (prev && prev.tableTaken.indexOf(e.uid) >= 0) cls += ' will-take';
      else if (recTargets.indexOf(e.uid) >= 0) cls += ' rec-target';
      if (fallUid && e.uid === fallUid) cls += ' fall-card';
      if (last && last.n !== ui.animatedEntry && last.type === 'bota' && last.uid === e.uid && !cfg.skip) {
        var f = FLY[seatOf(last.actorId)] || FLY.bottom;
        cls += ' enter';
        attrs = 'style="--fx:' + f[0] + ';--fy:' + f[1] + '" ';
      }
      return cardHtml(e, cls, 'div', attrs + 'data-uid="' + e.uid + '"');
    }).join('') || '<div class="table-empty">Mesa vacía</div>';
    $('tableCount').textContent = entries.length;
    $('phaseLabel').textContent = 'Mano ' + s.hand + ' · reparto ' + s.deal + '/' + s.dealsPerHand;
    $('deckLabel').textContent = 'Mazo ' + s.deck.length;
    $('turnLabel').textContent = st.phase === 'finished' ? 'Partida terminada'
      : (st.handEnd ? 'Fin de la mano ' + s.hand + ' · revisa tu cartón'
        : (st.humanTurn ? (st.actorId === 'yo' ? 'Te toca jugar' : 'Turno de ' + st.actorName) : 'Turno de ' + st.actorName));
  }

  /* ------------------------------ barra de flujo / ritmo ------------------------------ */
  function renderFlowBar(st) {
    var m = M(), text;
    if (st.phase === 'finished') text = 'Partida terminada.';
    else if (st.handEnd) text = 'Mano ' + S().hand + ' terminada: revisa el resumen y pulsa Continuar.';
    else if (st.humanTurn && st.needsReveal) text = 'Turno de ' + st.actorName + ': confirma el relevo.';
    else if (st.humanTurn) text = m.steps || cfg.exp === 'practice' ? 'Tu turno · sin límite de tiempo: piensa con calma.' : 'Tu turno.';
    else if (st.held) text = 'Revisa el resultado de tu jugada. Cuando quieras, continúa: juega ' + st.actorName + '.';
    else if (st.waiting === 'click') text = 'Turno de ' + st.actorName + '. La IA espera tu clic en «Avanzar».';
    else text = 'Juega ' + st.actorName + ' en un momento (puedes avanzar ya).';
    $('flowText').textContent = text;
    var last = S().timeline[S().timeline.length - 1];
    var lp = '';
    if (last) {
      if (m.insights && PR().showProbs && !last.human) {
        var rp = C.readPlay(last, game.buildView('yo'));
        lp = '<b>' + esc(last.actor) + ':</b> ' + esc(rp.lines.map(function (l) { return l.text; }).join(' '));
      } else lp = esc(last.text || '');
    }
    $('lastPlay').innerHTML = lp ? '<span class="lp-label">Última jugada</span> ' + lp : '';
    $('advanceBtn').disabled = !st.canAdvance;
    $('advanceBtn').textContent = st.held ? 'Continuar ▸' : 'Avanzar ▸';
    $('undoBtn').disabled = !game.canUndo();
    Array.prototype.forEach.call($('speedSeg').querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-speed') === flow.getSpeed());
    });
    $('flowBar').className = 'flowbar' + (st.humanTurn ? ' mine' : '');
  }

  /* --------------------------------- mano y acciones --------------------------------- */
  function renderStepper(st) {
    var show = M().steps && st.phase === 'playing';
    $('stepper').hidden = !show;
    if (!show) return;
    var d = flow.getDraft();
    var active = [];
    if (!canAct(st)) active = hasFeedbackEntry() ? [5] : [1];
    else if (!d) active = [1];
    else if (d.captureId === undefined) active = [2];
    else active = [3, 4];
    Array.prototype.forEach.call($('stepper').querySelectorAll('li'), function (li) {
      li.classList.toggle('on', active.indexOf(parseInt(li.getAttribute('data-step'), 10)) >= 0);
    });
  }

  function renderHand(st) {
    var s = S();
    var host = $('handCards');
    var owner = handOwner(st);
    var title = 'Mi mano';
    if (twoHumans() && owner) title = 'Mano de ' + playerName(owner);
    var me = S().players.filter(function (p) { return p.id === (owner || 'yo'); })[0];
    var dealerMark = s.dealer >= 0 && s.players[s.dealer].id === me.id ? ' <span class="badge" title="Reparte esta mano">Reparte</span>' : '';
    $('handTitle').innerHTML = esc(title) + dealerMark + ' <small>' + esc(game.teamName(me.team)) + ' · capturas ' + capturedBy(me.id) + '</small>';
    if (st.phase === 'finished' || st.handEnd) {
      host.innerHTML = '';
      $('handStatus').textContent = st.handEnd ? 'Mano cerrada.' : '';
      return;
    }
    if (twoHumans() && !canAct(st)) {
      host.innerHTML = '<span class="hint">Mano oculta hasta que la persona en turno confirme.</span>';
      $('handStatus').textContent = 'Turno de ' + st.actorName;
      return;
    }
    var mine = game.hand(owner || 'yo');
    var act = canAct(st);
    var legal = act ? game.legalUids(owner) : [];
    var d = flow.getDraft();
    var view = act ? game.buildView(owner) : null;
    var summary = (act && view) ? C.summarizeHand(view, cfg.profile) : null;
    var recUid = (ui.hint && ui.hint.level >= 2 && ui.hint.cardUid) ? ui.hint.cardUid : null;
    host.innerHTML = mine.map(function (c) {
      var cls = '';
      if (d && d.uid === c.uid) cls += ' selected';
      if (recUid && recUid === c.uid) cls += ' rec-card';
      var canCap = act && legal.indexOf(c.uid) >= 0 && (game.options(c.uid) || []).length > 0;
      if (canCap && (M().markers || PR().showCardTags)) cls += ' capturable';
      if (view && view.forcedRank === c.rank) cls += ' ronda-mark';
      var tagHtml = '';
      if (act && PR().showCardTags && summary) {
        if (view && view.forcedRank === c.rank) tagHtml = '<span class="card-tag ronda">Ronda</span>';
        else if (summary.highlights.fallUids.indexOf(c.uid) >= 0) tagHtml = '<span class="card-tag fall">Caída +2</span>';
        else if (canCap) tagHtml = '<span class="card-tag">Captura</span>';
      }
      var dis = (!act || legal.indexOf(c.uid) < 0) ? ' disabled' : '';
      return cardHtml(c, cls, 'button', 'data-uid="' + c.uid + '" type="button" aria-label="Carta ' + lab(c.rank) + '"' + dis, tagHtml);
    }).join('') || '<span class="hint">Sin cartas.</span>';
    var msg;
    if (act) msg = view.forcedRank ? 'Ronda anunciada: primero debes jugar un ' + lab(view.forcedRank) + '.' : 'Elige una carta: nada se juega hasta que confirmes.';
    else msg = 'Tus cartas se activarán al terminar el turno de ' + st.actorName + '.';
    $('handStatus').textContent = msg;
  }

  function turnsUntilHuman() {
    var players = S().players, idx = S().turn, n = players.length;
    for (var k = 1; k <= n; k++) {
      if (players[(idx + k) % n].human) return k;
    }
    return 1;
  }

  function renderActions(st) {
    var host = $('actionPanel');
    if (tut) {
      var curTut = tut.current();
      if (curTut.status === 'passed' || curTut.status === 'done') {
        host.innerHTML = '<div class="ai-wait-card"><b>¡Paso completado!</b><p>' + esc(curTut.feedback) + '</p>' +
          '<div class="ai-wait-actions"><button class="btn primary" data-act="tut-next">' +
          (curTut.isLast ? 'Ir a mi primera partida ▸' : 'Siguiente paso ▸') + '</button></div></div>';
        return;
      }
      if (curTut.status === 'wrong') {
        host.innerHTML = '<div class="ai-wait-card"><b>Inténtalo de nuevo</b><p>' + esc(curTut.feedback) + '</p>' +
          '<div class="ai-wait-actions"><button class="btn primary" data-act="tut-retry">↺ Reintentar este paso</button></div></div>';
        return;
      }
    }
    if (st.phase === 'finished' || st.handEnd) { host.innerHTML = ''; return; }
    var m = M(), pr = PR();
    if (!canAct(st)) {
      if (twoHumans() && st.humanTurn) { host.innerHTML = ''; return; }
      var waitTitle, waitBody, btns = '';
      if (st.held) {
        waitTitle = 'Tu jugada terminó · toca continuar';
        waitBody = 'Revisa arriba la explicación de tu jugada. Cuando estés listo, avanza para que juegue ' + esc(st.actorName) + '.';
        btns = '<button class="btn primary" data-act="advance">Continuar (juega ' + esc(st.actorName) + ') ▸</button>';
        if (game.canUndo()) btns += '<button class="btn small ghost" data-act="undo">↶ Probar otra jugada</button>';
      } else if (st.waiting === 'click') {
        var left = turnsUntilHuman();
        waitTitle = 'Turno de ' + esc(st.actorName) + ' (ritmo pausado)';
        waitBody = (S().timeline.length === 0
          ? 'En este reparto empieza ' + esc(st.actorName) + ' (a la derecha de quien repartió). '
          : 'Falta(n) ' + left + ' jugada(s) para que vuelvan a activarse tus cartas. ') +
          'El ritmo está en Pausado para que observes cada movimiento sin prisa.';
        btns = '<button class="btn primary" data-act="advance">Ver jugada de ' + esc(st.actorName) + ' ▸</button>' +
          '<button class="btn small ghost" data-act="speed-normal">Activar ritmo normal</button>';
      } else {
        waitTitle = 'Turno de ' + esc(st.actorName) + '…';
        waitBody = 'La IA está por jugar según el ritmo elegido. Tus cartas se activarán al llegar tu turno.';
        btns = '<button class="btn small" data-act="advance">Avanzar ya ▸</button>';
      }
      host.innerHTML = '<div class="ai-wait-card"><b>' + waitTitle + '</b><p>' + waitBody + '</p><div class="ai-wait-actions">' + btns + '</div></div>';
      return;
    }

    var view = game.buildView(handOwner(st));
    var d = flow.getDraft();
    var html = '';

    if (!d) {
      if (pr.showHandSummary && cfg.exp !== 'real') {
        var sum = C.summarizeHand(view, cfg.profile);
        html += '<div class="hand-summary"><div class="hs-head">¿Qué puedo jugar? · ' + esc(sum.headline) + '</div>' +
          '<div class="coach-lines">' + linesHtml(sum.lines) + '</div></div>';
      } else {
        html += '<div class="act-row"><span class="hand-status">Elige una carta de tu mano para ver sus opciones.</span></div>';
      }
    } else {
      var opts = C.describeOptions(view, d.uid);
      var chosen = d.captureId !== undefined;
      var onlyBota = opts.length === 1;
      html += '<div class="act-row"><span class="act-title">' + (m.steps ? 'Paso 2 · Posibilidades' : 'Posibilidades') + '</span></div>';
      if (onlyBota) html += '<div class="hand-status">Con esta carta no hay capturas posibles: solo puedes botarla.</div>';
      html += '<div class="poss-list">' + opts.map(function (o) {
        var on = chosen && d.captureId === o.captureId;
        return '<button class="poss' + (on ? ' on' : '') + '" data-act="choose" data-key="' + (o.captureId === null ? '' : esc(o.captureId)) + '">' +
          '<span class="poss-title">' + esc(o.label) + o.tags.map(function (t) { return ' <span class="tag">' + esc(t) + '</span>'; }).join('') + '</span>' +
          '<span class="poss-sub">' + esc(o.summary) + '</span></button>';
      }).join('') + '</div>';

      var cur = null;
      opts.forEach(function (o) { if (chosen && d.captureId === o.captureId) cur = o; });
      if (cur && cur.ladder.length) {
        html += '<div class="act-row"><span class="act-title">Escalera</span>' +
          cur.ladder.map(function (r, i) {
            return '<button class="step' + (i < d.ladder ? ' on' : '') + '" data-act="step" data-i="' + i + '" title="Seguir hasta el ' + lab(r) + '">' + r + '</button>';
          }).join('') +
          '<span class="hand-status">opcional · toca hasta dónde seguir; ' + (d.ladder ? 'toca de nuevo para detenerte antes' : 'sin tocar, te detienes aquí') + '</span></div>';
      }

      if (chosen) {
        var dec = C.previewDecision(view, d.uid, { captureId: d.captureId, ladder: d.ladder }, cfg.profile);
        if (dec && dec.ok) {
          html += '<div class="decision-box">' +
            '<div class="db-col"><h4>¿Qué puedo conseguir?</h4><div class="coach-lines">' + linesHtml(dec.gainLines) + '</div></div>' +
            '<div class="db-col"><h4>¿Qué riesgo tiene?</h4><div class="coach-lines">' + linesHtml(dec.riskLines) + '</div></div></div>';
        }
        html += thinkHtml(view, d);
      }

      html += '<div class="act-row foot"><span class="preview">' + (chosen ? 'Revisa la vista previa y confirma cuando quieras.' : 'Elige una de las posibilidades para ver qué pasaría.') + '</span>' +
        '<button class="btn small ghost" data-act="clear">Quitar selección</button>' +
        '<button class="btn primary" data-act="confirm"' + (chosen ? '' : ' disabled') + '>' + (m.steps ? 'Paso 4 · ' : '') + 'Confirmar jugada</button></div>';
    }
    if (m.hints || cfg.profile === 'beginner') html += hintHtml();
    host.innerHTML = html;
  }

  /** Paso 3 · Pensar: preguntas opcionales; no recomiendan, solo informan. */
  function thinkHtml(view, d) {
    var r = M().reflect;
    if (r === 'hidden' && cfg.profile !== 'advanced') return '';
    var topics = C.TOPICS.filter(function (t) { return !t.only2v2 || view.partnerId; });
    var head = '<div class="act-row"><span class="act-title">' + (M().steps ? 'Paso 3 · Pensar' : 'Pensar') + '</span>';
    if ((r === 'collapsed' || r === 'hidden') && !ui.thinkOpen) return head + '<button class="chip" data-act="think">Preguntar al coach (opcional)</button></div>';
    var chips = topics.map(function (t) {
      return '<button class="chip' + (ui.reflectTopic === t.id ? ' on' : '') + '" data-act="topic" data-topic="' + t.id + '">' + esc(t.label) + '</button>';
    }).join('');
    var out = head + chips + '<span class="hand-status">opcional</span></div>';
    if (ui.reflectTopic) {
      var ans = C.reflect(view, d.uid, { captureId: d.captureId, ladder: d.ladder }, ui.reflectTopic);
      if (ans) out += '<div class="reflect coach-lines">' + linesHtml(ans.lines) + '</div>';
    }
    return out;
  }

  function hintHtml() {
    var h = ui.hint;
    var btn = ui.hintLevel === 0 ? '¿Qué me recomiendas? (Pista)' : (ui.hintLevel === 1 ? 'Ver recomendación y por qué' : 'Ocultar recomendación');
    var out = '<div class="act-row"><button class="chip ghost" data-act="hint">' + btn + '</button></div>';
    if (h) {
      if (h.level === 1) {
        out += '<div class="cl hint-box"><small>Pista (dónde mirar)</small>' + esc(h.text) + '</div>';
      } else {
        var whyText = (h.why || h.reasons || []).join(' ');
        var altsHtml = (h.alternatives && h.alternatives.length)
          ? '<div class="hint-alts"><b>Frente a otras opciones:</b> ' + h.alternatives.map(function (a) {
            return esc(a.label) + ' — ' + esc(a.whyWorse);
          }).join(' · ') + '</div>' : '';
        out += '<div class="cl hint-box"><small>Recomendación (no obligatoria)</small>' +
          '<div><b>' + esc(h.text) + '</b></div>' +
          (whyText ? '<div>' + esc(whyText) + '</div>' : '') + altsHtml + '</div>';
      }
    }
    return out;
  }

  /* ---------------------------------- coach, regla situacional y fin de mano ---------------------------------- */
  function hasFeedbackEntry() { return !!lastHumanEntry(); }
  function lastHumanEntry() {
    var tl = S().timeline;
    for (var i = tl.length - 1; i >= 0; i--) if (tl[i].human && tl[i].viewBefore) return tl[i];
    return null;
  }

  function nowLines(st) {
    var m = M(), view = viewFor(st), d = flow.getDraft();
    var lines = [];
    if (st.phase === 'finished') return [{ kind: 'dato', text: 'Partida terminada.' }];
    if (st.handEnd) return [{ kind: 'dato', text: 'Mano ' + S().hand + ' cerrada: revisa el resumen de cartón y eventos en el centro.' }];
    if (!canAct(st)) {
      if (m.lessons) lines.push({ kind: 'consejo', text: 'Mientras juega la IA, observa qué dejó en mesa y qué valores ya salieron.' });
      return lines.concat(C.scoreNotes(view).map(function (t) { return { kind: 'aviso', text: t }; }));
    }
    if (!d) {
      if (m.lessons) return C.scoreNotes(view).map(function (t) { return { kind: 'aviso', text: t }; })
        .concat([{ kind: 'consejo', text: 'Selecciona una carta de tu mano para evaluar capturas, puntos y riesgos.' }]);
      return C.scoreNotes(view).map(function (t) { return { kind: 'aviso', text: t }; });
    }
    if (!m.lessons) return [];
    var opts = C.describeOptions(view, d.uid);
    var cur = null;
    opts.forEach(function (o) { if (d.captureId === o.captureId) cur = o; });
    var key = cur ? (cur.kind === 'bota' ? 'bota' : cur.kind) : 'bota';
    lines.push(C.lesson(key));
    if (cur && cur.ladder.length) lines.push(C.lesson('escalera'));
    if (view.partnerId) lines.push(C.lesson('pareja'));
    return lines.filter(Boolean).slice(0, 2);
  }

  function renderCoachNow(st) {
    var lines = nowLines(st);
    $('coachNow').innerHTML = lines.length ? linesHtml(lines) : '<div class="cl dato"><small>Coach</small>Estoy aquí si me necesitas: pide una pista o revisa tus opciones junto a tu mano.</div>';
    $('nowTitle').textContent = 'Coach · ' + PR().label;
    var brief = lines.length ? lines[0].text : '';
    var fbEntry = lastHumanEntry();
    if (narrow() && fbEntry) {
      var ev = evalFor(fbEntry);
      if (ev) brief = ev.headline;
    }
    $('drawerBrief').textContent = brief.length > 70 ? brief.slice(0, 68) + '…' : brief;
  }

  function evalFor(entry) {
    var key = S().hand + ':' + entry.n + ':' + entry.uid + ':' + (entry.captureId || '') + ':' + entry.ladder + ':' + cfg.profile;
    if (!(key in ui.evalCache)) ui.evalCache[key] = C.evaluatePlay(entry, { profile: cfg.profile });
    return ui.evalCache[key];
  }

  function renderFeedback(st) {
    var inline = $('inlineFeedback');
    var panel = $('panelFeedback');
    var m = M();
    var entry = lastHumanEntry();
    if (tut || !entry || st.handEnd || st.phase === 'finished' || (m.feedback === 'none' && cfg.profile !== 'advanced')) {
      inline.hidden = true;
      panel.hidden = true;
      return;
    }
    var ev = evalFor(entry);
    if (!ev) { inline.hidden = true; panel.hidden = true; return; }

    var full = m.feedback === 'full' || ui.moreEval || cfg.profile === 'advanced';
    var detail = '<div class="if-head"><span class="if-title">' + (m.steps ? 'Paso 5 · Tu última jugada' : 'Tu última jugada') + '</span>' +
      (m.feedback === 'brief' ? '<button id="inlineMoreBtn" class="btn ghost small">' + (ui.moreEval ? 'Ocultar análisis' : 'Ver análisis') + '</button>' : '') + '</div>';
    detail += '<div class="cl dato"><small>Jugada</small>' + esc(entry.text) + '</div>';
    detail += '<div class="verdict v-' + ev.verdict + '">' + esc(ev.headline) + '</div>';
    if (ev.diagnosis) detail += '<div class="if-diag">' + esc(ev.diagnosis) + '</div>';
    if (full) {
      detail += '<div class="coach-lines">' + linesHtml(ev.benefit.map(function (t) { return { kind: 'dato', text: t }; })) +
        linesHtml(ev.risk) + '</div>';
      if (ev.alternatives.length) {
        detail += '<div class="alts"><small>Por qué otras alternativas difieren</small>' + ev.alternatives.map(function (a) {
          return '<div class="alt"><b>' + esc(a.label) + '</b> ' + esc(a.why) + '</div>';
        }).join('') + '</div>';
      }
      if (PR().showBreakdown && ev.breakdown && ev.breakdown.chosen) {
        var cp = ev.breakdown.chosen, bp = ev.breakdown.best;
        detail += '<div class="breakdown-grid">' +
          '<div class="bd-cell">Tu puntos/victoria<b>' + (cp.wins ? 'Gana' : '+' + (cp.rawPts || 0)) + '</b></div>' +
          '<div class="bd-cell">Riesgo rival<b>' + (cp.risk !== undefined ? cp.risk.toFixed(2) : '—') + '</b></div>' +
          '<div class="bd-cell">Mejor puntos/victoria<b>' + (bp.wins ? 'Gana' : '+' + (bp.rawPts || 0)) + '</b></div>' +
          '<div class="bd-cell">Brecha heurística<b>' + ev.breakdown.delta.toFixed(2) + '</b></div></div>';
      }
      detail += '<div class="eval-note">' + esc(ev.note) + '</div>';
    }
    if (ev.canRetry && game.canUndo()) {
      detail += '<div class="if-actions"><button class="btn small" data-act="retry-undo">↶ Probar otra jugada</button></div>';
    }
    inline.innerHTML = detail;
    inline.hidden = false;

    // Mantener el panel lateral sincronizado sin duplicar el cuerpo visible.
    panel.hidden = true;
    $('moreEvalBtn').hidden = true;
    $('feedbackTitle').textContent = 'Tu última jugada';
    $('coachFeedback').innerHTML = '';
  }

  function renderRuleTip(st) {
    var slot = $('ruleTipSlot');
    if (tut || !PR().showJustInTime || st.phase !== 'playing') { slot.hidden = true; return; }
    var view = viewFor(st);
    var d = flow.getDraft();
    var opts = (d && canAct(st)) ? C.describeOptions(view, d.uid) : [];
    var tip = C.detectRuleMoments(view, { options: opts, lastEntry: lastHumanEntry() }, ui.seenRules);
    if (!tip || ui.dismissedTipId === tip.id) { slot.hidden = true; return; }
    slot.hidden = false;
    slot.innerHTML =
      '<div class="rt-body">' +
        '<span class="rt-kicker">Regla en juego</span>' +
        '<b>' + esc(tip.title) + '</b>' +
        '<span>' + esc(tip.summary) + '</span>' +
        '<span class="rt-ex">Ejemplo: ' + esc(tip.example) + '</span>' +
      '</div>' +
      '<button class="btn small ghost" data-tip-ack="' + esc(tip.id) + '">Entendido</button>';
  }

  function renderHandEnd(st) {
    var host = $('handEndCard');
    if (!st.handEnd) { host.hidden = true; return; }
    var hr = game.lastHandResult();
    if (!hr) { host.hidden = true; return; }
    var exp = C.explainHandEnd(hr, game.getPlayers(), cfg.profile);
    var playersHtml = exp.byPlayer.length > 2
      ? '<div class="handend-box"><b>Por jugador</b>' + exp.byPlayer.map(function (p) { return esc(p.name) + ': ' + p.cards; }).join(' · ') + '</div>' : '';
    var actionsHtml = tut ? '' :
      '<div class="handend-actions">' +
        (game.canUndo() ? '<button class="btn small ghost" data-hand-act="undo">↶ Deshacer última jugada</button>' : '') +
        '<button class="btn primary" data-hand-act="next">Continuar a la mano ' + (hr.hand + 1) + ' ▸</button>' +
      '</div>';
    host.hidden = false;
    host.innerHTML =
      '<div class="handend-head"><h2>' + esc(exp.title) + '</h2>' +
      '<span class="pill">Siguiente repartidor: ' + esc(playerName(hr.nextDealerId)) + '</span></div>' +
      '<div class="handend-scores">' +
        '<div class="handend-box"><b>' + esc(game.teamName('A')) + ': ' + hr.scoresBefore.A + ' → ' + hr.scoresAfter.A + ' pts</b>Capturas: ' + hr.cards.A + ' · Cartón: +' + hr.carton.A + '</div>' +
        '<div class="handend-box"><b>' + esc(game.teamName('B')) + ': ' + hr.scoresBefore.B + ' → ' + hr.scoresAfter.B + ' pts</b>Capturas: ' + hr.cards.B + ' · Cartón: +' + hr.carton.B + '</div>' +
      '</div>' + playersHtml +
      '<div class="coach-lines">' + linesHtml(exp.lines) + '<div class="cl consejo"><small>Para la siguiente mano</small>' + esc(exp.takeaway) + '</div></div>' +
      actionsHtml;
  }

  function renderMemory(st) {
    var pr = PR();
    var view = viewFor(st);
    var mem = C.memory(view);
    $('memoryGrid').innerHTML = mem.ranks.map(function (r) {
      var pips = '';
      for (var i = 0; i < 4; i++) pips += '<span class="pip' + (i < r.inHand ? ' mine' : (i < r.seen ? ' on' : '')) + '"></span>';
      return '<div class="mem' + (r.unseen === 0 ? ' full' : '') + (cfg.memoryHidden ? ' dim' : '') + '"><b>' + r.rank + '</b>' +
        '<div class="pips">' + pips + '</div><small>' + (r.unseen === 0 ? 'completo' : r.unseen + ' sin ver') + '</small></div>';
    }).join('');
    $('memoryToggle').textContent = cfg.memoryHidden ? 'Mostrar conteo' : 'Ocultar conteo';
    $('memoryLegend').innerHTML = cfg.memoryHidden ? '' :
      '<span><i class="mine"></i>En tu mano</span><span><i class="seen"></i>Ya jugadas/mesa</span><span><i class="free"></i>Sin ver</span>';
    var showInsights = pr.showProbs && (M().insights || cfg.profile === 'advanced') && !cfg.memoryHidden;
    $('memoryLines').innerHTML = showInsights
      ? linesHtml(C.memoryInsights(view))
      : '<div class="cl dato"><small>Conocido</small>' +
        (cfg.memoryHidden ? 'Conteo oculto: intenta recordar qué salió.' : 'Han salido o ves ' + mem.seenTotal + ' de 40 cartas.') + '</div>';
    var s = S();
    $('historyCount').textContent = s.log.length + ' eventos';
    $('logList').innerHTML = s.log.slice(-40).reverse().map(function (l) {
      return '<div class="log-item k-' + l.kind + '">' + esc(l.text) + '</div>';
    }).join('') || '<div class="log-item">Aún no hay jugadas.</div>';
    $('tabMemory').hidden = ui.tab !== 'memory';
    $('tabHistory').hidden = ui.tab !== 'history';
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === ui.tab); });
  }

  /* -------------------------------- tutorial y ayuda -------------------------------- */
  function syncTutorial() {
    var bar = $('tutorialBar');
    if (!tut) { bar.hidden = true; return; }
    var cur = tut.current();
    var last = S().timeline[S().timeline.length - 1];
    if (last && last.human && last.n !== ui.lastTutN) {
      ui.lastTutN = last.n;
      tut.evaluateEntry(last);
      cur = tut.current();
    }
    bar.hidden = false;
    $('tutStepLabel').textContent = cur.step.stepLabel;
    $('tutTitle').textContent = cur.step.moduleTitle;
    $('tutPrompt').textContent = cur.step.prompt;
    $('tutPrevBtn').disabled = cur.index === 0;
    var fb = $('tutFeedback');
    if (cur.status === 'passed' || cur.status === 'done' || cur.status === 'wrong') {
      fb.hidden = false;
      fb.className = 'tut-feedback ' + (cur.status === 'wrong' ? 'wrong' : 'passed');
      fb.textContent = cur.feedback;
    } else {
      fb.hidden = true;
    }
    $('tutNextBtn').hidden = !(cur.status === 'passed' || cur.status === 'done');
    $('tutNextBtn').textContent = cur.isLast ? 'Ir a mi primera partida ▸' : 'Siguiente ▸';
  }

  function startTutorial() {
    if (!T) return;
    $('welcomeOverlay').classList.remove('show');
    tut = T.createSession(G);
    ui.lastTutN = -1;
    ui.lastLen = -1; ui.draftKey = ''; ui.hint = null; ui.hintLevel = 0; ui.evalCache = {};
    game = tut.getGame();
    if (!flow) {
      flow = F.create({
        game: game, speed: 'paused', holdAfterHuman: false, handPause: true, handoff: false,
        schedule: function (fn, ms) { return setTimeout(fn, ms); },
        cancel: function (h) { clearTimeout(h); },
        onChange: function () { render(); }
      });
    } else {
      flow.setGame(game, { speed: 'paused', holdAfterHuman: false, handPause: true, handoff: false });
    }
    cfg.profile = 'beginner';
    cfg.exp = 'learn';
    cfg.showPerros = false;
    render();
  }

  function exitTutorial(startPlay) {
    tut = null;
    ui.lastTutN = -1;
    if (startPlay) {
      savePrefs({ welcomed: true, tutorialDone: true, profile: 'beginner' });
      applyProfile('beginner', true);
    } else {
      newGame();
    }
  }

  function populateGlossary() {
    var list = $('glossaryList');
    if (!list || list.children.length) return;
    list.innerHTML = (C.RULE_CARDS || []).map(function (rc) {
      return '<div class="glossary-item"><b>' + esc(rc.title) + '</b>' + esc(rc.summary) + '<small>' + esc(rc.example) + '</small></div>';
    }).join('');
  }

  /* -------------------------------- avisos y final -------------------------------- */
  function bannerHtml(l) {
    var title, sub = '';
    var pts = l.points || 0;
    switch (l.kind) {
      case 'ronda': title = /CUATRO/.test(l.text) ? '¡RONDA DE CUATRO!' : '¡RONDA! +' + pts; break;
      case 'caida': title = '¡CAÍDA! +' + pts; break;
      case 'limpia': title = '¡LIMPIA! +' + pts; break;
      case 'castigo': title = '¡CASTIGO! +' + pts; break;
      case 'carton': title = 'CARTÓN +' + pts; break;
      default: title = '¡VICTORIA!';
    }
    if (l.ignored) title = title.replace(/ \+0$/, '') + ' (sin puntos)';
    if (l.playerId) sub = esc(playerName(l.playerId));
    if (l.kind === 'victoria') sub = esc(game.teamName(l.team));
    return '<div class="msg k-' + l.kind + '">' + title + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
  }
  function pumpBanners() {
    if (ui.bannerBusy || !ui.bannerQueue.length) return;
    ui.bannerBusy = true;
    $('banner').innerHTML = bannerHtml(ui.bannerQueue.shift());
    setTimeout(function () { $('banner').innerHTML = ''; ui.bannerBusy = false; pumpBanners(); }, 1250);
  }
  function processEvents() {
    var log = S().log;
    if (ui.seenLog > log.length) ui.seenLog = log.length;
    for (var i = ui.seenLog; i < log.length; i++) if (BANNER_KINDS[log[i].kind]) ui.bannerQueue.push(log[i]);
    ui.seenLog = log.length;
    pumpBanners();
  }

  function reasonText(r) {
    return { ronda4: 'ronda de cuatro cartas iguales', castigo: 'castigo de ronda', caida: 'una caída', carton: 'el cartón', limpia: 'una limpia', ronda: 'una ronda' }[r] || r;
  }

  function renderEnd(st) {
    var s = S();
    var fin = st.phase === 'finished' && !tut;
    $('endCard').hidden = !fin;
    $('handDock').hidden = fin || st.handEnd;
    if (!fin) return;
    var won = s.winner.team === 'A';
    var counts = { buena: 0, razonable: 0, mejorable: 0 };
    s.timeline.filter(function (e) { return e.human && e.viewBefore; }).forEach(function (e) { var ev = evalFor(e); if (ev) counts[ev.verdict]++; });
    var hands = s.handResults.map(function (h) { return 'mano ' + h.hand + ': ' + h.cards.A + '–' + h.cards.B + ' cartas (+' + h.carton.A + ' / +' + h.carton.B + ')'; }).join(' · ');
    $('endCard').innerHTML =
      '<h2>' + (won ? '¡Ganaste la partida!' : 'Perdiste esta partida') + '</h2>' +
      '<p>' + esc(game.teamName(s.winner.team)) + ' gana por ' + reasonText(s.winner.reason) + ' con ' + s.winner.points + ' puntos (' + s.scores.A + '–' + s.scores.B + ' · ' + s.hand + ' manos).</p>' +
      (cfg.exp !== 'real' || cfg.profile === 'advanced' ? '<p class="muted">Tus decisiones, con la información que tenías: ' + counts.buena + ' sólidas · ' + counts.razonable + ' razonables · ' + counts.mejorable + ' con mejor alternativa.</p>' : '') +
      (hands ? '<p class="muted">Cartones: ' + esc(hands) + '</p>' : '') +
      '<div class="modal-actions"><button class="btn ghost" data-act="history">Ver historial</button><button class="btn primary" data-act="new">Nueva partida</button></div>';
  }

  function manageHandoff(st) {
    var need = !!(st.humanTurn && st.needsReveal);
    if (need) $('handoffName').textContent = st.actorName;
    $('handoffOverlay').classList.toggle('show', need);
  }

  /* ------------------------------- ciclo de render ------------------------------- */
  function syncUiState() {
    var n = S().timeline.length;
    if (n !== ui.lastLen) { ui.lastLen = n; ui.reflectTopic = null; ui.thinkOpen = false; ui.hint = null; ui.hintLevel = 0; ui.moreEval = false; ui.dismissedTipId = null; }
    var d = flow.getDraft();
    var key = d ? d.uid + '|' + d.captureId : '';
    if (key !== ui.draftKey) { ui.draftKey = key; ui.reflectTopic = null; if (!d) { ui.hint = null; ui.hintLevel = 0; } }
  }

  function renderSetup() {
    $('setupSummary').textContent = PR().label + ' · ' + M().label + ' · ' + (cfg.mode === '1v1' ? '1 vs 1' : (cfg.partner === 'human' ? '2 vs 2 con persona' : '2 vs 2')) +
      ' · IA ' + LEVEL_NAME[cfg.level] + ' · ritmo ' + SPEED_NAME[flow.getSpeed()];
    $('expDesc').textContent = M().desc;
    $('partnerGroup').hidden = cfg.mode !== '2v2';
    var groups = { profile: cfg.profile, exp: cfg.exp, mode: cfg.mode, partner: cfg.partner, level: cfg.level };
    Object.keys(groups).forEach(function (k) {
      Array.prototype.forEach.call($(k + 'Seg').querySelectorAll('button'), function (b) {
        b.classList.toggle('on', b.getAttribute('data-' + k) === groups[k]);
      });
    });
    $('handPauseCheck').checked = !!cfg.handPause;
    $('perrosCheck').checked = !!cfg.showPerros;
    $('skipAnim').checked = !!cfg.skip;
    document.body.classList.toggle('no-anim', cfg.skip);
    document.body.classList.toggle('exp-' + cfg.exp, true);
    ['learn', 'practice', 'real'].forEach(function (k) { if (k !== cfg.exp) document.body.classList.remove('exp-' + k); });
    document.body.classList.toggle('profile-' + cfg.profile, true);
    ['beginner', 'intermediate', 'advanced'].forEach(function (k) { if (k !== cfg.profile) document.body.classList.remove('profile-' + k); });
  }

  function render() {
    if (!game || !flow) return;
    var fk = focusKey();
    var st = flow.status();
    syncUiState();
    syncTutorial();
    renderSetup();
    renderScore();
    renderSeats(st);
    renderTable(st);
    renderFlowBar(st);
    renderStepper(st);
    renderHandEnd(st);
    renderFeedback(st);
    renderRuleTip(st);
    renderHand(st);
    renderActions(st);
    renderCoachNow(st);
    renderMemory(st);
    renderEnd(st);
    manageHandoff(st);
    var last = S().timeline[S().timeline.length - 1];
    ui.animatedEntry = last ? last.n : 0;
    processEvents();
    restoreFocus(fk);
  }

  /* --------------------------------- partidas y perfiles --------------------------------- */
  function applyProfile(profileId, restart) {
    if (!PROFILES[profileId]) return;
    cfg.profile = profileId;
    var pr = PR();
    cfg.showPerros = pr.showPerrosDefault;
    ui.tab = pr.showMemoryPanel ? 'memory' : 'history';
    savePrefs({ profile: profileId, welcomed: true });
    if (restart || !game) {
      cfg.exp = pr.defaultExp;
      cfg.level = pr.defaultLevel;
      cfg.speed = MODES[cfg.exp].speed;
      newGame(undefined, profileId === 'beginner' ? { humanFirst: true } : undefined);
    } else {
      render();
    }
  }

  function newGame(seed, extra) {
    tut = null;
    extra = extra || {};
    var m = M();
    ui.lastLen = -1; ui.draftKey = ''; ui.reflectTopic = null; ui.hint = null; ui.hintLevel = 0; ui.moreEval = false;
    ui.bannerQueue = []; ui.bannerBusy = false; ui.evalCache = {}; ui.seenLog = 0; ui.prevScores = { A: 0, B: 0 }; ui.animatedEntry = 0;
    $('banner').innerHTML = '';
    var dealer = extra.dealer !== undefined ? extra.dealer
      : ((extra.humanFirst || cfg.profile === 'beginner') ? (cfg.mode === '2v2' ? 3 : 1) : undefined);
    game = G.create({
      mode: cfg.mode, partner: cfg.partner, level: cfg.level,
      dealer: dealer, pauseBetweenHands: true,
      seed: seed === undefined ? (Date.now() % 1000000000) : seed
    });
    if (!flow) {
      flow = F.create({
        game: game, speed: cfg.speed, holdAfterHuman: m.hold, handPause: cfg.handPause, handoff: twoHumans(),
        schedule: function (fn, ms) { return setTimeout(fn, ms); },
        cancel: function (h) { clearTimeout(h); },
        onChange: function () { render(); }
      });
    } else {
      flow.setGame(game, { speed: cfg.speed, holdAfterHuman: m.hold, handPause: cfg.handPause, handoff: twoHumans() });
    }
    render();
  }

  function confirmRestart() {
    if (!game || S().phase !== 'playing' || S().timeline.length < 3) return true;
    return window.confirm('¿Empezar una nueva partida? Se pierde la partida en curso.');
  }

  /* ----------------------------------- eventos ----------------------------------- */
  function bind() {
    $('profileSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-profile]');
      if (!b || b.getAttribute('data-profile') === cfg.profile) return;
      applyProfile(b.getAttribute('data-profile'), false);
    });
    $('expSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-exp]');
      if (!b || b.getAttribute('data-exp') === cfg.exp) return;
      cfg.exp = b.getAttribute('data-exp');
      cfg.speed = MODES[cfg.exp].speed;
      if (flow) {
        flow.setHold(MODES[cfg.exp].hold);
        flow.setSpeed(cfg.speed);
      }
      render();
    });
    $('modeSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-mode]');
      if (!b || b.getAttribute('data-mode') === cfg.mode) return;
      if (!confirmRestart()) return;
      cfg.mode = b.getAttribute('data-mode');
      if (cfg.mode === '1v1') cfg.partner = 'ai';
      newGame();
    });
    $('partnerSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-partner]');
      if (!b || b.getAttribute('data-partner') === cfg.partner) return;
      if (!confirmRestart()) return;
      cfg.partner = b.getAttribute('data-partner');
      newGame();
    });
    $('levelSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-level]');
      if (!b || b.disabled || b.getAttribute('data-level') === cfg.level) return;
      cfg.level = b.getAttribute('data-level');
      if (game) S().players.forEach(function (p) { if (!p.human) p.ai = cfg.level; });
      render();
    });
    // El ritmo solo decide cuándo juega la IA: nunca toca el turno humano.
    $('speedSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-speed]');
      if (!b) return;
      cfg.speed = b.getAttribute('data-speed');
      flow.setSpeed(cfg.speed);
      render();
    });
    $('handPauseCheck').addEventListener('change', function (e) {
      cfg.handPause = !!e.target.checked;
      flow.setHandPause(cfg.handPause);
      render();
    });
    $('perrosCheck').addEventListener('change', function (e) {
      cfg.showPerros = !!e.target.checked;
      render();
    });
    $('advanceBtn').addEventListener('click', function () { flow.advance(); });
    $('newBtn').addEventListener('click', function () { if (confirmRestart()) newGame(); });
    $('undoBtn').addEventListener('click', function () {
      if (flow.undo()) {
        ui.seenLog = S().log.length;
        ui.prevScores = { A: S().scores.A, B: S().scores.B };
        ui.bannerQueue = [];
        ui.evalCache = {};
        render();
      }
    });
    $('skipAnim').addEventListener('change', function (e) { cfg.skip = !!e.target.checked; render(); });

    $('handCards').addEventListener('click', function (e) {
      var b = e.target.closest('button.card');
      if (b && !b.disabled) { flow.select(b.getAttribute('data-uid')); render(); }
    });
    $('actionPanel').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      var act = b.getAttribute('data-act');
      if (act === 'choose') { var key = b.getAttribute('data-key'); flow.choose(key === '' ? null : key); }
      else if (act === 'step') {
        var i = parseInt(b.getAttribute('data-i'), 10), d = flow.getDraft();
        flow.setLadder(d && d.ladder === i + 1 ? i : i + 1);
      }
      else if (act === 'clear') flow.clearDraft();
      else if (act === 'confirm') { flow.confirm(); return; }
      else if (act === 'advance') { flow.advance(); return; }
      else if (act === 'speed-normal') { cfg.speed = 'normal'; flow.setSpeed('normal'); }
      else if (act === 'undo') { $('undoBtn').click(); return; }
      else if (act === 'tut-next') { $('tutNextBtn').click(); return; }
      else if (act === 'tut-retry') { $('tutRetryBtn').click(); return; }
      else if (act === 'topic') ui.reflectTopic = ui.reflectTopic === b.getAttribute('data-topic') ? null : b.getAttribute('data-topic');
      else if (act === 'think') ui.thinkOpen = true;
      else if (act === 'hint') {
        var st = flow.status();
        if (ui.hintLevel >= 2) { ui.hint = null; ui.hintLevel = 0; }
        else { ui.hintLevel++; ui.hint = C.recommend(game.buildView(handOwner(st)), cfg.profile, ui.hintLevel); }
      }
      render();
    });

    $('handEndCard').addEventListener('click', function (e) {
      var b = e.target.closest('[data-hand-act]');
      if (!b) return;
      if (b.getAttribute('data-hand-act') === 'next') {
        flow.continueHand();
        if (tut) syncTutorial();
        render();
      } else if (b.getAttribute('data-hand-act') === 'undo') {
        $('undoBtn').click();
      }
    });
    $('inlineFeedback').addEventListener('click', function (e) {
      if (e.target.id === 'inlineMoreBtn') { ui.moreEval = !ui.moreEval; renderFeedback(flow.status()); return; }
      var b = e.target.closest('[data-act="retry-undo"]');
      if (b) $('undoBtn').click();
    });
    $('ruleTipSlot').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tip-ack]');
      if (!b) return;
      var id = b.getAttribute('data-tip-ack');
      ui.seenRules[id] = true;
      ui.dismissedTipId = id;
      savePrefs({ seenRules: ui.seenRules });
      renderRuleTip(flow.status());
    });
    $('endCard').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.getAttribute('data-act') === 'new') newGame();
      else { ui.tab = 'history'; render(); }
    });
    $('moreEvalBtn').addEventListener('click', function () { ui.moreEval = !ui.moreEval; renderFeedback(flow.status()); });
    $('memoryToggle').addEventListener('click', function () { cfg.memoryHidden = !cfg.memoryHidden; render(); });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.addEventListener('click', function () { ui.tab = b.getAttribute('data-tab'); render(); });
    });
    $('revealBtn').addEventListener('click', function () { flow.reveal(); });
    $('helpBtn').addEventListener('click', function () { populateGlossary(); $('helpOverlay').classList.add('show'); });
    $('closeHelpBtn').addEventListener('click', function () { $('helpOverlay').classList.remove('show'); });
    $('tutorialBtn').addEventListener('click', startTutorial);
    $('tutPrevBtn').addEventListener('click', function () { if (tut) { tut.prev(); game = tut.getGame(); ui.lastTutN = -1; flow.setGame(game, { speed: 'paused', holdAfterHuman: false, handPause: true, handoff: false }); } });
    $('tutRetryBtn').addEventListener('click', function () { if (tut) { tut.retry(); game = tut.getGame(); ui.lastTutN = -1; flow.setGame(game, { speed: 'paused', holdAfterHuman: false, handPause: true, handoff: false }); } });
    $('tutNextBtn').addEventListener('click', function () {
      if (!tut) return;
      var cur = tut.current();
      if (cur.isLast) { exitTutorial(true); return; }
      tut.next();
      game = tut.getGame();
      ui.lastTutN = -1;
      flow.setGame(game, { speed: 'paused', holdAfterHuman: false, handPause: true, handoff: false });
    });
    $('tutExitBtn').addEventListener('click', function () { exitTutorial(false); });
    $('welcomeStartTutBtn').addEventListener('click', startTutorial);
    $('welcomeSkipBtn').addEventListener('click', function () { $('welcomeOverlay').classList.remove('show'); savePrefs({ welcomed: true }); });
    Array.prototype.forEach.call($('welcomeOverlay').querySelectorAll('[data-welcome]'), function (b) {
      b.addEventListener('click', function () {
        $('welcomeOverlay').classList.remove('show');
        applyProfile(b.getAttribute('data-welcome'), true);
      });
    });
    $('drawerHandle').addEventListener('click', function () {
      var open = $('coach').classList.toggle('open');
      $('drawerHandle').setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $('coachBtn').addEventListener('click', function () {
      if (narrow()) { $('drawerHandle').click(); return; }
      var off = document.body.classList.toggle('coach-off');
      $('coachBtn').setAttribute('aria-expanded', off ? 'false' : 'true');
    });
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          $('helpOverlay').classList.remove('show');
          $('welcomeOverlay').classList.remove('show');
        }
      });
    }
  }

  bind();
  newGame();
  if (!savedPrefs.welcomed) $('welcomeOverlay').classList.add('show');

  // Solo lectura/diagnóstico: no existe ningún método que juegue por la persona.
  window.Trainer40 = {
    cfg: cfg,
    getGame: function () { return game; },
    getFlow: function () { return flow; },
    getTutorial: function () { return tut; },
    setProfile: applyProfile,
    startTutorial: startTutorial,
    exitTutorial: exitTutorial,
    newGame: newGame,
    render: render
  };
})();
