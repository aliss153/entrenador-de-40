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
  var R = window.Rules40, G = window.Game40, C = window.Coach40, P = window.Perros40, F = window.Flow40;

  var SUITS = ['oros', 'copas', 'espadas', 'bastos'];
  var GLYPH = { oros: '◉', copas: '♥', espadas: '♠', bastos: '♣' };
  var BANNER_KINDS = { ronda: 1, caida: 1, limpia: 1, castigo: 1, carton: 1, victoria: 1 };
  var FLY = { bottom: ['0px', '110px'], top: ['0px', '-110px'], left: ['-150px', '0px'], right: ['150px', '0px'] };
  var KIND_LABEL = { dato: 'Conocido', infer: 'Inferencia', prob: 'Probabilidad', supuesto: 'Suposición', consejo: 'Idea', aviso: 'Ojo' };
  var LEVEL_NAME = { basic: 'básica', medium: 'media', strong: 'fuerte' };
  var SPEED_NAME = { paused: 'pausado', slow: 'lento', normal: 'normal', fast: 'rápido' };

  /* Tres experiencias. El ritmo por defecto es pausado (salvo en Partida real). */
  var MODES = {
    learn: {
      label: 'Aprender', speed: 'paused', level: 'basic', levels: ['basic', 'medium'], hold: true,
      steps: true, markers: true, reflect: 'visible', feedback: 'full', hints: true, lessons: true, insights: true,
      desc: 'Cinco pasos guiados, explicaciones antes y después, ayudas opcionales y sin prisa. La IA espera cuando terminas tu jugada.'
    },
    practice: {
      label: 'Practicar', speed: 'paused', level: 'medium', levels: ['basic', 'medium', 'strong'], hold: false,
      steps: false, markers: false, reflect: 'collapsed', feedback: 'brief', hints: true, lessons: false, insights: true,
      desc: 'Juegas libre. El coach solo responde si se lo pides (pistas, reflexión, análisis).'
    },
    real: {
      label: 'Partida real', speed: 'normal', level: 'medium', levels: ['basic', 'medium', 'strong'], hold: false,
      steps: false, markers: false, reflect: 'hidden', feedback: 'none', hints: false, lessons: false, insights: false,
      desc: 'Sin explicaciones constantes. Puedes consultar el historial y la memoria. Tus turnos siguen siendo manuales.'
    }
  };

  var cfg = { exp: 'learn', mode: '1v1', partner: 'ai', level: 'basic', speed: 'paused', skip: false, memoryHidden: false };
  var game = null, flow = null;
  var ui = {
    lastLen: -1, draftKey: '', reflectTopic: null, thinkOpen: false, hint: null, hintLevel: 0, moreEval: false,
    tab: 'memory', seenLog: 0, bannerQueue: [], bannerBusy: false, prevScores: { A: 0, B: 0 }, animatedEntry: 0, evalCache: {}
  };

  /* ------------------------------ utilidades ------------------------------ */
  function M() { return MODES[cfg.exp]; }
  function S() { return game.getState(); }
  function twoHumans() { return cfg.mode === '2v2' && cfg.partner === 'human'; }
  function lab(r) { return R.label(r); }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function capturedBy(pid) { return S().cards.filter(function (c) { return c.location === 'CAPTURED' && c.owner === pid; }).length; }
  function seatOf(pid) { var seat = 'bottom'; S().players.forEach(function (p) { if (p.id === pid) seat = p.seat; }); return seat; }
  function playerName(pid) { var n = pid; S().players.forEach(function (p) { if (p.id === pid) n = p.name; }); return n; }
  function narrow() { return window.innerWidth <= 1050; }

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

  function cardHtml(c, cls, tag, attrs) {
    var n = parseInt(String(c.uid).split('-')[1], 10) || 1;
    var suit = SUITS[(n - 1) % 4];
    var face = R.isFace(c.rank);
    var corner = '<span class="corner"><span>' + c.rank + '</span><i>' + GLYPH[suit] + '</i></span>';
    return '<' + tag + ' class="card s-' + suit + (face ? ' face' : '') + (cls ? ' ' + cls : '') + '" ' + (attrs || '') + '>' +
      corner +
      '<span class="center">' + c.rank + (c.rank === 'A' ? '<small>As</small>' : '') + '</span>' +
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
    if (!flipped && !visible) return '<div class="dogs"><span class="dogs-empty">sin perros</span></div>';
    return '<div class="dogs">' +
      (flipped ? '<div class="dogs-group" title="Volteados">' + flipped + '</div>' : '') +
      (visible ? '<div class="dogs-group" title="Visibles">' + visible + '</div>' : '') + '</div>';
  }

  function renderScore() {
    var s = S();
    ['A', 'B'].forEach(function (t) {
      var sc = s.scores[t];
      var pct = Math.min(100, sc / 40 * 100);
      var pills = '';
      if (sc >= 30) pills += '<span class="pill">Sin cartón</span>';
      if (sc >= 38 && sc < 40) pills += '<span class="pill warn">38: solo caída gana</span>';
      if (s.winner && s.winner.team === t) pills += '<span class="pill win">¡Victoria!</span>';
      var bump = sc > ui.prevScores[t];
      $('score' + t).className = 'team-score' + (t === 'A' ? ' is-me' : '');
      $('score' + t).innerHTML =
        '<div class="ts-head"><span class="ts-name">' + esc(game.teamName(t)) + '</span>' + pills + '<span class="ts-num' + (bump ? ' bump' : '') + '">' + sc + '</span></div>' +
        '<div class="progress"><div class="fill" style="width:' + pct + '%"></div>' +
        '<div class="tick" style="left:75%"><span>30</span></div>' +
        '<div class="tick t38" style="left:95%"><span>38</span></div>' +
        '<div class="tick t40" style="left:calc(100% - 2px)"><span>40</span></div></div>' + dogsHtml(t);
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
      if (!host || p.seat === 'bottom') return;       // tu asiento es la mano de abajo
      var n = game.hand(p.id).length;
      var rel = p.team === 'A' ? 'Compañero' : 'Rival';
      var ronda = s.rondas.filter(function (r) { return r.hand === s.hand && r.deal === s.deal && r.playerId === p.id && r.holdsRemaining > 0; })[0];
      var dealer = s.dealer >= 0 && s.players[s.dealer].id === p.id;
      var backs = '';
      for (var i = 0; i < Math.min(5, n); i++) backs += '<div class="card-back"></div>';
      var flash = last && last.actorId === p.id && last.n !== ui.animatedEntry && last.type !== 'bota';
      host.className += (st.actorId === p.id ? ' active' : '') + (flash ? ' flash' : '');
      host.innerHTML =
        '<div class="s-name">' + esc(p.name) + (dealer ? ' <span class="badge" title="Reparte esta mano">R</span>' : '') + '</div>' +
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
    var fallUid = null;
    if (M().markers && canAct(st)) fallUid = viewFor(st).fallUid;
    $('tableCards').innerHTML = entries.map(function (e) {
      var cls = '', attrs = '';
      if (prev && prev.tableTaken.indexOf(e.uid) >= 0) cls += ' will-take';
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
      : (st.humanTurn ? (st.actorId === 'yo' ? 'Te toca jugar' : 'Turno de ' + st.actorName) : 'Turno de ' + st.actorName);
  }

  /* ------------------------------ barra de flujo / ritmo ------------------------------ */
  function renderFlowBar(st) {
    var m = M(), text;
    if (st.phase === 'finished') text = 'Partida terminada.';
    else if (st.humanTurn && st.needsReveal) text = 'Turno de ' + st.actorName + ': confirma el relevo.';
    else if (st.humanTurn) text = m.steps || cfg.exp === 'practice' ? 'Tu turno · sin límite de tiempo: piensa con calma.' : 'Tu turno.';
    else if (st.held) text = 'Revisa el resultado de tu jugada. Cuando quieras, continúa: juega ' + st.actorName + '.';
    else if (st.waiting === 'click') text = 'Turno de ' + st.actorName + '. La IA espera tu clic en «Avanzar».';
    else text = 'Juega ' + st.actorName + ' en un momento (puedes avanzar ya).';
    $('flowText').textContent = text;
    var last = S().timeline[S().timeline.length - 1];
    var lp = '';
    if (last) {
      if (m.insights && cfg.exp === 'learn' && !last.human) {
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
    var dealerMark = s.dealer >= 0 && s.players[s.dealer].id === me.id ? ' <span class="badge" title="Reparte esta mano">R</span>' : '';
    $('handTitle').innerHTML = esc(title) + dealerMark + ' <small>' + esc(game.teamName(me.team)) + ' · capturas ' + capturedBy(me.id) + '</small>';
    if (st.phase === 'finished') { host.innerHTML = ''; $('handStatus').textContent = ''; return; }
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
    host.innerHTML = mine.map(function (c) {
      var cls = '';
      if (d && d.uid === c.uid) cls += ' selected';
      if (act && M().markers && legal.indexOf(c.uid) >= 0 && (game.options(c.uid) || []).length) cls += ' capturable';
      if (view && view.forcedRank === c.rank) cls += ' ronda-mark';
      var dis = (!act || legal.indexOf(c.uid) < 0) ? ' disabled' : '';
      return cardHtml(c, cls, 'button', 'data-uid="' + c.uid + '" type="button" aria-label="Carta ' + lab(c.rank) + '"' + dis);
    }).join('') || '<span class="hint">Sin cartas.</span>';
    var msg;
    if (act) msg = view.forcedRank ? 'Ronda anunciada: primero debes botar un ' + lab(view.forcedRank) + '.' : 'Elige una carta: no se juega nada hasta que confirmes.';
    else msg = 'Turno de ' + st.actorName + '…';
    $('handStatus').textContent = msg;
  }

  function renderActions(st) {
    var host = $('actionPanel');
    if (st.phase === 'finished') { host.innerHTML = ''; return; }
    var m = M();
    if (!canAct(st)) {
      host.innerHTML = twoHumans() && st.humanTurn ? '' :
        '<span class="hand-status">' + (st.held ? 'Lee el resultado de tu jugada y pulsa «Continuar» cuando quieras.' : 'Esperando la jugada de ' + esc(st.actorName) + '.') + '</span>';
      return;
    }
    var view = game.buildView(handOwner(st));
    var d = flow.getDraft();
    var html = '';

    if (!d) {
      html = '<div class="act-row"><span class="hand-status">' + (m.steps
        ? 'Paso 1 · Observa tus cartas, la mesa, el marcador y la memoria. Luego elige una carta para ver qué puedes hacer con ella.'
        : 'Elige una carta de tu mano.') + '</span></div>';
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

      if (chosen) html += thinkHtml(view, d);
      html += '<div class="act-row foot"><span class="preview">' + footFacts(view, d, chosen) + '</span>' +
        '<button class="btn small ghost" data-act="clear">Quitar selección</button>' +
        '<button class="btn primary" data-act="confirm"' + (chosen ? '' : ' disabled') + '>' + (m.steps ? 'Paso 4 · ' : '') + 'Confirmar jugada</button></div>';
    }
    if (m.hints) html += hintHtml();
    host.innerHTML = html;
  }

  function footFacts(view, d, chosen) {
    if (!chosen) return 'Elige una de las posibilidades para ver qué pasaría.';
    var facts = C.previewFacts(view, d.uid, { captureId: d.captureId, ladder: d.ladder });
    return facts.map(function (l) { return esc(l.text); }).join(' ');
  }

  /** Paso 3 · Pensar: preguntas opcionales; no recomiendan, solo informan. */
  function thinkHtml(view, d) {
    var r = M().reflect;
    if (r === 'hidden') return '';
    var topics = C.TOPICS.filter(function (t) { return !t.only2v2 || view.partnerId; });
    var head = '<div class="act-row"><span class="act-title">' + (M().steps ? 'Paso 3 · Pensar' : 'Pensar') + '</span>';
    if (r === 'collapsed' && !ui.thinkOpen) return head + '<button class="chip" data-act="think">Pensar antes de jugar (opcional)</button></div>';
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
    var btn = ui.hintLevel === 0 ? 'Pedir una pista' : (ui.hintLevel === 1 ? 'Ver sugerencia' : 'Ocultar pista');
    var out = '<div class="act-row"><button class="chip ghost" data-act="hint">' + btn + '</button></div>';
    if (h) {
      var body = h.level === 1 ? esc(h.text) : esc('Una opción sólida: ' + h.text + '. ' + h.reasons.join(' '));
      out += '<div class="cl hint-box"><small>' + (h.level === 1 ? 'Pista' : 'Sugerencia (no es la única válida)') + '</small>' + body + '</div>';
    }
    return out;
  }

  /* ---------------------------------- coach ---------------------------------- */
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
    if (!canAct(st)) {
      if (m.lessons) lines.push({ kind: 'consejo', text: 'Mientras juega la IA, observa: ¿qué dejó en la mesa? ¿Qué cartas ya salieron? ¿Qué podría necesitar para capturar?' });
      return lines.concat(m.insights || m.lessons ? C.situation(view) : C.situation(view).filter(function (l) { return l.kind === 'aviso'; }));
    }
    if (!d) {
      if (m.lessons) return C.situation(view).concat([{ kind: 'consejo', text: 'Antes de elegir carta: ¿qué te conviene que haga la mesa después de tu jugada?' }]);
      return C.situation(view).filter(function (l) { return l.kind === 'aviso'; });
    }
    var opts = C.describeOptions(view, d.uid);
    if (!m.lessons) return [];
    var seen = {};
    if (d.captureId === undefined) {
      opts.forEach(function (o) { if (!seen[o.kind]) { seen[o.kind] = 1; var l = C.lesson(o.kind === 'bota' ? 'bota' : o.kind); if (l && lines.length < 2) lines.push(l); } });
      lines.push({ kind: 'dato', text: 'Compara las posibilidades. Aún no has decidido nada.' });
      return lines;
    }
    var cur = null;
    opts.forEach(function (o) { if (d.captureId === o.captureId) cur = o; });
    var key = cur ? (cur.kind === 'bota' ? 'bota' : cur.kind) : 'bota';
    lines.push(C.lesson(key));
    if (cur && cur.ladder.length) lines.push(C.lesson('escalera'));
    if (view.partnerId) lines.push(C.lesson('pareja'));
    return lines.filter(Boolean).slice(0, 3);
  }

  function renderCoachNow(st) {
    var lines = nowLines(st);
    $('coachNow').innerHTML = lines.length ? linesHtml(lines) : '<div class="cl dato"><small>Coach</small>Estoy aquí si me necesitas: pide una pista o usa «Pensar».</div>';
    $('nowTitle').textContent = cfg.exp === 'learn' ? 'Coach · ahora' : 'Coach';
    var brief = lines.length ? lines[0].text : '';
    $('drawerBrief').textContent = brief.length > 70 ? brief.slice(0, 68) + '…' : brief;
  }

  function evalFor(entry) {
    var key = S().hand + ':' + entry.n;
    if (!(key in ui.evalCache)) ui.evalCache[key] = C.evaluatePlay(entry);
    return ui.evalCache[key];
  }

  function renderFeedback() {
    var panel = $('panelFeedback');
    var m = M();
    var entry = lastHumanEntry();
    if (m.feedback === 'none' || !entry) { panel.hidden = true; return; }
    var ev = evalFor(entry);
    if (!ev) { panel.hidden = true; return; }
    panel.hidden = false;
    var full = m.feedback === 'full' || ui.moreEval;
    $('moreEvalBtn').hidden = m.feedback !== 'brief';
    $('moreEvalBtn').textContent = ui.moreEval ? 'Ocultar análisis' : 'Ver análisis';
    $('feedbackTitle').textContent = cfg.exp === 'learn' ? 'Paso 5 · Aprender: tu última jugada' : 'Tu última jugada';
    var lines = [{ kind: 'dato', text: entry.text }];
    var out = linesHtml(lines) + '<div class="verdict v-' + ev.verdict + '">' + esc(ev.headline) + '</div>';
    if (full) {
      out += linesHtml(ev.benefit.map(function (t) { return { kind: 'dato', text: t }; }));
      out += linesHtml(ev.risk);
      if (ev.alternatives.length) {
        out += '<div class="alts"><small>Otras opciones que podías considerar</small>' + ev.alternatives.map(function (a) {
          return '<div class="alt"><b>' + esc(a.label) + '</b> ' + esc(a.why) + '</div>';
        }).join('') + '</div>';
      }
      out += '<div class="eval-note">' + esc(ev.note) + '</div>';
    }
    $('coachFeedback').innerHTML = out;
  }

  function renderMemory(st) {
    var view = viewFor(st);
    var mem = C.memory(view);
    $('memoryGrid').innerHTML = mem.ranks.map(function (r) {
      var pips = '';
      for (var i = 0; i < 4; i++) pips += '<span class="pip' + (i < r.inHand ? ' mine' : (i < r.seen ? ' on' : '')) + '"></span>';
      return '<div class="mem' + (r.unseen === 0 ? ' full' : '') + (cfg.memoryHidden ? ' dim' : '') + '"><b>' + r.rank + '</b>' +
        '<div class="pips">' + pips + '</div><small>' + (r.unseen === 0 ? 'completo' : r.unseen + ' sin ver') + '</small></div>';
    }).join('');
    $('memoryToggle').textContent = cfg.memoryHidden ? 'Mostrar conteo' : 'Ocultar conteo';
    $('memoryLines').innerHTML = (M().insights && !cfg.memoryHidden)
      ? linesHtml(C.memoryInsights(view)) : '<div class="cl dato"><small>Conocido</small>' +
        (cfg.memoryHidden ? 'Conteo oculto: intenta recordar qué salió.' : 'Verde = tu mano · dorado = ya jugadas.') + '</div>';
    var s = S();
    $('historyCount').textContent = s.log.length + ' eventos';
    $('logList').innerHTML = s.log.slice(-40).reverse().map(function (l) {
      return '<div class="log-item k-' + l.kind + '">' + esc(l.text) + '</div>';
    }).join('') || '<div class="log-item">Aún no hay jugadas.</div>';
    $('tabMemory').hidden = ui.tab !== 'memory';
    $('tabHistory').hidden = ui.tab !== 'history';
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === ui.tab); });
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
    if (cfg.skip) { ui.bannerQueue = []; return; }
    pumpBanners();
  }

  function reasonText(r) {
    return { ronda4: 'ronda de cuatro cartas iguales', castigo: 'castigo de ronda', caida: 'una caída', carton: 'el cartón', limpia: 'una limpia', ronda: 'una ronda' }[r] || r;
  }

  function renderEnd(st) {
    var s = S();
    var fin = st.phase === 'finished';
    $('endCard').hidden = !fin;
    $('handDock').hidden = fin;
    if (!fin) return;
    var won = s.winner.team === 'A';
    var counts = { buena: 0, razonable: 0, mejorable: 0 };
    s.timeline.filter(function (e) { return e.human && e.viewBefore; }).forEach(function (e) { var ev = evalFor(e); if (ev) counts[ev.verdict]++; });
    var hands = s.handResults.map(function (h) { return 'mano ' + h.hand + ': ' + h.cards.A + '–' + h.cards.B + ' cartas (+' + h.carton.A + ' / +' + h.carton.B + ')'; }).join(' · ');
    $('endCard').innerHTML =
      '<h2>' + (won ? '¡Ganaste la partida!' : 'Perdiste esta partida') + '</h2>' +
      '<p>' + esc(game.teamName(s.winner.team)) + ' gana por ' + reasonText(s.winner.reason) + ' con ' + s.winner.points + ' puntos (' + s.scores.A + '–' + s.scores.B + ' · ' + s.hand + ' manos).</p>' +
      (cfg.exp !== 'real' ? '<p class="muted">Tus decisiones, con la información que tenías: ' + counts.buena + ' sólidas · ' + counts.razonable + ' razonables · ' + counts.mejorable + ' con mejor alternativa. No es un castigo: es una guía para revisar.</p>' : '') +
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
    if (n !== ui.lastLen) { ui.lastLen = n; ui.reflectTopic = null; ui.thinkOpen = false; ui.hint = null; ui.hintLevel = 0; ui.moreEval = false; }
    var d = flow.getDraft();
    var key = d ? d.uid + '|' + d.captureId : '';
    if (key !== ui.draftKey) { ui.draftKey = key; ui.reflectTopic = null; if (!d) { ui.hint = null; ui.hintLevel = 0; } }
  }

  function renderSetup() {
    $('setupSummary').textContent = M().label + ' · ' + (cfg.mode === '1v1' ? '1 vs 1' : (cfg.partner === 'human' ? '2 vs 2 con persona' : '2 vs 2')) +
      ' · IA ' + LEVEL_NAME[cfg.level] + ' · ritmo ' + SPEED_NAME[flow.getSpeed()];
    $('expDesc').textContent = M().desc;
    $('partnerGroup').hidden = cfg.mode !== '2v2';
    var groups = { exp: cfg.exp, mode: cfg.mode, partner: cfg.partner, level: cfg.level };
    Object.keys(groups).forEach(function (k) {
      Array.prototype.forEach.call($(k + 'Seg').querySelectorAll('button'), function (b) {
        b.classList.toggle('on', b.getAttribute('data-' + k) === groups[k]);
        if (k === 'level') {
          var ok = M().levels.indexOf(b.getAttribute('data-level')) >= 0;
          b.disabled = !ok;
          b.title = ok ? '' : 'En Aprender la IA es básica o media';
        }
      });
    });
    document.body.classList.toggle('no-anim', cfg.skip);
    document.body.classList.toggle('exp-' + cfg.exp, true);
    ['learn', 'practice', 'real'].forEach(function (k) { if (k !== cfg.exp) document.body.classList.remove('exp-' + k); });
  }

  function render() {
    if (!game || !flow) return;
    var st = flow.status();
    syncUiState();
    renderSetup();
    renderScore();
    renderSeats(st);
    renderTable(st);
    renderFlowBar(st);
    renderStepper(st);
    renderHand(st);
    renderActions(st);
    renderCoachNow(st);
    renderFeedback();
    renderMemory(st);
    renderEnd(st);
    manageHandoff(st);
    var last = S().timeline[S().timeline.length - 1];
    ui.animatedEntry = last ? last.n : 0;
    processEvents();
  }

  /* --------------------------------- partidas --------------------------------- */
  function newGame(seed) {
    var m = M();
    ui.lastLen = -1; ui.draftKey = ''; ui.reflectTopic = null; ui.hint = null; ui.hintLevel = 0; ui.moreEval = false;
    ui.bannerQueue = []; ui.bannerBusy = false; ui.evalCache = {}; ui.seenLog = 0; ui.prevScores = { A: 0, B: 0 }; ui.animatedEntry = 0;
    $('banner').innerHTML = '';
    game = G.create({
      mode: cfg.mode, partner: cfg.partner, level: cfg.level,
      seed: seed === undefined ? (Date.now() % 1000000000) : seed
    });
    if (!flow) {
      flow = F.create({
        game: game, speed: cfg.speed, holdAfterHuman: m.hold, handoff: twoHumans(),
        schedule: function (fn, ms) { return setTimeout(fn, ms); },
        cancel: function (h) { clearTimeout(h); },
        onChange: function () { render(); }
      });
    } else {
      flow.setGame(game, { speed: cfg.speed, holdAfterHuman: m.hold, handoff: twoHumans() });
    }
    render();
  }

  function confirmRestart() {
    if (!game || S().phase !== 'playing' || S().timeline.length < 3) return true;
    return window.confirm('¿Empezar una nueva partida? Se pierde la partida en curso.');
  }

  /* ----------------------------------- eventos ----------------------------------- */
  function bind() {
    $('expSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-exp]');
      if (!b || b.getAttribute('data-exp') === cfg.exp) return;
      if (!confirmRestart()) return;
      cfg.exp = b.getAttribute('data-exp');
      cfg.speed = MODES[cfg.exp].speed;
      cfg.level = MODES[cfg.exp].level;
      newGame();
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
      if (!confirmRestart()) return;
      cfg.level = b.getAttribute('data-level');
      newGame();
    });
    // El ritmo solo decide cuándo juega la IA: nunca toca el turno humano.
    $('speedSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-speed]');
      if (!b) return;
      cfg.speed = b.getAttribute('data-speed');
      flow.setSpeed(cfg.speed);
      render();
    });
    $('advanceBtn').addEventListener('click', function () { flow.advance(); });
    $('newBtn').addEventListener('click', function () { if (confirmRestart()) newGame(); });
    $('undoBtn').addEventListener('click', function () { if (flow.undo()) { ui.seenLog = S().log.length; ui.prevScores = { A: S().scores.A, B: S().scores.B }; ui.bannerQueue = []; render(); } });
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
      else if (act === 'topic') ui.reflectTopic = ui.reflectTopic === b.getAttribute('data-topic') ? null : b.getAttribute('data-topic');
      else if (act === 'think') ui.thinkOpen = true;
      else if (act === 'hint') {
        var st = flow.status();
        if (ui.hintLevel >= 2) { ui.hint = null; ui.hintLevel = 0; }
        else { ui.hintLevel++; ui.hint = C.hint(game.buildView(handOwner(st)), ui.hintLevel); }
      }
      render();
    });
    $('endCard').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.getAttribute('data-act') === 'new') newGame();
      else { ui.tab = 'history'; render(); }
    });
    $('moreEvalBtn').addEventListener('click', function () { ui.moreEval = !ui.moreEval; renderFeedback(); });
    $('memoryToggle').addEventListener('click', function () { cfg.memoryHidden = !cfg.memoryHidden; render(); });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.addEventListener('click', function () { ui.tab = b.getAttribute('data-tab'); render(); });
    });
    $('revealBtn').addEventListener('click', function () { flow.reveal(); });
    $('helpBtn').addEventListener('click', function () { $('helpOverlay').classList.add('show'); });
    $('closeHelpBtn').addEventListener('click', function () { $('helpOverlay').classList.remove('show'); });
    $('drawerHandle').addEventListener('click', function () {
      var open = $('coach').classList.toggle('open');
      $('drawerHandle').setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $('coachBtn').addEventListener('click', function () {
      if (narrow()) { $('drawerHandle').click(); return; }
      var off = document.body.classList.toggle('coach-off');
      $('coachBtn').setAttribute('aria-expanded', off ? 'false' : 'true');
    });
  }

  bind();
  newGame();

  // Solo lectura/diagnóstico: no existe ningún método que juegue por la persona.
  window.Trainer40 = {
    cfg: cfg,
    getGame: function () { return game; },
    getFlow: function () { return flow; },
    newGame: newGame,
    render: render
  };
})();
