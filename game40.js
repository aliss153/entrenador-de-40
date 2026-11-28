/**
 * game40.js — estado de la partida del 40 ecuatoriano.
 *
 * Aquí viven: repartos, turnos, rondas, puntaje, victoria, timeline, undo y
 * vistas sin información oculta (buildView). Las REGLAS de captura/puntos
 * están en rules40.js; este módulo solo orquesta el estado.
 *
 * No usa temporizadores: la interfaz (o un bucle de pruebas) decide cuándo
 * juega la IA (game.aiMove()). Todo el estado S es JSON-serializable.
 *
 * Uso mínimo:
 *   var g = Game40.create({mode:'1v1', seed:7});
 *   g.play({uid:'7-1', captureId:null, ladder:0});
 *   g.aiMove();
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  root.Game40 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  function dep(name, file) {
    if (root[name]) return root[name];
    if (typeof require === 'function') return require(file);
    throw new Error('Falta la dependencia ' + name);
  }
  var R = dep('Rules40', './rules40.js');
  var Prob = dep('Prob40', './prob40.js');
  function getAI() { return dep('AI40', './ai40.js'); }

  var LOC = { DECK: 'DECK', HAND: 'HAND', TABLE: 'TABLE', CAPTURED: 'CAPTURED' };
  var HAND_SIZE = 5;
  var UNDO_LIMIT = 300;

  var CARD_INDEX = {};
  R.buildDeck().forEach(function (c, i) { CARD_INDEX[c.uid] = i; });

  /* ------------------------------------------------------------------ *
   * Jugadores y asientos
   * El orden del arreglo ES el orden de turnos: siempre hacia la derecha.
   * Vista desde arriba: abajo → derecha → arriba → izquierda.
   * ------------------------------------------------------------------ */
  function makePlayers(mode, opts) {
    var humans = opts.humans;
    if (!humans) humans = (mode === '2v2' && opts.partner === 'human') ? ['yo', 'compa'] : ['yo'];
    var levels = opts.levels || {};
    var seats = mode === '2v2'
      ? [['yo', 'YO', 'A', 'bottom'], ['rival1', 'RIVAL 1', 'B', 'right'], ['compa', 'MI COMPA', 'A', 'top'], ['rival2', 'RIVAL 2', 'B', 'left']]
      : [['yo', 'YO', 'A', 'bottom'], ['rival', 'RIVAL', 'B', 'top']];
    return seats.map(function (s) {
      var human = humans.indexOf(s[0]) >= 0;
      var level = levels[s[0]];
      if (!level) {
        level = (s[2] === 'A' ? (opts.partnerLevel || opts.level) : opts.level) || 'medium';
      }
      return { id: s[0], name: s[1], team: s[2], seat: s[3], human: human, ai: human ? null : level };
    });
  }

  function create(opts) {
    opts = opts || {};
    var mode = opts.mode === '2v2' ? '2v2' : '1v1';
    var seed = opts.seed === undefined ? 20241127 : (opts.seed | 0);
    var undoEnabled = opts.undo !== false;
    var pauseBetweenHands = !!opts.pauseBetweenHands;
    var undoStack = [];

    var S = {
      version: 2, mode: mode, seed: seed, rng: seed,
      players: makePlayers(mode, opts),
      cards: R.buildDeck().map(function (c) { return { uid: c.uid, rank: c.rank, location: LOC.DECK, owner: null }; }),
      deck: [], table: [],
      hand: 0, deal: 0, dealsPerHand: mode === '2v2' ? 2 : 4,
      dealer: -1, turn: 0,
      scores: { A: (opts.startScores && opts.startScores.A) | 0, B: (opts.startScores && opts.startScores.B) | 0 },
      lastThrown: null, forcedRank: {}, castigoWatch: null, rondas: [],
      phase: 'idle', winner: null,
      log: [], timeline: [], handResults: []
    };

    /* ----------------------------- utilidades ----------------------------- */
    function cardOf(uid) { return S.cards[CARD_INDEX[uid]]; }
    function pIndex(pid) {
      for (var i = 0; i < S.players.length; i++) if (S.players[i].id === pid) return i;
      return -1;
    }
    function pOf(pid) { return S.players[pIndex(pid)]; }
    function teamOf(pid) { return pOf(pid).team; }
    function teamName(team) {
      if (S.mode === '2v2') return team === 'A' ? 'Tu equipo' : 'Rivales';
      return team === 'A' ? 'Tú' : 'Rival';
    }
    function handOf(pid) {
      return S.cards.filter(function (c) { return c.location === LOC.HAND && c.owner === pid; })
        .sort(function (a, b) { return R.ORDER[a.rank] - R.ORDER[b.rank] || a.uid.localeCompare(b.uid); })
        .map(function (c) { return { uid: c.uid, rank: c.rank }; });
    }
    function tableEntries() {
      return S.table.map(function (u) { return { uid: u, rank: cardOf(u).rank }; });
    }
    function log(kind, text, extra) {
      var e = { n: S.log.length + 1, hand: S.hand, deal: S.deal, kind: kind, text: text };
      if (extra) for (var k in extra) e[k] = extra[k];
      S.log.push(e);
      return e;
    }
    function lab(rank) { return R.label(rank); }

    /* ------------------------------ manos/repartos ------------------------------ */
    function win(team, reason) {
      S.phase = 'finished';
      S.winner = { team: team, reason: reason, points: S.scores[team] };
      var motivo = {
        ronda4: 'ronda de cuatro cartas iguales', castigo: 'castigo de ronda', caida: 'caída',
        puntos: 'puntos', carton: 'cartón', limpia: 'limpia', ronda: 'ronda'
      }[reason] || reason;
      log('victoria', '¡VICTORIA! ' + teamName(team) + ' gana por ' + motivo + ' con ' + S.scores[team] + ' puntos.', { team: team, reason: reason });
    }

    function award(team, pts, kind, text, extra) {
      var res = R.addPoints(S.scores[team], pts, kind);
      S.scores[team] = res.score;
      var e = { team: team, points: res.applied, scoreAfter: res.score, ignored: res.ignored };
      if (extra) for (var k in extra) e[k] = extra[k];
      if (res.ignored) text += ' (regla de 38: no suma; solo una caída puede ganar)';
      log(kind, text, e);
      if (res.won) win(team, kind === 'carton' ? 'carton' : kind);
      return res;
    }

    function announceRondas() {
      var n = S.players.length;
      var found = [];
      for (var k = 0; k < n; k++) {
        var p = S.players[(S.dealer + 1 + k) % n];
        var r = R.detectRonda(handOf(p.id).map(function (c) { return c.rank; }));
        if (r) found.push({ p: p, r: r });
      }
      var four = null;
      found.forEach(function (f) { if (!four && f.r.count >= 4) four = f; });
      if (four) {
        log('ronda', '¡RONDA DE CUATRO! ' + four.p.name + ' recibió las cuatro cartas ' + lab(four.r.rank) + ': victoria automática.', { team: four.p.team, playerId: four.p.id, rank: four.r.rank, points: 0 });
        win(four.p.team, 'ronda4');
        return;
      }
      found.forEach(function (f) {
        if (S.phase !== 'playing') return;
        S.rondas.push({ hand: S.hand, deal: S.deal, playerId: f.p.id, team: f.p.team, rank: f.r.rank, holdsRemaining: 3, status: 'activa' });
        S.forcedRank[f.p.id] = f.r.rank;
        award(f.p.team, 2, 'ronda',
          '¡RONDA! ' + f.p.name + ' anuncia ronda de ' + lab(f.r.rank) + ': +2 para ' + teamName(f.p.team) + '. Deberá jugar un ' + lab(f.r.rank) + ' en su primer turno.',
          { playerId: f.p.id, rank: f.r.rank });
      });
    }

    function dealCards() {
      var n = S.players.length;
      S.deal++;
      for (var k = 0; k < n; k++) {
        var p = S.players[(S.dealer + 1 + k) % n];
        for (var i = 0; i < HAND_SIZE; i++) {
          var uid = S.deck.shift();
          if (!uid) break;
          var c = cardOf(uid);
          c.location = LOC.HAND; c.owner = p.id;
        }
      }
      S.turn = (S.dealer + 1) % n;
      S.lastThrown = null;        // las cartas sobrantes de un reparto anterior no dan caída
      S.castigoWatch = null;
      S.forcedRank = {};
      log('deal', 'Reparto ' + S.deal + '/' + S.dealsPerHand + ' de la mano ' + S.hand + ': ' + HAND_SIZE + ' cartas por jugador. Empieza ' + S.players[S.turn].name + '.');
      announceRondas();
    }

    function startHand() {
      var n = S.players.length;
      S.hand++;
      S.cards.forEach(function (c) { c.location = LOC.DECK; c.owner = null; });
      S.table = [];
      S.deck = R.shuffle(S.cards.map(function (c) { return c.uid; }), S);
      // Mazo preparado (pruebas/práctica): los primeros valores repartidos de la 1.ª mano.
      if (S.hand === 1 && opts.stack) {
        var front = [];
        opts.stack.forEach(function (rank) {
          var ix = -1;
          for (var q = 0; q < S.deck.length; q++) if (cardOf(S.deck[q]).rank === rank) { ix = q; break; }
          if (ix < 0) throw new Error('Mazo preparado: no quedan cartas ' + rank);
          front.push(S.deck.splice(ix, 1)[0]);
        });
        S.deck = front.concat(S.deck);
      }
      if (S.dealer < 0) {
        S.dealer = (opts.dealer !== undefined) ? (opts.dealer % n) : Math.floor(R.rngNext(S) * n);
      } else {
        S.dealer = (S.dealer + 1) % n;    // quien reparte rota en cada mano (hacia la derecha)
      }
      S.deal = 0;
      S.phase = 'playing';
      log('hand', 'Mano ' + S.hand + ': reparte ' + S.players[S.dealer].name + ' y empieza ' + S.players[(S.dealer + 1) % n].name + '.');
      dealCards();
    }

    function endHand() {
      var capt = { A: 0, B: 0 };
      var cardsByPlayer = {};
      S.players.forEach(function (p) { cardsByPlayer[p.id] = 0; });
      S.cards.forEach(function (c) {
        if (c.location === LOC.CAPTURED) {
          capt[teamOf(c.owner)]++;
          cardsByPlayer[c.owner] = (cardsByPlayer[c.owner] || 0) + 1;
        }
      });
      var before = { A: S.scores.A, B: S.scores.B };
      var events = { A: { caida: 0, limpia: 0, ronda: 0, castigo: 0 }, B: { caida: 0, limpia: 0, ronda: 0, castigo: 0 } };
      S.log.forEach(function (e) {
        if (e.hand !== S.hand || !e.team || e.ignored) return;
        if (events[e.team] && events[e.team][e.kind] !== undefined) events[e.team][e.kind]++;
      });
      var res = {
        hand: S.hand, cards: capt, cardsByPlayer: cardsByPlayer,
        leftover: S.table.length, leftoverRanks: S.table.map(function (u) { return cardOf(u).rank; }),
        carton: { A: 0, B: 0 }, cartonStatus: { A: 'below20', B: 'below20' },
        events: events, scoresBefore: before,
        nextDealerId: S.players[(S.dealer + 1) % S.players.length].id
      };
      log('hand', 'Fin de la mano ' + S.hand + '. Capturas: ' + teamName('A') + ' ' + capt.A + ' · ' + teamName('B') + ' ' + capt.B +
        ' (' + S.table.length + ' carta(s) sobre la mesa no cuentan).');
      ['A', 'B'].forEach(function (t) {
        if (S.phase !== 'playing') return;
        var applies = R.cartonApplies(before[t]);
        var rawPts = R.cartonPoints(capt[t]);
        var pts = applies ? rawPts : 0;
        res.carton[t] = pts;
        if (pts > 0) {
          var ar = award(t, pts, 'carton', 'CARTÓN: ' + teamName(t) + ' capturó ' + capt[t] + ' cartas: +' + pts + '.');
          res.cartonStatus[t] = ar.ignored ? 'regla38' : 'awarded';
          if (ar.ignored) res.carton[t] = 0;
        } else if (!applies) {
          res.cartonStatus[t] = before[t] >= R.GUARD_38 ? 'regla38' : 'cutoff30';
          log('carton', teamName(t) + ' ya tiene ' + before[t] + ' puntos: no genera cartón.', { team: t, points: 0 });
        } else {
          res.cartonStatus[t] = 'below20';
          log('carton', teamName(t) + ' capturó ' + capt[t] + ' cartas: sin cartón.', { team: t, points: 0 });
        }
      });
      res.scoresAfter = { A: S.scores.A, B: S.scores.B };
      S.handResults.push(res);
      if (S.phase === 'playing') {
        if (pauseBetweenHands) S.phase = 'hand_end';
        else startHand();
      }
    }

    function nextHand() {
      if (S.phase !== 'hand_end') return fail('No hay una mano esperando para continuar.');
      startHand();
      return { ok: true, hand: S.hand };
    }

    function lastHandResult() {
      return S.handResults.length ? S.handResults[S.handResults.length - 1] : null;
    }

    /* -------------------------------- contexto -------------------------------- */
    function fallContext(actor) {
      var lt = S.lastThrown, ctx = { fallUid: null, castigoUid: null };
      if (lt && lt.team !== actor.team && S.table.indexOf(lt.uid) >= 0) {
        ctx.fallUid = lt.uid;
        if (S.castigoWatch && S.castigoWatch.uid === lt.uid) ctx.castigoUid = lt.uid;
      }
      return ctx;
    }

    function legalUids(pid) {
      var forced = S.forcedRank[pid];
      return handOf(pid).filter(function (c) { return !forced || c.rank === forced; })
        .map(function (c) { return c.uid; });
    }

    /* ---------------------------------- undo ---------------------------------- */
    function snapshotOf(actor) {
      var copy = {};
      Object.keys(S).forEach(function (k) {
        if (k === 'log' || k === 'timeline' || k === 'handResults') return;
        copy[k] = S[k];
      });
      return {
        s: JSON.stringify(copy), logLen: S.log.length, tlLen: S.timeline.length, hrLen: S.handResults.length,
        actorHuman: !!actor.human, actorId: actor.id
      };
    }
    function pushUndo(actor) {
      if (!undoEnabled) return;
      undoStack.push(snapshotOf(actor));
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    }
    function restore(item) {
      var o = JSON.parse(item.s);
      o.log = S.log.slice(0, item.logLen);
      o.timeline = S.timeline.slice(0, item.tlLen);
      o.handResults = S.handResults.slice(0, item.hrLen);
      S = o;
    }
    /** Vuelve al inicio del último turno de una persona (descarta las jugadas de IA posteriores). */
    function undo() {
      var i = undoStack.length - 1;
      while (i >= 0 && !undoStack[i].actorHuman) i--;
      if (i < 0) return false;
      var item = undoStack[i];
      undoStack.length = i;
      restore(item);
      return true;
    }
    function canUndo() {
      for (var i = undoStack.length - 1; i >= 0; i--) if (undoStack[i].actorHuman) return true;
      return false;
    }

    /* ---------------------------------- vistas ---------------------------------- */
    /** Información legítima de un jugador: su mano + todo lo público. Nunca manos ajenas. */
    function buildView(pid) {
      var me = pOf(pid);
      var n = S.players.length;
      var myIdx = pIndex(pid);
      var handCounts = {};
      S.players.forEach(function (p) { handCounts[p.id] = handOf(p.id).length; });
      var captured = S.cards.filter(function (c) { return c.location === LOC.CAPTURED; })
        .map(function (c) { return { uid: c.uid, rank: c.rank, owner: c.owner, team: teamOf(c.owner) }; });
      var ctx = fallContext(me);
      var partner = null;
      S.players.forEach(function (p) { if (p.team === me.team && p.id !== pid) partner = p.id; });
      var curr = S.players[S.turn];
      return {
        viewerId: pid, team: me.team, mode: S.mode, target: R.TARGET,
        hand: handOf(pid), legalUids: legalUids(pid),
        table: tableEntries(), captured: captured,
        scores: { A: S.scores.A, B: S.scores.B },
        handCounts: handCounts, deckCount: S.deck.length,
        players: S.players.map(function (p) {
          return { id: p.id, name: p.name, team: p.team, seat: p.seat, human: p.human,
            relation: p.id === pid ? 'self' : (p.team === me.team ? 'partner' : 'rival') };
        }),
        nextPlayerId: S.players[(myIdx + 1) % n].id, partnerId: partner,
        turnPlayerId: curr ? curr.id : null,
        dealerId: S.dealer >= 0 ? S.players[S.dealer].id : null,
        hand_no: S.hand, deal: S.deal, dealsPerHand: S.dealsPerHand,
        // Jugadas ya hechas en esta mano: son públicas (todos las vieron). Sirven para inferencias del coach.
        plays: S.timeline.filter(function (e) { return e.hand === S.hand; }).slice(-40).map(function (e) {
          return { n: e.n, deal: e.deal, playerId: e.actorId, team: e.team, rank: e.rank, type: e.type,
            tableBefore: e.tableBefore.slice(), capturedRanks: e.capturedRanks.slice() };
        }),
        lastThrown: S.lastThrown ? { uid: S.lastThrown.uid, rank: S.lastThrown.rank, playerId: S.lastThrown.playerId, team: S.lastThrown.team } : null,
        fallUid: ctx.fallUid, castigoUid: ctx.castigoUid,
        forcedRank: S.forcedRank[pid] || null,
        rondas: S.rondas.filter(function (r) { return r.hand === S.hand && r.deal === S.deal; })
          .map(function (r) { return { playerId: r.playerId, team: r.team, rank: r.rank, holdsRemaining: r.holdsRemaining, status: r.status }; }),
        castigoWatch: S.castigoWatch ? { uid: S.castigoWatch.uid, rank: S.castigoWatch.rank, holderId: S.castigoWatch.holderId, team: S.castigoWatch.team } : null
      };
    }

    /* ---------------------------------- jugar ---------------------------------- */
    function fail(msg) { return { ok: false, error: msg }; }

    function describeCapture(plan) {
      if (plan.type === 'bota') return '';
      var ranks = plan.option.ranks.map(lab).join(' + ');
      var s = (plan.type === 'suma' ? 'por suma (' + ranks + ')' : 'por igualdad (' + ranks + ')');
      if (plan.ladderUids.length) {
        s += ' y escalera ' + plan.ladderUids.map(function (u) { return lab(cardOf(u).rank); }).join('-');
      }
      return s;
    }

    function play(action) {
      if (S.phase !== 'playing') return fail('La partida no está en juego.');
      action = action || {};
      var actor = S.players[S.turn];
      var c = action.uid ? cardOf(action.uid) : null;
      if (!c || c.location !== LOC.HAND || c.owner !== actor.id) return fail('Esa carta no está en la mano de quien tiene el turno.');
      var forced = S.forcedRank[actor.id] || null;
      if (forced && c.rank !== forced) {
        return fail('Debes jugar primero una carta de la ronda anunciada (' + lab(forced) + ').');
      }
      var ctx = fallContext(actor);
      var table = tableEntries();
      var plan = R.planPlay(table, { uid: c.uid, rank: c.rank }, { captureId: action.captureId || null, ladder: action.ladder | 0 }, ctx);
      if (!plan.ok) return fail(plan.error);

      var viewBefore = actor.human ? buildView(actor.id) : null;
      pushUndo(actor);

      var entry = {
        n: S.timeline.length + 1, hand: S.hand, deal: S.deal,
        actorId: actor.id, actor: actor.name, team: actor.team, human: actor.human,
        uid: c.uid, rank: c.rank, type: plan.type,
        captureId: action.captureId || null, ladder: action.ladder | 0,
        capturedUids: plan.capturedUids.slice(),
        capturedRanks: plan.capturedUids.map(function (u) { return cardOf(u).rank; }),
        tableBefore: table.map(function (e) { return e.rank; }),
        tableBeforeUids: table.map(function (e) { return e.uid; }),
        events: plan.events, forced: forced, logFrom: S.log.length + 1,
        viewBefore: viewBefore
      };

      var prevWatch = S.castigoWatch;
      if (plan.type === 'bota') {
        c.location = LOC.TABLE; c.owner = null;
        S.table.push(c.uid);
        S.lastThrown = { uid: c.uid, playerId: actor.id, team: actor.team, rank: c.rank };
      } else {
        plan.tableTaken.forEach(function (u) {
          var ix = S.table.indexOf(u);
          if (ix >= 0) S.table.splice(ix, 1);
        });
        plan.capturedUids.forEach(function (u) { var cc = cardOf(u); cc.location = LOC.CAPTURED; cc.owner = actor.id; });
        S.lastThrown = null;
      }

      // Seguimiento de la ronda anunciada.
      if (forced) delete S.forcedRank[actor.id];
      S.rondas.forEach(function (r) {
        if (r.hand === S.hand && r.deal === S.deal && r.playerId === actor.id && r.rank === c.rank && r.holdsRemaining > 0) {
          r.holdsRemaining--;
        }
        if (r.hand === S.hand && r.deal === S.deal && r.playerId === actor.id && r.status === 'activa' && forced) {
          r.status = plan.type === 'bota' ? 'en-mesa' : 'jugada';
        }
        if (prevWatch && r.playerId === prevWatch.holderId && r.status === 'en-mesa' && r.hand === S.hand && r.deal === S.deal) {
          r.status = plan.events.castigo ? 'castigada' : 'libre';
        }
      });
      S.castigoWatch = (forced && plan.type === 'bota')
        ? { uid: c.uid, rank: c.rank, holderId: actor.id, team: actor.team } : null;

      // Texto de la jugada
      if (plan.type === 'bota') {
        log('play', actor.name + ' bota ' + lab(c.rank) + (S.table.length === 1 ? ' sobre la mesa vacía.' : '.'), { playerId: actor.id });
      } else {
        log('play', actor.name + ' juega ' + lab(c.rank) + ' y captura ' + (plan.capturedUids.length - 1) + ' carta(s) ' + describeCapture(plan) + '.', { playerId: actor.id });
      }

      // Puntuación de la jugada (variante B: caída + limpia = +2 en total; castigo = 10 en total).
      var pts = plan.points;
      var scored = { team: actor.team, pts: 0, kind: pts.kind, ignored: false };
      if (pts.kind === 'castigo') {
        var rc = award(actor.team, 10, 'castigo',
          '¡CASTIGO! ' + actor.name + ' captura el ' + lab(c.rank) + ' de la ronda anunciada: +10 para ' + teamName(actor.team) + ' (sin sumar caída).',
          { playerId: actor.id, rank: c.rank });
        scored.pts = rc.applied; scored.ignored = rc.ignored;
      } else if (pts.kind === 'caida') {
        var rf = award(actor.team, 2, 'caida',
          '¡CAÍDA! ' + actor.name + ' captura la carta recién botada: +2 para ' + teamName(actor.team) +
          (plan.events.limpia ? ' (también deja la mesa limpia: +2 en total, no +4)' : '') + '.',
          { playerId: actor.id });
        scored.pts = rf.applied; scored.ignored = rf.ignored;
      } else if (pts.kind === 'limpia') {
        var rl = award(actor.team, 2, 'limpia', '¡LIMPIA! ' + actor.name + ' deja la mesa vacía: +2 para ' + teamName(actor.team) + '.', { playerId: actor.id });
        scored.pts = rl.applied; scored.ignored = rl.ignored;
      }
      entry.scored = scored;
      entry.tableAfter = S.table.map(function (u) { return cardOf(u).rank; });
      entry.tableAfterUids = S.table.slice();
      entry.scoresAfter = { A: S.scores.A, B: S.scores.B };
      entry.text = S.log[entry.logFrom - 1] ? S.log[entry.logFrom - 1].text : '';
      S.timeline.push(entry);

      // Avance: siguiente jugador (a la derecha), fin de reparto o de mano.
      if (S.phase === 'playing') {
        var allEmpty = S.players.every(function (p) { return handOf(p.id).length === 0; });
        if (allEmpty) {
          if (S.deal < S.dealsPerHand) dealCards();
          else endHand();
        } else {
          S.turn = (S.turn + 1) % S.players.length;
        }
      }
      entry.logTo = S.log.length;
      return { ok: true, entry: entry };
    }

    /* ----------------------------------- IA ----------------------------------- */
    function aiMove() {
      if (S.phase !== 'playing') return null;
      var p = S.players[S.turn];
      if (p.human) return null;
      var view = buildView(p.id);
      var action = null;
      try { action = getAI().choose(view, p.ai); } catch (e) { action = null; }
      var res = action ? play(action) : { ok: false };
      if (!res.ok) {
        // Salvavidas: botar la primera carta legal (nunca debería ocurrir).
        var u = legalUids(p.id)[0];
        res = play({ uid: u, captureId: null, ladder: 0 });
      }
      return res;
    }
    function runAI(max) {
      var n = 0, limit = max || 200;
      while (n < limit && S.phase === 'playing' && !S.players[S.turn].human) {
        var r = aiMove();
        if (!r || !r.ok) break;
        n++;
      }
      return n;
    }

    /* ------------------------------- validación ------------------------------- */
    function validate() {
      var errors = [];
      if (S.cards.length !== 40) errors.push('La baraja no tiene 40 cartas');
      var uids = {}, rc = {};
      R.RANKS.forEach(function (r) { rc[r] = 0; });
      var tableSet = {}, deckSet = {};
      S.cards.forEach(function (c) {
        if (uids[c.uid]) errors.push('UID duplicado: ' + c.uid);
        uids[c.uid] = true;
        rc[c.rank] = (rc[c.rank] || 0) + 1;
        if (!LOC[c.location]) errors.push('Ubicación inválida: ' + c.uid);
        if (c.location === LOC.HAND && !c.owner) errors.push('Mano sin dueño: ' + c.uid);
        if (c.location === LOC.CAPTURED && !c.owner) errors.push('Captura sin dueño: ' + c.uid);
        if ((c.location === LOC.DECK || c.location === LOC.TABLE) && c.owner) errors.push('Carta con dueño en ' + c.location + ': ' + c.uid);
        if (c.location === LOC.TABLE) tableSet[c.uid] = true;
        if (c.location === LOC.DECK) deckSet[c.uid] = true;
      });
      R.RANKS.forEach(function (r) { if (rc[r] !== 4) errors.push('El valor ' + r + ' tiene ' + rc[r] + ' copias'); });
      if (S.table.length !== Object.keys(tableSet).length) errors.push('Mesa desincronizada');
      S.table.forEach(function (u) { if (!tableSet[u]) errors.push('Carta de mesa inconsistente: ' + u); });
      if (S.deck.length !== Object.keys(deckSet).length) errors.push('Mazo desincronizado');
      S.deck.forEach(function (u) { if (!deckSet[u]) errors.push('Carta de mazo inconsistente: ' + u); });
      S.players.forEach(function (p) { if (handOf(p.id).length > HAND_SIZE) errors.push('Mano con más de 5 cartas: ' + p.id); });
      ['A', 'B'].forEach(function (t) {
        if (S.scores[t] < 0 || S.scores[t] % 1 !== 0) errors.push('Puntaje inválido de ' + t);
      });
      if (S.phase === 'finished' && !S.winner) errors.push('Partida terminada sin ganador');
      if (S.phase === 'playing' && S.winner) errors.push('Ganador en partida en juego');
      return { ok: errors.length === 0, errors: errors };
    }

    /* ----------------------- escenarios (pruebas y práctica) ----------------------- */
    /**
     * Construye una situación concreta sin repartir al azar.
     * spec: {hands:{id:[ranks]}, table:[ranks], captured:{id:[ranks]|número},
     *        turn:id, scores:{A,B}, hand, deal, dealer, forcedRank:{id:rank},
     *        lastThrown:{tableIndex, playerId}, castigoWatch:{tableIndex, holderId}}
     */
    function setup(spec) {
      spec = spec || {};
      undoStack.length = 0;
      S.cards.forEach(function (c) { c.location = LOC.DECK; c.owner = null; });
      function take(rank) {
        for (var i = 0; i < S.cards.length; i++) {
          if (S.cards[i].rank === rank && S.cards[i].location === LOC.DECK) return S.cards[i];
        }
        throw new Error('No quedan cartas ' + rank + ' para el escenario');
      }
      var hands = spec.hands || {};
      Object.keys(hands).forEach(function (pid) {
        hands[pid].forEach(function (r) { var c = take(r); c.location = LOC.HAND; c.owner = pid; });
      });
      S.table = [];
      (spec.table || []).forEach(function (r) { var c = take(r); c.location = LOC.TABLE; S.table.push(c.uid); });
      var captured = spec.captured || {};
      Object.keys(captured).forEach(function (pid) {
        var v = captured[pid];
        var list = typeof v === 'number' ? null : v;
        var count = typeof v === 'number' ? v : v.length;
        for (var i = 0; i < count; i++) {
          var c;
          if (list) c = take(list[i]);
          else {
            c = null;
            for (var j = 0; j < S.cards.length; j++) if (S.cards[j].location === LOC.DECK) { c = S.cards[j]; break; }
            if (!c) throw new Error('Sin cartas para capturas de escenario');
          }
          c.location = LOC.CAPTURED; c.owner = pid;
        }
      });
      S.deck = S.cards.filter(function (c) { return c.location === LOC.DECK; }).map(function (c) { return c.uid; });
      S.hand = spec.hand || 1;
      S.deal = spec.deal || 1;
      S.dealer = spec.dealer === undefined ? S.players.length - 1 : spec.dealer;
      S.turn = spec.turn ? pIndex(spec.turn) : (S.dealer + 1) % S.players.length;
      S.scores = { A: spec.scores && spec.scores.A || 0, B: spec.scores && spec.scores.B || 0 };
      S.forcedRank = spec.forcedRank ? JSON.parse(JSON.stringify(spec.forcedRank)) : {};
      S.rondas = []; S.log = []; S.timeline = []; S.handResults = [];
      if (Array.isArray(spec.rondas)) {
        S.rondas = spec.rondas.map(function (r) {
          var rp = pOf(r.playerId);
          return {
            hand: r.hand || S.hand, deal: r.deal || S.deal,
            playerId: r.playerId, team: r.team || (rp ? rp.team : 'A'),
            rank: r.rank, holdsRemaining: r.holdsRemaining !== undefined ? r.holdsRemaining : 3,
            status: r.status || 'activa'
          };
        });
      }
      S.lastThrown = null; S.castigoWatch = null;
      if (spec.lastThrown) {
        var uid = S.table[spec.lastThrown.tableIndex];
        var lp = pOf(spec.lastThrown.playerId);
        S.lastThrown = { uid: uid, playerId: lp.id, team: lp.team, rank: cardOf(uid).rank };
      }
      if (spec.castigoWatch) {
        var wuid = S.table[spec.castigoWatch.tableIndex];
        var hp = pOf(spec.castigoWatch.holderId);
        S.castigoWatch = { uid: wuid, rank: cardOf(wuid).rank, holderId: hp.id, team: hp.team };
        S.rondas.push({ hand: S.hand, deal: S.deal, playerId: hp.id, team: hp.team, rank: cardOf(wuid).rank, holdsRemaining: 2, status: 'en-mesa' });
      }
      S.phase = 'playing'; S.winner = null;
      return game;
    }

    /* ------------------------------- API pública ------------------------------- */
    var game = {
      mode: mode,
      getState: function () { return S; },
      getPlayers: function () { return S.players; },
      currentPlayer: function () { return S.phase === 'playing' ? S.players[S.turn] : null; },
      teamName: teamName,
      teamOf: teamOf,
      hand: handOf,
      tableEntries: tableEntries,
      legalUids: legalUids,
      buildView: buildView,
      ctxFor: function (pid) { return fallContext(pOf(pid)); },
      /** Opciones de captura y escalera disponibles para una carta de la mano del jugador en turno. */
      options: function (uid) {
        var actor = S.players[S.turn];
        var c = cardOf(uid);
        if (!c || c.location !== LOC.HAND || c.owner !== actor.id) return null;
        var table = tableEntries();
        var ctx = fallContext(actor);
        return R.findCaptureOptions(c.rank, table, ctx).map(function (opt) {
          var rest = table.filter(function (e) { return opt.uids.indexOf(e.uid) < 0; });
          var o = {}; for (var k in opt) o[k] = opt[k];
          o.ladder = R.ladderCandidates(c.rank, rest);
          return o;
        });
      },
      preview: function (action) {
        var actor = S.players[S.turn];
        var c = cardOf(action.uid);
        if (!c) return { ok: false, error: 'Carta desconocida' };
        return R.planPlay(tableEntries(), { uid: c.uid, rank: c.rank }, action, fallContext(actor));
      },
      play: play,
      nextHand: nextHand,
      lastHandResult: lastHandResult,
      aiMove: aiMove,
      runAI: runAI,
      undo: undo,
      canUndo: canUndo,
      validate: validate,
      setup: setup,
      uidInHand: function (pid, rank) {
        var h = handOf(pid);
        for (var i = 0; i < h.length; i++) if (h[i].rank === rank) return h[i].uid;
        return null;
      },
      uidOnTable: function (rank, nth) {
        var k = nth || 0;
        for (var i = 0; i < S.table.length; i++) if (cardOf(S.table[i]).rank === rank) { if (k === 0) return S.table[i]; k--; }
        return null;
      },
      snapshot: function () { return JSON.stringify(S); },
      start: function () { if (S.phase === 'idle') startHand(); return game; }
    };

    if (!opts.empty) game.start();
    return game;
  }

  return { create: create, LOC: LOC, HAND_SIZE: HAND_SIZE, Prob: Prob };
});
