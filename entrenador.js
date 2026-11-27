(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var RANKS = CARD_RANKS.map(function (r) { return r.id; });
  var SPEEDS = { paused: 0, slow: 1400, normal: 800, fast: 250 };

  var speed = 'normal';
  var mode = 'solo';
  var skipAnimations = false;
  var presentationPaused = false;
  var displayIndex = 0;
  var timer = null;
  var selectedUid = null;
  var memoryHidden = false;
  var summaryShown = false;

  function state() { return Sim40.getState(); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function label(id) { var r = CARD_RANKS.find(function (x) { return x.id === id; }); return r ? r.label : id; }
  function isFace(id) { var r = CARD_RANKS.find(function (x) { return x.id === id; }); return !!(r && r.isFace); }

  function timeline() { var s = state(); return s ? (s.timeline || []) : []; }
  function caughtUp() { var s = state(); return !!s && displayIndex >= timeline().length; }

  function displayState() {
    var s = state();
    if (!s) return null;
    if (displayIndex <= 0) return s.initialSnapshot || s;
    var entry = timeline()[displayIndex - 1];
    return entry ? entry.snap : s;
  }

  function currentActor(st) {
    if (!st || !st.players) return null;
    return st.players[st.turn] || null;
  }

  function humanViewer(st) {
    var a = currentActor(st);
    return a && a.human ? a.id : 'yo';
  }

  function isHumanId(id) { return id === 'yo' || id === 'compa'; }

  function cardHtml(rank, classes) {
    return '<div class="card ' + (classes || '') + (isFace(rank) ? ' face' : '') + '">' +
      '<div class="rank">' + rank + '</div>' +
      '<div class="rank-name">' + label(rank) + '</div>' +
      '</div>';
  }

  function handCards(st, playerId) {
    return st.cards.filter(function (c) {
      return c.location === Sim40.LOC.HAND && (!playerId || c.owner === playerId);
    });
  }

  function capturedCards(st, playerId) {
    return st.cards.filter(function (c) {
      return c.location === Sim40.LOC.CAPTURED && (!playerId || c.owner === playerId);
    });
  }

  function renderPlayers(st, entry) {
    var order = { 1: 'seat1', 2: 'seat2', 3: 'seat3', 4: 'seat4' };
    st.players.forEach(function (p) {
      var host = $(order[p.seat]);
      if (!host) return;
      var hand = handCards(st, p.id).length;
      var caps = capturedCards(st, p.id);
      var active = currentActor(st) && currentActor(st).id === p.id;
      var fresh = entry && entry.actorId === p.id ? entry.capturedUids : [];
      var backs = '';
      for (var i = 0; i < Math.min(5, hand); i++) backs += '<div class="card-back"></div>';
      var chips = caps.map(function (c) {
        return '<div class="cap-chip' + (fresh.indexOf(c.uid) >= 0 ? ' fresh' : '') + '">' + c.rank + '</div>';
      }).join('');
      host.innerHTML =
        '<div class="player' + (active ? ' active' : '') + (p.id === 'yo' ? ' you' : '') + '">' +
          '<div class="player-head">' +
            '<span class="player-name">' + p.name + '</span>' +
            '<span class="player-team">' + (p.human ? 'HUMANO' : 'PC') + ' · Eq ' + p.team + '</span>' +
          '</div>' +
          '<div class="player-meta">' +
            '<span>mano <b>' + hand + '</b></span>' +
            '<span>capturas <b>' + caps.length + '</b></span>' +
          '</div>' +
          '<div class="card-backs">' + backs + '</div>' +
          '<div class="captures">' + (chips || '<span style="font-size:10px;color:var(--muted)">sin capturas</span>') + '</div>' +
        '</div>';
    });
  }

  function renderTable(st, entry) {
    var host = $('tableCards');
    if (!host) return;
    var cards = st.table.map(function (uid) {
      var c = st.cards.find(function (x) { return x.uid === uid; });
      return c ? { uid: c.uid, rank: c.rank } : null;
    }).filter(Boolean);

    var html = cards.map(function (c) {
      var cls = entry && entry.playedUid === c.uid && !entry.capturedUids.length ? 'played' : '';
      return cardHtml(c.rank, cls);
    }).join('');

    if (!html) html = '<div class="table-empty">Mesa vacía</div>';

    if (entry && entry.capturedUids.length) {
      var actor = st.players.find(function (p) { return p.id === entry.actorId; });
      var fly = { 1: '0,120px', 2: '170px,0', 3: '0,-120px', 4: '-170px,0' }[actor ? actor.seat : 1];
      var parts = fly.split(',');
      var ranks = entry.capturedUids.map(function (u) {
        var c = st.cards.find(function (x) { return x.uid === u; });
        return c ? c.rank : '?';
      });
      html += '<div class="capture-strip" style="--fly-x:' + parts[0] + ';--fly-y:' + parts[1] + '">' +
        '<span>' + entry.actor + ' se lleva →</span>' +
        ranks.map(function (r) { return '<b>' + r + '</b>'; }).join('') + '</div>';
    }
    if (skipAnimations) document.body.classList.add('no-anim');
    else document.body.classList.remove('no-anim');

    host.innerHTML = html;
    $('tableCount').textContent = st.table.length + (st.table.length === 1 ? ' carta' : ' cartas');
    $('phaseLabel').textContent = 'Fase ' + st.phase + ' · reparto ' + st.repacks;
    $('deckLabel').textContent = 'Mazo ' + st.deck.length;
  }

  function rankListFromTable(tableCards) {
    return (tableCards || []).map(function (c) { return { uid: c.uid, rank: c.rank }; });
  }

  function missedOptions(entry) {
    if (!entry || !isHumanId(entry.actorId) || !entry.handCardsBefore) return [];
    var table = rankListFromTable(entry.tableBeforeCards);
    var playedOpts = Sim40.detectCaptures(entry.rank, table);
    if (playedOpts.length) return [];
    return entry.handCardsBefore.filter(function (c) {
      return c.uid !== entry.playedUid && Sim40.detectCaptures(c.rank, table).length > 0;
    });
  }

  function renderExplain(st, entry) {
    var host = $('explain');
    if (!entry) {
      host.innerHTML =
        '<div class="explain-icon">i</div><div><div class="explain-title">Observa una jugada a la vez</div>' +
        '<div class="explain-text">La explicación aparecerá aquí: quién jugó, qué carta, qué capturó y por qué.</div></div>';
      return;
    }
    var title = entry.actor + ' jugó un ' + entry.rank;
    var text;
    if (entry.capturedUids.length) {
      var ranks = entry.capturedUids.map(function (u) {
        var c = st.cards.find(function (x) { return x.uid === u; });
        return c ? c.rank : '?';
      });
      var reason = entry.chosen && entry.chosen.type === 'escalera'
        ? 'secuencia completa y sin saltos que empieza en ' + entry.rank
        : 'coincidencia con una carta del mismo valor';
      text = 'Capturó ' + ranks.length + ' carta(s): ' + ranks.join(' · ') + '. Motivo: ' + reason + '.';
    } else {
      text = 'No se produjo captura. La carta permanece en la mesa.';
    }

    var detail = '';
    if (isHumanId(entry.actorId) && entry.alternatives.length) {
      detail = 'Opciones detectadas antes de jugar: ' + entry.alternatives.map(function (o) {
        return o.type + ' (' + o.size + ')';
      }).join(', ') + '. El motor eligió ' + (entry.chosen ? entry.chosen.type : 'ninguna') + '.';
    }
    var missed = missedOptions(entry);
    if (missed.length) {
      detail += (detail ? ' ' : '') + 'Otra carta tuya (' + missed.map(function (c) { return c.rank; }).join(', ') +
        ') también podía capturar. La decisión no se califica por el resultado posterior.';
    }
    if (entry.phaseAfter !== entry.phaseBefore) {
      detail += (detail ? ' ' : '') + 'Cambio de fase: ahora es reparto ' + entry.repacksAfter + '.';
    }

    host.innerHTML =
      '<div class="explain-icon">' + (entry.capturedUids.length ? '✓' : '→') + '</div>' +
      '<div><div class="explain-title">' + title + '</div><div class="explain-text">' + text + '</div></div>' +
      (detail ? '<div class="explain-detail">' + detail + '</div>' : '');
  }

  function renderTurn(st) {
    var actor = currentActor(st);
    $('turnPill').innerHTML = '<span class="dot"></span>' + (actor ? actor.name : '—');
    $('myHandCount').textContent = handCards(st, 'yo').length;
    $('myCaptureCount').textContent = capturedCards(st, 'yo').length;
    $('dealLabel').textContent = st.repacks + ' / 2';
    $('gameStatus').textContent = st.finished ? 'Completada' : (caughtUp() ? 'En juego' : 'Reproduciendo');
  }

  function visibleKnowledge(st, viewerId) {
    var who = viewerId || 'yo';
    var known = [];
    handCards(st, who).forEach(function (c) { known.push({ uid: c.uid, rank: c.rank, source: 'mano' }); });
    st.table.forEach(function (uid) {
      var c = st.cards.find(function (x) { return x.uid === uid; });
      if (c) known.push({ uid: c.uid, rank: c.rank, source: 'mesa' });
    });
    capturedCards(st).forEach(function (c) { known.push({ uid: c.uid, rank: c.rank, source: 'captura' }); });
    return known;
  }

  function renderMemory(st, viewerId) {
    var known = visibleKnowledge(st, viewerId);
    var counts = {};
    RANKS.forEach(function (r) { counts[r] = 0; });
    known.forEach(function (c) { if (counts[c.rank] < 4) counts[c.rank]++; });
    $('memoryGrid').innerHTML = RANKS.map(function (r) {
      var full = counts[r] >= 4 ? ' full' : '';
      return '<div class="mem' + full + (memoryHidden ? ' dim' : '') + '"><b>' + r + '</b><small>' +
        (4 - counts[r]) + ' libres</small></div>';
    }).join('');
    $('memoryToggle').textContent = memoryHidden ? 'Mostrar conteo' : 'Ocultar conteo';
  }

  function renderHistory() {
    var tl = timeline().slice(0, displayIndex).reverse().slice(0, 8);
    $('historyCount').textContent = displayIndex + ' / ' + timeline().length;
    $('logList').innerHTML = tl.map(function (e, i) {
      return '<div class="log-item' + (i === 0 ? ' current' : '') + '"><b>' + e.actor + '</b> ' +
        e.rank + (e.capturedUids.length ? ' · captura ' + e.capturedUids.length : ' · sin captura') + '</div>';
    }).join('') || '<div class="log-item">Aún no hay jugadas.</div>';
  }

  function nextPlayerId(st, fromId) {
    var i = st.players.findIndex(function (p) { return p.id === fromId; });
    return st.players[(i + 1) % st.players.length].id;
  }

  function probabilityFor(st, rank, viewerId) {
    var who = viewerId || 'yo';
    var known = visibleKnowledge(st, who);
    var counts = {};
    RANKS.forEach(function (r) { counts[r] = 0; });
    known.forEach(function (c) { if (counts[c.rank] < 4) counts[c.rank]++; });
    var pool = Math.max(0, 40 - known.length);
    var same = Math.max(0, 4 - counts[rank]);
    var nextId = nextPlayerId(st, who);
    var next = st.players.find(function (p) { return p.id === nextId; });
    var n = handCards(st, nextId).length;
    var p = typeof calcAtLeastOneProb === 'function' ? calcAtLeastOneProb(pool, same, n) : 0;
    return { prob: p, name: next ? next.name : 'rival' };
  }

  function renderHand(st, entry) {
    var actor = currentActor(st);
    var ready = caughtUp() && actor && actor.human && !st.finished;
    var host = $('handCards');
    var mine = handCards(st, actor && actor.human ? actor.id : 'yo');

    if (!ready) {
      host.innerHTML = '<div class="table-empty" style="padding:20px">' +
        (st.finished ? 'Partida completada.' : caughtUp() ? 'Esperando el turno de ' + (actor ? actor.name : '—') : 'Observando jugadas…') +
        '</div>';
      $('handStatus').textContent = caughtUp() ? 'Aún no es tu turno.' : 'Reproduciendo acciones pendientes.';
      $('cardAnalysis').textContent = 'Podrás analizar tus cartas cuando llegue tu turno.';
      selectedUid = null;
      $('playBtn').disabled = true;
      $('clearSelectBtn').disabled = true;
      manageHandoff(actor, false);
      return;
    }

    manageHandoff(actor, true);
    if (!mine.some(function (c) { return c.uid === selectedUid; })) selectedUid = null;

    host.innerHTML = mine.map(function (c) {
      return '<button class="card' + (selectedUid === c.uid ? ' selected' : '') + (isFace(c.rank) ? ' face' : '') +
        '" data-uid="' + c.uid + '">' +
        '<span class="rank">' + c.rank + '</span><span class="rank-name">' + label(c.rank) + '</span></button>';
    }).join('');

    Array.prototype.forEach.call(host.querySelectorAll('.card'), function (btn) {
      btn.addEventListener('click', function () {
        selectedUid = btn.getAttribute('data-uid');
        renderHand(displayState(), timeline()[displayIndex - 1]);
      });
    });

    $('handStatus').textContent = 'Tu turno: selecciona una carta.';
    $('playBtn').disabled = !selectedUid;
    $('clearSelectBtn').disabled = !selectedUid;

    if (!selectedUid) {
      $('cardAnalysis').textContent = 'Selecciona una carta para ver capturas y riesgos.';
      return;
    }

    var card = mine.find(function (c) { return c.uid === selectedUid; });
    var table = st.table.map(function (uid) {
      var c = st.cards.find(function (x) { return x.uid === uid; });
      return c ? { uid: c.uid, rank: c.rank } : null;
    }).filter(Boolean);
    var opts = Sim40.detectCaptures(card.rank, table);
    var prob = probabilityFor(st, card.rank, actor.id);
    var text = '<b>' + card.rank + ':</b> ';
    if (opts.length) {
      text += opts.map(function (o) { return 'captura por ' + o.type + ' (' + o.size + ')'; }).join(' · ') + '.';
    } else {
      text += 'sin captura: la carta irá a la mesa.';
    }
    text += '<br>Estimación: <b>' + prob.prob.toFixed(1) + '%</b> de que ' + prob.name +
      ' tenga otra ' + card.rank + ' (supuesto uniforme).';
    $('cardAnalysis').innerHTML = text;
  }

  function manageHandoff(actor, ready) {
    var overlay = $('handoffOverlay');
    var need = !!(actor && actor.human && Sim40.getHandoffFor() !== actor.id && ready);
    if (need) {
      $('handoffName').textContent = actor.name;
      overlay.classList.add('show');
    } else {
      overlay.classList.remove('show');
    }
  }

  function renderToolbar() {
    var s = state();
    var has = !!s;
    $('startBtn').textContent = has ? 'Nueva partida' : 'Iniciar partida';
    $('undoBtn').disabled = !has || !caughtUp();
    $('resetBtn').disabled = !has;
    $('playPauseBtn').disabled = !has;
    $('playPauseBtn').textContent = presentationPaused ? 'Reanudar' : 'Pausa';
    var pending = has ? timeline().length - displayIndex : 0;
    $('stepBtn').disabled = !has || pending <= 0;
    $('stepBtn').textContent = pending > 0 ? 'Avanzar → (' + pending + ')' : 'Avanzar →';
  }

  function renderSummary(st) {
    if (!st.finished || !caughtUp() || summaryShown) return;
    summaryShown = true;
    var tl = timeline();
    var capsBy = st.players.map(function (p) {
      return p.name + ': ' + capturedCards(st, p.id).length;
    }).join(' · ');
    var humanCaptures = st.players.filter(function (p) { return p.human; }).reduce(function (sum, p) {
      return sum + capturedCards(st, p.id).length;
    }, 0);
    $('summaryIntro').textContent = 'Se completaron los repartos implementados. No hay puntaje oficial: el resumen muestra solo datos verificables del historial.';
    $('summaryGrid').innerHTML =
      '<div class="summary-cell">Acciones<b>' + tl.length + '</b></div>' +
      '<div class="summary-cell">Capturas humanas<b>' + humanCaptures + '</b></div>' +
      '<div class="summary-cell">Cartas vistas<b>' + visibleKnowledge(st, 'yo').length + ' / 40</b></div>' +
      '<div class="summary-cell">Repartos<b>' + st.repacks + '</b></div>';

    var lines = [];
    tl.filter(function (e) { return isHumanId(e.actorId); }).forEach(function (e) {
      if (missedOptions(e).length) {
        lines.push(e.actor + ' jugó ' + e.rank + ' sin captura aunque ' + missedOptions(e).map(function (c) { return c.rank; }).join(', ') + ' podía capturar.');
      }
    });
    $('summaryDecisions').innerHTML =
      '<p>Capturas por jugador: ' + capsBy + '.</p>' +
      (lines.length ? '<p>' + lines.join('<br>') + '</p>' : '<p>No se detectaron oportunidades de captura desaprovechadas en tus jugadas.</p>') +
      '<p>Una decisión no se califica por un resultado posterior desfavorable: solo se muestra la información disponible en ese turno.</p>';
    $('summaryOverlay').classList.add('show');
  }

  function renderAll() {
    var st = displayState();
    if (!st) {
      $('tableCards').innerHTML = '<div class="table-empty">Pulsa Iniciar partida para repartir.</div>';
      $('tableCount').textContent = '0 cartas';
      $('phaseLabel').textContent = 'Esperando partida';
      $('deckLabel').textContent = 'Mazo —';
      $('turnPill').innerHTML = '<span class="dot"></span>—';
      $('myHandCount').textContent = '—';
      $('myCaptureCount').textContent = '—';
      $('dealLabel').textContent = '—';
      $('gameStatus').textContent = 'Sin iniciar';
      $('seat1').innerHTML = ''; $('seat2').innerHTML = ''; $('seat3').innerHTML = ''; $('seat4').innerHTML = '';
      $('handCards').innerHTML = '';
      $('handStatus').textContent = 'La mano aparecerá aquí.';
      $('cardAnalysis').textContent = 'Selecciona una carta para analizar la jugada.';
      $('logList').innerHTML = '<div class="log-item">Aún no hay jugadas.</div>';
      $('memoryGrid').innerHTML = '';
      $('historyCount').textContent = '0 / 0';
      manageHandoff(null, false);
      renderToolbar();
      return;
    }
    var entry = displayIndex > 0 ? timeline()[displayIndex - 1] : null;
    renderPlayers(st, entry);
    renderTable(st, entry);
    renderExplain(st, entry);
    renderTurn(st);
    renderMemory(st, humanViewer(st));
    renderHistory();
    renderHand(st, entry);
    renderToolbar();
    renderSummary(st);
  }

  function clearTimer() {
    if (timer) { clearTimeout(timer); timer = null; }
  }

  function advanceOne() {
    clearTimer();
    if (displayIndex >= timeline().length) return;
    displayIndex++;
    renderAll();
    scheduleNext();
  }

  function scheduleNext() {
    clearTimer();
    if (!state() || speed === 'paused' || presentationPaused) return;
    if (displayIndex >= timeline().length) return;
    var delay = skipAnimations ? 60 : SPEEDS[speed];
    timer = setTimeout(advanceOne, delay);
  }

  function setSpeed(next) {
    speed = SPEEDS[next] !== undefined ? next : 'normal';
    Array.prototype.forEach.call($('speedSegment').querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-speed') === speed);
    });
    scheduleNext();
  }

  function setMode(next) {
    mode = next === 'team' ? 'team' : 'solo';
    Array.prototype.forEach.call($('modeSegment').querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-mode') === mode);
    });
    Sim40.setMode(mode);
    clearTimer();
    displayIndex = 0;
    selectedUid = null;
    summaryShown = false;
    renderAll();
  }

  function bind() {
    $('modeSegment').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-mode]');
      if (b) setMode(b.getAttribute('data-mode'));
    });
    $('speedSegment').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-speed]');
      if (b) setSpeed(b.getAttribute('data-speed'));
    });
    $('startBtn').addEventListener('click', function () {
      Sim40.start(Date.now() % 1000000000);
      clearTimer();
      displayIndex = 0;
      selectedUid = null;
      summaryShown = false;
      renderAll();
      scheduleNext();
    });
    $('playPauseBtn').addEventListener('click', function () {
      presentationPaused = !presentationPaused;
      if (presentationPaused) clearTimer(); else scheduleNext();
      renderAll();
    });
    $('stepBtn').addEventListener('click', advanceOne);
    $('undoBtn').addEventListener('click', function () {
      Sim40.undo();
      clearTimer();
      displayIndex = timeline().length;
      selectedUid = null;
      summaryShown = false;
      renderAll();
      scheduleNext();
    });
    $('resetBtn').addEventListener('click', function () {
      Sim40.reset();
      clearTimer();
      displayIndex = 0;
      selectedUid = null;
      summaryShown = false;
      renderAll();
    });
    $('skipAnim').addEventListener('change', function (e) {
      skipAnimations = !!e.target.checked;
      renderAll();
      scheduleNext();
    });
    $('clearSelectBtn').addEventListener('click', function () {
      selectedUid = null;
      renderHand(displayState(), timeline()[displayIndex - 1]);
    });
    $('playBtn').addEventListener('click', function () {
      if (!selectedUid || !caughtUp()) return;
      var ok = Sim40.playCard(selectedUid);
      if (ok) {
        selectedUid = null;
        renderAll();
        scheduleNext();
      }
    });
    $('revealHandBtn').addEventListener('click', function () {
      Sim40.revealHand();
      renderAll();
    });
    $('memoryToggle').addEventListener('click', function () {
      memoryHidden = !memoryHidden;
      renderMemory(displayState(), humanViewer(displayState()));
    });
    $('helpBtn').addEventListener('click', function () { $('helpOverlay').classList.add('show'); });
    $('closeHelpBtn').addEventListener('click', function () { $('helpOverlay').classList.remove('show'); });
    $('closeSummaryBtn').addEventListener('click', function () { $('summaryOverlay').classList.remove('show'); });
    window.addEventListener('sim40:change', function () {
      renderAll();
      scheduleNext();
    });
  }

  Sim40.setAiDelay(60);
  bind();
  renderAll();

  window.Trainer40 = {
    setSpeed: setSpeed,
    advanceOne: advanceOne,
    getDisplayIndex: function () { return displayIndex; },
    render: renderAll
  };
})();
