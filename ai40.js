/**
 * ai40.js — inteligencia artificial del 40 ecuatoriano.
 *
 * REGLA DE ORO: este módulo solo recibe una VISTA (game.buildView(id)):
 * la mano del propio jugador + información pública. No importa game40.js ni
 * recibe el estado de la partida, así que no puede mirar manos ajenas.
 *
 * Niveles:
 *   basic  — captura cuando puede (sin escalera) y si no, bota la primera carta.
 *   medium — evalúa puntos, capturas, escalera y el riesgo (hipergeométrico) de lo que
 *            deja en mesa para el siguiente rival; solo recuerda lo que ve en la mesa.
 *   strong — como medium, pero con memoria completa de cartas jugadas, rondas
 *            anunciadas, 2.º rival y compañero, umbrales 30/38/40 y juego a futuro.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  root.AI40 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  function dep(name, file) {
    if (root[name]) return root[name];
    if (typeof require === 'function') return require(file);
    throw new Error('Falta la dependencia ' + name);
  }
  var R = dep('Rules40', './rules40.js');
  var P = dep('Prob40', './prob40.js');

  var LEVELS = ['basic', 'medium', 'strong'];
  var WIN = 60;   // valor (en puntos) que damos a ganar la partida

  var PARAMS = {
    medium: { full: false, ronda: false, cardW: 0.35, second: 0, partner: 0, future: 0 },
    strong: { full: true, ronda: true, cardW: 0.5, second: 0.35, partner: 0.2, future: 0.15 }
  };

  /* --------------------------- conocimiento legítimo --------------------------- */
  /**
   * Cartas que el jugador sabe dónde están. `full` = recuerda también las
   * cartas ya capturadas (memoria completa); si no, solo mano + mesa.
   */
  function knowledge(view, full) {
    var seen = {};
    R.RANKS.forEach(function (r) { seen[r] = 0; });
    view.hand.forEach(function (c) { seen[c.rank]++; });
    view.table.forEach(function (c) { seen[c.rank]++; });
    if (full) view.captured.forEach(function (c) { seen[c.rank]++; });
    var known = 0, unseen = {};
    R.RANKS.forEach(function (r) { known += Math.min(4, seen[r]); unseen[r] = Math.max(0, 4 - seen[r]); });
    return { seen: seen, unseen: unseen, pool: Math.max(0, 40 - known), known: known };
  }

  /**
   * Probabilidad (0..1) de que el jugador `pid` tenga al menos una carta de
   * valor `rank`, con información pública. Si `useRonda`, se usan las rondas
   * anunciadas (un jugador con ronda de 4 tiene esas cartas seguro).
   */
  function pHasRank(view, kn, pid, rank, useRonda) {
    var n = view.handCounts[pid] || 0;
    if (n <= 0 || pid === view.viewerId) return 0;
    var K = kn.unseen[rank], N = kn.pool, sure = false;
    if (useRonda) {
      (view.rondas || []).forEach(function (r) {
        if (r.holdsRemaining <= 0 || r.playerId === view.viewerId) return;
        if (r.playerId === pid) {
          if (r.rank === rank) sure = true;
          else n = Math.max(0, n - r.holdsRemaining);
        } else if (r.rank === rank) {
          K = Math.max(0, K - r.holdsRemaining);
          N = Math.max(0, N - r.holdsRemaining);
        } else {
          N = Math.max(0, N - r.holdsRemaining);
        }
      });
      if (sure) return 1;
    }
    return P.probAtLeastOne(N, K, n);
  }

  /* --------------------------------- valores --------------------------------- */
  /** Detalle en puntos de un evento para un equipo (respeta regla de 38 y victoria). */
  function evalPoints(score, pts, kind) {
    if (!(pts > 0)) return { value: 0, rawPts: 0, wins: false, ignored38: false };
    var res = R.addPoints(score, pts, kind);
    return {
      value: res.ignored ? 0 : (res.won ? WIN : res.applied),
      rawPts: res.applied,
      wins: !!res.won,
      ignored38: !!res.ignored
    };
  }

  /** Valor en puntos de un evento para un equipo (respeta regla de 38 y victoria). */
  function val(score, pts, kind) {
    return evalPoints(score, pts, kind).value;
  }
  function cardWeight(params, score) { return score < R.CARTON_CUTOFF ? params.cardW : 0.08; }

  /** Mejor valor de captura de una carta de valor `rank` sobre una mesa dada. */
  function bestCaptureValue(view, rank, table, ctx, team, params) {
    var best = 0;
    var card = { uid: '?' + rank, rank: rank };
    var sc = view.scores[team];
    var cw = cardWeight(params, sc);
    R.findCaptureOptions(rank, table, ctx).forEach(function (opt) {
      var rest = table.filter(function (e) { return opt.uids.indexOf(e.uid) < 0; });
      var lad = R.ladderCandidates(rank, rest);
      for (var k = 0; k <= lad.length; k++) {
        var plan = R.planPlay(table, card, { captureId: opt.id, ladder: k }, ctx);
        if (!plan.ok) continue;
        var v = val(sc, plan.points.pts, plan.points.kind) + (1 + plan.tableTaken.length) * cw;
        if (v > best) best = v;
      }
    });
    return best;
  }

  /** Valor esperado de la mejor captura del jugador `pid` sobre `table` (E[max] con independencia). */
  function expectedBest(view, kn, params, pid, table, ctx) {
    var n = view.handCounts[pid] || 0;
    if (!n) return 0;
    var team = null;
    view.players.forEach(function (p) { if (p.id === pid) team = p.team; });
    var items = [];
    R.RANKS.forEach(function (s) {
      var p = pHasRank(view, kn, pid, s, params.ronda);
      if (p <= 0.0005) return;
      var v = bestCaptureValue(view, s, table, ctx, team, params);
      if (v > 0) items.push({ p: p, v: v });
    });
    items.sort(function (a, b) { return b.v - a.v; });
    var e = 0, miss = 1;
    items.forEach(function (it) { e += it.v * it.p * miss; miss *= (1 - it.p); });
    return e;
  }

  /* -------------------------------- evaluación -------------------------------- */
  function dedupe(actions) {
    var seen = {}, out = [];
    actions.forEach(function (a) {
      var key = a.rank + '|' + a.captureId + '|' + a.ladder;
      if (seen[key]) return;
      seen[key] = true;
      out.push(a);
    });
    return out;
  }

  function describe(a) {
    if (a.type === 'bota') return 'botar ' + R.label(a.rank);
    var capText = a.option
      ? (a.type === 'suma'
        ? a.option.ranks.map(R.label).join(' + ') + ' (suma)'
        : R.label(a.option.ranks[0]) + ' (igualdad)')
      : 'por ' + a.type;
    var ladText = '';
    if (a.ladder && a.ladderUids && a.ladderUids.length) {
      ladText = ' + escalera ' + a.ladderUids.map(function (u) { return R.label(u.split('-')[0]); }).join('-');
    } else if (a.ladder) {
      ladText = ' + escalera de ' + a.ladder;
    }
    return 'jugar ' + R.label(a.rank) + ' y capturar ' + capText + ladText;
  }

  /**
   * Evalúa todas las acciones legales. Devuelve [{action, score, parts, text}]
   * ordenadas de mejor a peor.
   */
  function evaluate(view, level) {
    level = LEVELS.indexOf(level) >= 0 ? level : 'medium';
    var ctx = { fallUid: view.fallUid || null, castigoUid: view.castigoUid || null };
    var all = R.enumerateActions(view.hand, view.table, ctx, view.legalUids);
    var acts = dedupe(all);
    var myScore = view.scores ? view.scores[view.team] : 0;

    if (level === 'basic') {
      return acts.map(function (a, i) {
        var ep = evalPoints(myScore, a.points.pts, a.points.kind);
        var s = (a.type !== 'bota' && a.ladder === 0) ? 100 + a.capturedUids.length : -i;
        if (a.type !== 'bota' && a.ladder > 0) s = -1000;
        return {
          action: toAction(a), raw: a, score: s,
          parts: { immediate: ep.value, rawPts: ep.rawPts, wins: ep.wins, ignored38: ep.ignored38 },
          text: describe(a)
        };
      }).sort(function (x, y) { return y.score - x.score; });
    }

    var params = PARAMS[level];
    var kn = knowledge(view, params.full);
    var order = view.players.map(function (p) { return p.id; });
    var me = order.indexOf(view.viewerId), n = order.length;
    var nextId = order[(me + 1) % n];
    var secondId = n === 4 ? order[(me + 3) % 4] : null;
    var partnerId = view.partnerId;
    var cwMine = cardWeight(params, myScore);

    var scored = acts.map(function (a) {
      var ep = evalPoints(myScore, a.points.pts, a.points.kind);
      var immediate = ep.value;
      var cards = a.capturedUids.length * (a.type === 'bota' ? 0 : cwMine);
      var thrown = a.type === 'bota' ? a.uid : null;
      var ctxNext = {
        fallUid: thrown,
        castigoUid: (thrown && view.forcedRank && a.rank === view.forcedRank) ? thrown : null
      };
      var risk = expectedBest(view, kn, params, nextId, a.tableAfter, ctxNext);
      var risk2 = params.second && secondId ? params.second * expectedBest(view, kn, params, secondId, a.tableAfter, {}) : 0;
      var partner = params.partner && partnerId ? params.partner * expectedBest(view, kn, params, partnerId, a.tableAfter, {}) : 0;
      var future = 0;
      if (params.future) {
        view.hand.forEach(function (c) {
          if (c.uid === a.uid) return;
          var v = bestCaptureValue(view, c.rank, a.tableAfter, {}, view.team, params);
          if (v > future) future = v;
        });
        future *= params.future;
      }
      var score = immediate + cards - risk - risk2 + partner + future;
      return {
        action: toAction(a), raw: a, score: score, text: describe(a),
        parts: {
          immediate: immediate, rawPts: ep.rawPts, wins: ep.wins, ignored38: ep.ignored38,
          cards: cards, risk: risk, risk2: risk2, partner: partner, future: future
        }
      };
    });
    scored.sort(function (x, y) { return y.score - x.score; });
    return scored;
  }

  function toAction(a) { return { uid: a.uid, captureId: a.captureId, ladder: a.ladder }; }

  function choose(view, level) {
    var list = evaluate(view, level);
    return list.length ? list[0].action : null;
  }

  return {
    LEVELS: LEVELS, WIN: WIN, PARAMS: PARAMS,
    knowledge: knowledge, pHasRank: pHasRank, expectedBest: expectedBest, bestCaptureValue: bestCaptureValue,
    evaluate: evaluate, choose: choose, val: val, describe: describe
  };
});
