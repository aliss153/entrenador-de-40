/**
 * coach40.js — entrenador estratégico (sin DOM).
 *
 * Solo trabaja con una VISTA (game.buildView) del jugador que pregunta, así
 * que nunca puede revelar cartas ocultas. Las líneas devueltas distinguen:
 *   kind:'dato'     → información CONOCIDA (cartas vistas, mesa, marcador)
 *   kind:'infer'    → INFERENCIA a partir de jugadas ya vistas (no es certeza)
 *   kind:'prob'     → ESTIMACIÓN (probabilidad bajo distribución uniforme)
 *   kind:'supuesto' → SUPOSICIÓN que sostiene una inferencia o estimación
 *   kind:'consejo'  → idea de estrategia
 *   kind:'aviso'    → riesgo u oportunidad
 * Textos cortos a propósito: la interfaz no debe saturarse.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  root.Coach40 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  function dep(name, file) {
    if (root[name]) return root[name];
    if (typeof require === 'function') return require(file);
    throw new Error('Falta la dependencia ' + name);
  }
  var R = dep('Rules40', './rules40.js');
  var AI = dep('AI40', './ai40.js');
  var Prob = dep('Prob40', './prob40.js');

  function pct(p) { return Math.round(p * 100) + '%'; }
  function lab(r) { return R.label(r); }
  function ranksText(list) { return list.map(lab).join(' '); }
  function line(kind, text) { return { kind: kind, text: text }; }

  function nextRival(view) {
    return view.nextPlayerId;
  }
  function playerName(view, id) {
    var n = id;
    view.players.forEach(function (p) { if (p.id === id) n = p.name; });
    return n;
  }

  /* ------------------------------- memoria ------------------------------- */
  /** Qué cartas han salido (conocimiento real, no estimación). */
  function memory(view) {
    var rows = R.RANKS.map(function (r) {
      return { rank: r, label: lab(r), inHand: 0, onTable: 0, captured: 0, seen: 0, unseen: 4, state: 'libre' };
    });
    var idx = {};
    rows.forEach(function (x, i) { idx[x.rank] = i; });
    view.hand.forEach(function (c) { rows[idx[c.rank]].inHand++; });
    view.table.forEach(function (c) { rows[idx[c.rank]].onTable++; });
    view.captured.forEach(function (c) { rows[idx[c.rank]].captured++; });
    var seenTotal = 0;
    rows.forEach(function (x) {
      x.seen = x.inHand + x.onTable + x.captured;
      x.unseen = Math.max(0, 4 - x.seen);
      x.state = x.unseen === 0 ? 'completo' : (x.seen > 0 ? 'parcial' : 'libre');
      seenTotal += Math.min(4, x.seen);
    });
    return { ranks: rows, seenTotal: seenTotal, unseenTotal: 40 - seenTotal };
  }

  /* ---------------------- análisis de las cartas de la mano ---------------------- */
  function riskLevel(v) { return v < 0.8 ? 'bajo' : (v < 2 ? 'medio' : 'alto'); }

  /** Resumen rápido por carta: ¿captura? ¿qué riesgo tiene botarla? */
  function analyzeHand(view) {
    var kn = AI.knowledge(view, true);
    var ctx = { fallUid: view.fallUid, castigoUid: view.castigoUid };
    var next = nextRival(view);
    var out = [];
    view.hand.forEach(function (c) {
      var legal = view.legalUids.indexOf(c.uid) >= 0;
      var opts = R.findCaptureOptions(c.rank, view.table, ctx);
      var types = {};
      opts.forEach(function (o) { types[o.type] = true; });
      var pSame = AI.pHasRank(view, kn, next, c.rank, true);
      out.push({
        uid: c.uid, rank: c.rank, legal: legal,
        canCapture: opts.length > 0, captureTypes: Object.keys(types),
        hasFall: opts.some(function (o) { return o.fall; }),
        pRivalSame: pSame, risk: pSame < 0.2 ? 'bajo' : (pSame < 0.4 ? 'medio' : 'alto')
      });
    });
    return out;
  }

  /** Análisis de una carta seleccionada: pocas líneas, listas para mostrar. */
  function analyzeSelection(view, uid, opts) {
    var reveal = !!(opts && opts.reveal);   // «lo mejor» solo si se pide expresamente
    var card = null;
    view.hand.forEach(function (c) { if (c.uid === uid) card = c; });
    if (!card) return { lines: [], options: [] };
    var kn = AI.knowledge(view, true);
    var ctx = { fallUid: view.fallUid, castigoUid: view.castigoUid };
    var next = nextRival(view);
    var nextName = playerName(view, next);
    var lines = [];

    if (view.forcedRank && card.rank !== view.forcedRank) {
      return { lines: [line('aviso', 'Primero debes jugar un ' + lab(view.forcedRank) + ' (ronda anunciada: puedes botarlo o capturar con él).')], options: [] };
    }
    if (view.forcedRank) lines.push(line('aviso', 'Ronda: tu ' + lab(card.rank) + ' queda expuesto. Si ' + nextName + ' lo captura por igualdad, regalas 10 puntos.'));

    var opts = R.findCaptureOptions(card.rank, view.table, ctx);
    var options = opts.map(function (o) {
      var rest = view.table.filter(function (e) { return o.uids.indexOf(e.uid) < 0; });
      return { id: o.id, type: o.type, ranks: o.ranks, fall: o.fall, castigo: o.castigo, ladder: R.ladderCandidates(card.rank, rest).map(function (e) { return e.rank; }) };
    });
    if (opts.length) {
      var best = null;
      if (reveal) AI.evaluate(view, 'strong').forEach(function (e) {
        if (!best && e.raw.uid === uid && e.raw.type !== 'bota') best = e;
      });
      lines.push(line('dato', 'Puedes capturar: ' + options.map(function (o) {
        return (o.type === 'suma' ? ranksText(o.ranks.slice(0, 1)) + '+' + ranksText(o.ranks.slice(1)) + ' (suma)' : lab(o.ranks[0]) + ' (igualdad)') +
          (o.fall ? ' · CAÍDA' : '') + (o.castigo ? ' · CASTIGO +10' : '');
      }).join(' · ') + '.'));
      if (options.some(function (o) { return o.ladder.length; })) {
        lines.push(line('dato', 'Escalera opcional disponible: ' + ranksText(options.filter(function (o) { return o.ladder.length; })[0].ladder) + '.'));
      }
      if (best && reveal) lines.push(line('aviso', 'Lo mejor con esta carta: ' + best.text + '.'));
    }

    // Riesgo de botarla (o de lo que queda en mesa).
    var botaPlan = R.planPlay(view.table, card, { captureId: null, ladder: 0 }, ctx);
    var pSame = AI.pHasRank(view, kn, next, card.rank, true);
    var seen = kn.seen[card.rank];
    lines.push(line('dato', 'Del ' + lab(card.rank) + ' ya viste ' + seen + ' de 4 (incluye tu mano).'));
    lines.push(line('prob', 'Si botas: ' + pct(pSame) + ' de que ' + nextName + ' tenga otro ' + lab(card.rank) + ' (caída +2).'));
    var exp = AI.expectedBest(view, kn, AI.PARAMS.strong, next, botaPlan.tableAfter, { fallUid: card.uid, castigoUid: (view.forcedRank ? card.uid : null) });
    lines.push(line('prob', 'Riesgo de lo que dejas en mesa: ' + riskLevel(exp) + '.'));
    if (view.scores[view.team === 'A' ? 'B' : 'A'] >= 38) lines.push(line('aviso', 'Los rivales están en 38: una caída suya les da la partida.'));
    if (view.scores[view.team] >= 38) lines.push(line('aviso', 'Estás en 38: solo una CAÍDA te da la victoria.'));
    return { lines: lines.slice(0, 6), options: options };
  }

  /* ------------------------------- sugerencia ------------------------------- */
  function reasonsOf(e, view) {
    var p = e.parts || {}, r = [];
    var myScore = view && view.scores ? view.scores[view.team] : 0;
    var cartonOn = R.cartonApplies(myScore);
    var at38 = p.ignored38 || myScore >= R.GUARD_38;
    if (p.wins) {
      if (e.raw.events.castigo) r.push('Cobras el castigo (+10) y ganas la partida.');
      else if (e.raw.events.caida) r.push('Haces caída (+2) y ganas la partida.');
      else r.push('Ganas la partida con esta jugada.');
    } else {
      if (e.raw.events.castigo) r.push('Cobras el castigo de ronda (+10).');
      else if (e.raw.events.caida) r.push('Es una caída (+2).');
      if (e.raw.events.limpia && !e.raw.events.castigo) {
        if (e.raw.events.caida) r.push('También dejas la mesa limpia (con la caída suma +2 en total).');
        else if (at38) r.push('Dejas la mesa vacía (en 38 la limpia no suma puntos, pero quita cartas al rival).');
        else r.push('Dejas la mesa limpia (+2).');
      }
    }
    if (e.raw.type !== 'bota') {
      r.push(cartonOn
        ? 'Capturas ' + e.raw.capturedUids.length + ' cartas (cuentan para el cartón).'
        : 'Capturas ' + e.raw.capturedUids.length + ' cartas de la mesa (desde 30 ya no hay cartón).');
    } else if (view) {
      var kn = AI.knowledge(view, true);
      if (kn.seen[e.raw.rank] >= 3) r.push('Descarte seguro: ya viste ' + kn.seen[e.raw.rank] + ' de 4 copias de ' + lab(e.raw.rank) + '.');
    }
    if (p.risk !== undefined) {
      var totalRisk = p.risk + (p.risk2 || 0);
      r.push(riskLevel(totalRisk) === 'bajo'
        ? 'Dejas poco que capturar al rival.'
        : 'Cuidado: el rival tiene opciones sobre lo que dejas (riesgo ' + riskLevel(totalRisk) + ').');
    }
    if ((p.partner || 0) >= 0.3) r.push('Dejas buenas opciones para tu compañero.');
    if ((p.future || 0) >= 0.25 && r.length < 3) r.push('Conservas capturas útiles para el siguiente turno.');
    return r.slice(0, 3);
  }

  function suggest(view) {
    var list = AI.evaluate(view, 'strong');
    if (!list.length) return null;
    var top = list[0];
    return {
      action: top.action, text: top.text, reasons: reasonsOf(top, view),
      alternatives: list.slice(1, 3).map(function (e) { return { text: e.text, gap: top.score - e.score }; })
    };
  }

  /* ------------------------ explicación de una jugada ------------------------ */
  /** Explicación pública de una jugada ya hecha (sirve para cualquier jugador). */
  function explainPlay(entry) {
    var lines = [];
    var t = entry.tableBefore.length ? ranksText(entry.tableBefore) : 'vacía';
    lines.push(line('dato', 'Mesa antes: ' + t + '.'));
    if (entry.type === 'bota') {
      lines.push(line('dato', entry.actor + ' botó ' + lab(entry.rank) + (entry.forced ? ' (obligado por su ronda)' : '') + ' y no capturó.'));
    } else {
      var rest = entry.capturedRanks.slice(1);
      lines.push(line('dato', entry.actor + ' jugó ' + lab(entry.rank) + ' y se llevó ' + rest.map(lab).join(entry.type === 'suma' ? ' + ' : ', ') +
        (entry.type === 'suma' ? ' (suma).' : ' (igualdad' + (entry.ladder ? ' + escalera de ' + entry.ladder : '') + ').')));
    }
    if (entry.events.castigo) lines.push(line('aviso', 'CASTIGO: capturó exactamente la carta de la ronda anunciada: +10 en total.'));
    else if (entry.events.caida) lines.push(line('aviso', 'CAÍDA: capturó por igualdad la carta que el rival acababa de botar.'));
    if (entry.events.limpia) lines.push(line('aviso', 'LIMPIA: la mesa quedó vacía.'));
    lines.push(line('dato', 'Mesa después: ' + (entry.tableAfter.length ? ranksText(entry.tableAfter) : 'vacía') + '.'));
    return { title: entry.actor + ' · ' + lab(entry.rank), lines: lines };
  }

  /**
   * Revisión de una jugada humana: compara con la mejor según el coach,
   * evaluando con la información que esa persona tenía en ese turno.
   * No califica por el resultado posterior (la suerte no cuenta).
   */
  function review(entry) {
    if (!entry || !entry.viewBefore) return null;
    var list = AI.evaluate(entry.viewBefore, 'strong');
    if (!list.length) return null;
    var chosen = null;
    list.forEach(function (e) {
      if (!chosen && e.raw.rank === entry.rank && e.raw.captureId === entry.captureId && e.raw.ladder === entry.ladder) chosen = e;
    });
    var best = list[0];
    if (!chosen) return null;
    var gap = best.score - chosen.score;
    if (gap < 0.4) return { verdict: 'ok', gap: gap, lines: [line('aviso', 'Buena decisión con lo que sabías.')] };
    return {
      verdict: 'mejor', gap: gap, best: best.text,
      lines: [
        line('aviso', 'El coach habría preferido: ' + best.text + '.'),
        line('dato', 'Motivo: ' + (reasonsOf(best, entry.viewBefore)[0] || 'menor riesgo.') + ' (Se juzga con tu información de ese turno, no por lo que pasó después.)')
      ]
    };
  }


  /* ====================================================================== *
   * ENTRENADOR PEDAGÓGICO
   * Tipos de línea: dato (conocido) · infer (inferencia) · prob (estimación)
   * · supuesto · consejo (idea de estrategia) · aviso.
   * Ninguna función decide por la persona ni usa cartas ocultas.
   * ====================================================================== */

  function myCard(view, uid) {
    var c = null;
    view.hand.forEach(function (x) { if (x.uid === uid) c = x; });
    return c;
  }
  function joinOr(list, empty) { return list.length ? list.join(', ') : empty; }
  function tableText(entries, empty) { return joinOr(entries.map(function (e) { return lab(e.rank); }), empty); }

  /**
   * Qué podría capturar un jugador `pid` sobre una mesa dada, SI tuviera la
   * carta adecuada. Tiene en cuenta rondas anunciadas públicas (certeza).
   */
  function threats(view, tableAfter, pid, ctx) {
    var kn = AI.knowledge(view, true);
    var n = (view.handCounts && view.handCounts[pid]) || 0;
    var freeHand = n;
    var poolAdj = kn.pool;
    var unseenAdj = {};
    R.RANKS.forEach(function (r) { unseenAdj[r] = kn.unseen[r]; });
    var sureRanks = {};
    (view.rondas || []).forEach(function (r) {
      if (r.holdsRemaining <= 0 || r.playerId === view.viewerId) return;
      var held = Math.min(r.holdsRemaining, Math.max(0, unseenAdj[r.rank] || 0));
      unseenAdj[r.rank] = Math.max(0, (unseenAdj[r.rank] || 0) - held);
      poolAdj = Math.max(0, poolAdj - held);
      if (r.playerId === pid) {
        sureRanks[r.rank] = (sureRanks[r.rank] || 0) + r.holdsRemaining;
        freeHand = Math.max(0, freeHand - r.holdsRemaining);
      }
    });
    var items = [], K = 0, certainRanks = [];
    R.RANKS.forEach(function (s) {
      var sure = !!sureRanks[s];
      var rem = unseenAdj[s] || 0;
      if (!sure && rem <= 0) return;                       // ya no quedan copias libres por ver
      var opts = R.findCaptureOptions(s, tableAfter, ctx || {});
      if (!opts.length) return;
      var best = null;
      opts.forEach(function (o) {
        var rest = tableAfter.filter(function (e) { return o.uids.indexOf(e.uid) < 0; });
        var lad = R.ladderCandidates(s, rest);
        var plan = R.planPlay(tableAfter, { uid: '?' + s, rank: s }, { captureId: o.id, ladder: lad.length }, ctx || {});
        var cnt = o.uids.length + lad.length;
        var score = plan.points.pts * 10 + cnt;
        if (!best || score > best.score) best = { o: o, n: cnt, lad: lad.length, pts: plan.points.pts, score: score };
      });
      var how = best.o.type === 'suma' ? 'suma ' + best.o.ranks.map(lab).join('+') : 'igualdad';
      items.push({
        rank: s, n: best.n, pts: best.pts, score: best.score, certain: sure,
        text: 'un ' + lab(s) + ' (' + how + (best.lad ? ' + escalera' : '') + (best.o.castigo ? ' · CASTIGO' : (best.o.fall ? ' · caída' : '')) + (sure ? ' · ronda anunciada' : '') + ')'
      });
      if (sure) certainRanks.push(s);
      else K += rem;
    });
    items.sort(function (a, b) { return b.score - a.score; });
    var certainByRonda = certainRanks.length > 0;
    var pAny = certainByRonda ? 1 : (items.length ? Prob.probAtLeastOne(poolAdj, K, freeHand) : 0);
    return { items: items, pAny: pAny, hand: n, certainByRonda: certainByRonda, certainRanks: certainRanks };
  }

  /** Posibilidades REALES de una carta, descritas sin elegir ni puntuar «lo mejor». */
  function describeOptions(view, uid) {
    var card = myCard(view, uid);
    if (!card) return [];
    var ctx = { fallUid: view.fallUid, castigoUid: view.castigoUid };
    var myScore = view.scores ? view.scores[view.team] : 0;
    var at38 = myScore >= R.GUARD_38;
    var out = [];
    var bota = R.planPlay(view.table, card, { captureId: null, ladder: 0 }, ctx);
    out.push({
      key: 'bota', captureId: null, kind: 'bota', ladder: [], ladderUids: [], takesUids: [],
      directLimpia: false, ladderLimpia: false,
      label: 'No capturar: dejar el ' + lab(card.rank) + ' en la mesa',
      takes: [], leaves: bota.tableAfter.map(function (e) { return e.rank; }), tags: [],
      summary: 'Quedaría en mesa: ' + tableText(bota.tableAfter, 'solo tu carta') + '.'
    });
    R.findCaptureOptions(card.rank, view.table, ctx).forEach(function (o) {
      var rest = view.table.filter(function (e) { return o.uids.indexOf(e.uid) < 0; });
      var lad = R.ladderCandidates(card.rank, rest);
      var plan = R.planPlay(view.table, card, { captureId: o.id, ladder: 0 }, ctx);
      var planMax = lad.length ? R.planPlay(view.table, card, { captureId: o.id, ladder: lad.length }, ctx) : plan;
      var tags = [];
      if (o.castigo) tags.push('CASTIGO +10'); else if (o.fall) tags.push('CAÍDA +2');
      if (plan.events.limpia && !plan.events.castigo && !plan.events.caida) {
        tags.push(at38 ? 'LIMPIA (0 pts en 38)' : 'LIMPIA +2');
      } else if (lad.length && planMax.events.limpia && !planMax.events.castigo && !planMax.events.caida) {
        tags.push(at38 ? 'LIMPIA con escalera (0 pts en 38)' : 'LIMPIA +2 con escalera');
      }
      out.push({
        key: o.id, captureId: o.id, kind: o.type,
        ladder: lad.map(function (e) { return e.rank; }),
        ladderUids: lad.map(function (e) { return e.uid; }),
        takesUids: o.uids.slice(),
        directLimpia: !!plan.events.limpia,
        ladderLimpia: !!(lad.length && planMax.events.limpia),
        label: o.type === 'suma' ? 'Capturar ' + o.ranks.map(lab).join(' + ') + ' (suma)' : 'Capturar el ' + lab(o.ranks[0]) + ' (igualdad)',
        takes: o.ranks.slice(), leaves: plan.tableAfter.map(function (e) { return e.rank; }), tags: tags,
        summary: 'Te llevas ' + plan.capturedUids.length + ' cartas con la tuya. Quedaría: ' + tableText(plan.tableAfter, 'mesa vacía') + '.' +
          (lad.length ? ' Escalera posible: ' + lad.map(function (e) { return lab(e.rank); }).join(' ') + (planMax.events.limpia && !plan.events.limpia ? (at38 ? ' (deja mesa vacía).' : ' (LIMPIA +2 si la completas).') : '.') : '')
      });
    });
    return out;
  }

  /** Hechos de la jugada que se está armando (sin juicio de valor). */
  function previewFacts(view, uid, action) {
    var card = myCard(view, uid);
    if (!card) return [];
    var ctx = { fallUid: view.fallUid, castigoUid: view.castigoUid };
    var plan = R.planPlay(view.table, card, action, ctx);
    if (!plan.ok) return [line('aviso', plan.error)];
    var lines = [];
    if (plan.type === 'bota') {
      lines.push(line('dato', 'Botas ' + lab(card.rank) + '. Mesa después: ' + tableText(plan.tableAfter, 'vacía') + '.'));
      if (!view.table.length) lines.push(line('dato', 'Botar sobre la mesa vacía no es limpia ni da puntos.'));
    } else {
      var took = plan.capturedUids.slice(1).map(function (u) {
        var r = null; view.table.forEach(function (e) { if (e.uid === u) r = e.rank; });
        return lab(r);
      });
      lines.push(line('dato', 'Te llevas ' + took.join(', ') + ' (más tu ' + lab(card.rank) + '). Mesa después: ' + tableText(plan.tableAfter, 'vacía') + '.'));
      if (plan.events.castigo) lines.push(line('aviso', 'CASTIGO: capturas la carta de ronda anunciada: +10 en total.'));
      else if (plan.events.caida) lines.push(line('aviso', 'CAÍDA: +2' + (plan.events.limpia ? ' (con limpia sigue siendo +2 en total).' : '.')));
      else if (plan.events.limpia) lines.push(line('aviso', 'LIMPIA: la mesa queda vacía: +2.'));
    }
    return lines;
  }

  /* -------------------------- reflexión opcional (Paso 3) -------------------------- */
  var TOPICS = [
    { id: 'rival', label: '¿Qué dejo al rival?' },
    { id: 'partner', label: '¿Y a mi compañero?', only2v2: true },
    { id: 'keep', label: '¿Qué capturas conservo?' },
    { id: 'fall', label: '¿Hay riesgo de caída?' },
    { id: 'save', label: '¿Me conviene guardarla?' }
  ];

  function sumPairs(value) {
    var pairs = [];
    for (var a = 1; a <= value / 2; a++) {
      var b = value - a;
      if (b >= a && b <= 7) pairs.push((a === 1 ? 'A' : a) + '+' + (b === 1 ? 'A' : b));
    }
    return pairs;
  }

  /** Respuesta a una pregunta de reflexión sobre una jugada concreta. Informa; no recomienda. */
  function reflect(view, uid, action, topic) {
    var card = myCard(view, uid);
    if (!card) return null;
    var ctx = { fallUid: view.fallUid, castigoUid: view.castigoUid };
    var plan = R.planPlay(view.table, card, action || { captureId: null, ladder: 0 }, ctx);
    if (!plan.ok) return null;
    var kn = AI.knowledge(view, true);
    var next = view.nextPlayerId, nextName = playerName(view, next);
    var lines = [];

    if (topic === 'rival') {
      lines.push(line('dato', 'Quedaría en mesa: ' + tableText(plan.tableAfter, 'nada (mesa vacía)') + '.'));
      var t = threats(view, plan.tableAfter, next, plan.type === 'bota' ? { fallUid: card.uid, castigoUid: view.forcedRank ? card.uid : null } : {});
      if (!t.items.length) lines.push(line('dato', 'Con esa mesa nadie podría capturar nada, tenga la mano que tenga.'));
      else if (t.certainByRonda) {
        lines.push(line('dato', nextName + ' capturaría con seguridad con ' + t.certainRanks.map(lab).join(' o ') + ' (por su ronda anunciada): ' + t.items.slice(0, 4).map(function (i) { return i.text; }).join('; ') + '.'));
      } else {
        lines.push(line('dato', nextName + ' capturaría SI tuviera: ' + t.items.slice(0, 4).map(function (i) { return i.text; }).join('; ') + '.'));
        lines.push(line('prob', 'Estimación: ~' + pct(t.pAny) + ' de que tenga alguna carta con la que pueda capturar algo.'));
        lines.push(line('supuesto', 'Supone que sus ' + t.hand + ' cartas son una muestra al azar de las que no has visto.'));
      }
    } else if (topic === 'partner') {
      if (!view.partnerId) {
        lines.push(line('dato', 'En 1 vs 1 no hay compañero.'));
      } else {
        var pn = playerName(view, view.partnerId);
        lines.push(line('consejo', 'Después de ti juega primero un rival; tu compañero recibe lo que ese rival deje.'));
        var tp = threats(view, plan.tableAfter, view.partnerId, {});
        if (!tp.items.length) lines.push(line('dato', 'Con esa mesa ' + pn + ' no tendría capturas posibles.'));
        else {
          lines.push(line('dato', pn + ' podría capturar SI tuviera: ' + tp.items.slice(0, 3).map(function (i) { return i.text; }).join('; ') + '.'));
          lines.push(line('prob', 'Estimación: ~' + pct(tp.pAny) + ' de que tenga alguna (y el rival puede quitársela antes).'));
        }
        inferences(view, view.partnerId).forEach(function (l) { lines.push(l); });
      }
    } else if (topic === 'keep') {
      var keep = [];
      view.hand.filter(function (c) { return c.uid !== uid; }).forEach(function (c) {
        var o = R.findCaptureOptions(c.rank, plan.tableAfter, {});
        if (o.length) keep.push('tu ' + lab(c.rank) + ' (' + o.map(function (x) { return x.type === 'suma' ? 'suma ' + x.ranks.map(lab).join('+') : 'igualdad'; }).join(' o ') + ')');
      });
      lines.push(line('dato', keep.length ? 'Con la mesa que dejas, capturarían: ' + keep.join('; ') + '.' : 'Con la mesa que dejas, ninguna de tus otras cartas capturaría por ahora.'));
      lines.push(line('consejo', 'La mesa cambia antes de tu próximo turno: lo que conservas es una oportunidad, no una garantía.'));
    } else if (topic === 'fall') {
      if (plan.type === 'bota') {
        var p = AI.pHasRank(view, kn, next, card.rank, true);
        lines.push(line('dato', 'Del ' + lab(card.rank) + ' ya viste ' + kn.seen[card.rank] + ' de 4 (tu mano incluida); quedan ' + kn.unseen[card.rank] + ' sin ver.'));
        lines.push(line('prob', 'Estimación: ~' + pct(p) + ' de que ' + nextName + ' tenga otro ' + lab(card.rank) + ' y te haga caída (+2).'));
        if (view.forcedRank) lines.push(line('aviso', 'Es tu carta de ronda: si la capturan por igualdad son 10 puntos para ellos.'));
      } else {
        lines.push(line('dato', 'Al capturar no dejas ninguna carta nueva en la mesa: no hay caída posible contra esta jugada.'));
        lines.push(line('consejo', 'La caída solo se hace sobre la carta recién botada por el rival anterior.'));
      }
    } else if (topic === 'save') {
      var mine = view.hand.filter(function (c) { return c.rank === card.rank; }).length;
      lines.push(line('dato', 'Tienes ' + mine + ' de este valor y quedan ' + kn.unseen[card.rank] + ' sin ver.'));
      var how = ['igualdad cuando aparezca un ' + lab(card.rank) + ' en mesa'];
      if (R.isNumeric(card.rank) && R.VALUE[card.rank] >= 2) how.push('suma si aparecen ' + sumPairs(R.VALUE[card.rank]).join(' o '));
      lines.push(line('consejo', 'Guardada, podría capturar por ' + how.join(' o ') + '. Mientras, tendrás que botar otra carta.'));
    }
    return { topic: topic, lines: lines.slice(0, 5) };
  }

  /* ----------------------------- inferencias públicas ----------------------------- */
  /**
   * Lo que se puede INFERIR (no saber) de las jugadas ya vistas. Si alguien botó
   * una carta sin capturar teniendo X en la mesa, quizá no tenía otro X en ese
   * momento. Solo vale bajo el SUPUESTO de que captura cuando puede.
   */
  function inferences(view, onlyPid) {
    var lines = [];
    var byPlayer = {};
    (view.plays || []).forEach(function (pl) {
      if (pl.deal !== view.deal) return;
      if (pl.playerId === view.viewerId) return;
      if (onlyPid && pl.playerId !== onlyPid) return;
      var rec = byPlayer[pl.playerId] = byPlayer[pl.playerId] || { notHeld: {}, played: {} };
      rec.played[pl.rank] = true;
      if (pl.type === 'bota') {
        pl.tableBefore.forEach(function (r) { if (r !== pl.rank) rec.notHeld[r] = true; });
      }
    });
    var any = false;
    Object.keys(byPlayer).forEach(function (pid) {
      var rec = byPlayer[pid];
      var ranks = Object.keys(rec.notHeld).filter(function (r) { return !rec.played[r]; });
      if (!ranks.length) return;
      any = true;
      lines.push(line('infer', playerName(view, pid) + ' botó sin capturar teniendo ' + ranks.map(lab).join(', ') + ' en la mesa: quizá no tenía esas cartas.'));
    });
    if (any) lines.push(line('supuesto', 'Solo si esa persona captura cuando puede. Podría haberlas guardado: no es una certeza.'));
    return lines;
  }

  /** Datos de memoria con la etiqueta correcta (conocido / estimación). */
  function memoryInsights(view) {
    var m = memory(view);
    var kn = AI.knowledge(view, true);
    var lines = [line('dato', 'Han salido o las ves: ' + m.seenTotal + ' de 40 cartas (tu mano incluida).')];
    var done = m.ranks.filter(function (r) { return r.unseen === 0; }).map(function (r) { return r.label; });
    if (done.length) lines.push(line('dato', 'Agotados (las 4 ya localizadas): ' + done.join(', ') + '.'));
    var most = m.ranks.filter(function (r) { return r.unseen > 0; }).sort(function (a, b) { return b.unseen - a.unseen; }).slice(0, 3);
    if (most.length) lines.push(line('dato', 'Con más copias sin ver: ' + most.map(function (r) { return r.label + ' (' + r.unseen + ')'; }).join(', ') + '.'));
    var next = view.nextPlayerId;
    var pr = most.map(function (r) { return { r: r, p: AI.pHasRank(view, kn, next, r.rank, true) }; }).slice(0, 2);
    if (pr.length) lines.push(line('prob', 'Estimación: ~' + pr.map(function (x) { return pct(x.p) + ' de que ' + playerName(view, next) + ' tenga algún ' + x.r.label; }).join('; ') + '.'));
    return lines.concat(inferences(view));
  }

  /** Observación general para el Paso 1 (todo lo que ya sabes). */
  function situation(view) {
    var lines = [];
    var me = view.scores[view.team], them = view.scores[view.team === 'A' ? 'B' : 'A'];
    lines.push(line('dato', 'Marcador: tú ' + me + ' · ellos ' + them + '. Mesa: ' + tableText(view.table, 'vacía') + '.'));
    (view.rondas || []).filter(function (r) { return r.holdsRemaining > 0; }).forEach(function (r) {
      lines.push(line('dato', playerName(view, r.playerId) + ' anunció ronda de ' + lab(r.rank) + ': aún tiene ' + r.holdsRemaining + ' de ese valor.'));
    });
    scoreNotes(view).forEach(function (t) { lines.push(line('aviso', t)); });
    return lines;
  }

  /* ---------------------------- conceptos de estrategia ---------------------------- */
  var LESSONS = {
    igualdad: 'Igualdad: es la captura más simple. Si hay dos cartas iguales en la mesa solo te llevas una; fíjate en cuál queda y quién puede usarla.',
    suma: 'Suma: una carta tuya recoge dos de la mesa. Quita opciones al rival, pero gastas una carta que quizá servía para igualdad más adelante.',
    escalera: 'Escalera: seguir suma cartas para tu cartón y deja menos mesa al rival; detenerte deja cartas que también podrían usar tú o tu compañero. Es opcional.',
    bota: 'Botar: tu carta queda expuesta a una caída (+2). Cuantas más copias de ese valor falten por ver, más probable es que alguien la iguale.',
    pareja: 'En pareja: el rival juega antes que tu compañero. Piensa qué le dejarás, evita quitarle capturas útiles y no cuentes con cartas que no has visto.'
  };
  function lesson(topic) { return LESSONS[topic] ? line('consejo', LESSONS[topic]) : null; }

  /* ------------------------------ pistas progresivas ------------------------------ */
  /** Nivel 1: dónde mirar (sin decir qué jugar). Nivel 2: sugerencia con razones. */
  function hint(view, level) {
    var list = AI.evaluate(view, 'strong');
    if (!list.length) return null;
    if (level >= 2) { var s = suggest(view); s.level = 2; return s; }
    var top = list[0];
    var risks = list.map(function (e) { return e.parts.risk || 0; });
    var spread = Math.max.apply(null, risks) - Math.min.apply(null, risks);
    var myScore = view.scores ? view.scores[view.team] : 0;
    var text;
    if (top.parts && top.parts.wins) text = '¡Atención! Hay una jugada que puede hacerte ganar la partida ahora mismo.';
    else if (top.raw.points.pts > 0 && !(myScore >= R.GUARD_38 && top.raw.events.limpia && !top.raw.events.caida)) {
      text = 'Alguna jugada puntúa: revisa si hay caída, limpia (incluso con escalera) o castigo disponibles.';
    } else if (spread > 1.5) text = 'Fíjate en lo que dejas en la mesa: unas jugadas dejan mucho más que otras al rival.';
    else text = 'Compara cuántas cartas puedes llevarte y cuáles conservarías para después.';
    return { level: 1, text: text, reasons: [], action: null };
  }

  /* --------------------------- evaluación pedagógica --------------------------- */
  function whyDiff(alt, ch, view) {
    var a = alt.parts || {}, c = ch.parts || {}, pros = [], cons = [];
    var myScore = view && view.scores ? view.scores[view.team] : 0;
    var cartonOn = R.cartonApplies(myScore);
    var aPts = a.rawPts !== undefined ? a.rawPts : (a.immediate || 0);
    var cPts = c.rawPts !== undefined ? c.rawPts : (c.immediate || 0);
    if (a.wins && !c.wins) {
      pros.push('ganaba la partida (' + (aPts > 0 ? '+' + aPts + ' punto(s)' : 'victoria') + ')');
    } else if (!a.wins && c.wins) {
      cons.push('no ganaba la partida');
    } else {
      if (aPts - cPts >= 1) pros.push('+' + Math.round(aPts - cPts) + ' punto(s) más');
      if (cPts - aPts >= 1) cons.push('-' + Math.round(cPts - aPts) + ' punto(s)');
    }
    var aRisk = (a.risk || 0) + (a.risk2 || 0);
    var cRisk = (c.risk || 0) + (c.risk2 || 0);
    if (cRisk - aRisk >= 0.5) pros.push('dejaba menos opciones al rival');
    if (aRisk - cRisk >= 0.5) cons.push('dejaba más opciones al rival');
    if (a.cards - c.cards >= 0.3) pros.push(cartonOn ? 'más cartas para el cartón' : 'más cartas recogidas de la mesa');
    if (c.cards - a.cards >= 0.3) cons.push(cartonOn ? 'menos cartas para el cartón' : 'menos cartas recogidas');
    if ((a.partner || 0) - (c.partner || 0) >= 0.3) pros.push('dejaba mejor mesa al compañero');
    if ((c.partner || 0) - (a.partner || 0) >= 0.3) cons.push('dejaba menos juego al compañero');
    if (a.future - c.future >= 0.15) pros.push('conservaba mejores capturas para después');
    if (!pros.length && !cons.length) return 'Era una opción comparable a la tuya.';
    var out = [];
    if (pros.length) out.push('a favor: ' + pros.join(', '));
    if (cons.length) out.push('en contra: ' + cons.join(', '));
    return 'Esa opción tenía ' + out.join('; ') + '.';
  }

  /**
   * Evaluación de una jugada humana con la información que había en su turno.
   * No castiga por no coincidir con la IA: explica beneficio, riesgo y alternativas.
   */
  function evaluatePlay(entry, opts) {
    if (!entry || !entry.viewBefore) return null;
    var view = entry.viewBefore;
    var prof = opts && opts.profile ? normalizeProfile(opts.profile) : 'advanced';
    var evalLevel = (opts && opts.profile === 'beginner') ? 'medium' : 'strong';
    var list = AI.evaluate(view, evalLevel);
    var chosen = null;
    list.forEach(function (e) {
      if (!chosen && e.raw.rank === entry.rank && e.raw.captureId === entry.captureId && e.raw.ladder === entry.ladder) chosen = e;
    });
    if (!chosen) return null;
    var best = list[0];
    var gap = best.score - chosen.score;
    var verdict = gap < 0.4 ? 'buena' : (gap < 1.5 ? 'razonable' : 'mejorable');
    var headline = {
      buena: 'Decisión sólida con lo que sabías.',
      razonable: 'Decisión razonable: había alternativas comparables.',
      mejorable: 'Había una opción con mejor balance.'
    }[verdict];

    var myScore = view.scores ? view.scores[view.team] : 0;
    var cartonOn = R.cartonApplies(myScore);
    var hadCap = view.hand.some(function (c) {
      return R.findCaptureOptions(c.rank, view.table, { fallUid: view.fallUid, castigoUid: view.castigoUid }).length > 0;
    });
    var benefit = [];
    if (entry.events.castigo) benefit.push('Cobraste el castigo de ronda: +10.');
    else if (entry.events.caida) benefit.push('Hiciste caída: +2' + (entry.events.limpia ? ' (con limpia no suma más).' : '.'));
    else if (entry.events.limpia) {
      benefit.push(myScore >= R.GUARD_38
        ? 'Dejaste la mesa vacía (en 38 la limpia no suma puntos).'
        : 'Dejaste la mesa limpia: +2.');
    }
    if (entry.type !== 'bota') {
      benefit.push(cartonOn
        ? 'Te llevaste ' + entry.capturedUids.length + ' cartas para tu cartón.'
        : 'Te llevaste ' + entry.capturedUids.length + ' cartas de la mesa (desde 30 ya no cuentan para el cartón).');
    } else if (hadCap) {
      benefit.push('Soltaste una carta y conservaste tus capturas.');
    } else {
      benefit.push('Botaste una carta sobre la mesa (sin captura disponible con esa carta).');
    }

    var risk = [];
    var th = threats(view, chosen.raw.tableAfter, view.nextPlayerId,
      entry.type === 'bota' ? { fallUid: entry.uid, castigoUid: entry.forced ? entry.uid : null } : {});
    if (!th.items.length) risk.push({ kind: 'dato', text: 'Dejaste una mesa sin capturas posibles para el rival.' });
    else if (th.certainByRonda) risk.push({ kind: 'dato', text: 'Por su ronda anunciada, el rival tiene ' + th.certainRanks.map(lab).join(' o ') + ' para capturar: ' + th.items.slice(0, 2).map(function (i) { return i.text; }).join(' o ') + '.' });
    else if (prof === 'beginner') {
      risk.push({ kind: 'aviso', text: 'El rival podría responder capturando con ' + th.items.slice(0, 2).map(function (i) { return i.text; }).join(' o ') + '.' });
    } else {
      risk.push({ kind: 'prob', text: 'El rival podría capturar, por ejemplo, con ' + th.items.slice(0, 2).map(function (i) { return i.text; }).join(' o ') +
        '. Estimación: ~' + pct(th.pAny) + ' de que tenga alguna carta con la que pueda capturar algo.' });
    }

    var alts = [];
    list.forEach(function (e) {
      if (e === chosen || alts.length >= 2) return;
      var distinctType = (e.raw.type === 'bota') !== (chosen.raw.type === 'bota');
      var better = best === e && gap >= 0.4;
      if (better || (distinctType && !alts.some(function (x) { return x.type === e.raw.type; }))) {
        alts.push({ label: e.text, type: e.raw.type, why: whyDiff(e, chosen, view) });
      }
    });

    var diagnosis = null;
    if (verdict === 'mejorable') {
      var bp = best.parts || {}, cp = chosen.parts || {};
      if (bp.wins && !cp.wins) diagnosis = 'Dejaste pasar una jugada que ganaba la partida.';
      else if (best.raw.events.castigo && !entry.events.castigo) diagnosis = 'Tenías un castigo (+10) disponible por ronda del rival.';
      else if (best.raw.events.caida && !entry.events.caida) diagnosis = 'Tenías una caída (+2) segura sobre la carta recién botada.';
      else if (best.raw.events.limpia && !entry.events.limpia && myScore < R.GUARD_38) diagnosis = 'Podías limpiar la mesa (+2) en este turno.';
      else if ((cp.risk || 0) - (bp.risk || 0) >= 1) diagnosis = 'Dejaste una mesa expuesta al rival existiendo una salida más segura.';
      else diagnosis = 'Había otra jugada con mejor balance entre capturas y riesgo.';
    }

    return {
      verdict: verdict, headline: headline, gap: gap, diagnosis: diagnosis, canRetry: verdict === 'mejorable',
      benefit: benefit.slice(0, 2), risk: risk.slice(0, 1), alternatives: alts,
      breakdown: { chosen: chosen.parts, best: best.parts, delta: gap },
      note: 'Se evalúa con tu información de ese turno, no por lo que pasó después: en el 40 también hay suerte.'
    };
  }

  /* ====================================================================== *
   * COACH CONTEXTUAL POR PERFIL Y REGLAS JUST-IN-TIME
   * ====================================================================== */
  var PROFILES = ['beginner', 'intermediate', 'advanced'];
  function normalizeProfile(profile) {
    return PROFILES.indexOf(profile) >= 0 ? profile : 'intermediate';
  }
  function capturedTeamCount(view, team) {
    var t = team || view.team;
    var count = 0;
    (view.captured || []).forEach(function (c) { if (c.team === t) count++; });
    return count;
  }

  /** Pregunta 1: ¿Qué puedo jugar? Resumen claro de las cartas de la mano actual. */
  function summarizeHand(view, profile) {
    var prof = normalizeProfile(profile);
    var myScore = view.scores ? view.scores[view.team] : 0;
    var at38 = myScore >= R.GUARD_38;
    var legalSet = {};
    (view.legalUids || []).forEach(function (u) { legalSet[u] = true; });
    var castigoUids = [], fallUids = [], limpiaUids = [], captureUids = [], botaOnlyUids = [], forcedUids = [];
    var examples = [];

    view.hand.forEach(function (c) {
      if (!legalSet[c.uid]) return;
      if (view.forcedRank && c.rank === view.forcedRank) forcedUids.push(c.uid);
      var opts = describeOptions(view, c.uid).filter(function (o) { return o.kind !== 'bota'; });
      if (!opts.length) { botaOnlyUids.push(c.uid); return; }
      captureUids.push(c.uid);
      var hasCastigo = opts.some(function (o) { return o.tags.indexOf('CASTIGO +10') >= 0; });
      var hasFall = opts.some(function (o) { return o.tags.indexOf('CAÍDA +2') >= 0; });
      var hasLimpia = opts.some(function (o) { return o.directLimpia || o.ladderLimpia; });
      if (hasCastigo) castigoUids.push(c.uid);
      if (hasFall) fallUids.push(c.uid);
      if (hasLimpia) limpiaUids.push(c.uid);
      if (examples.length < 3) {
        var o0 = opts[0];
        examples.push(lab(c.rank) + ' (' + (o0.kind === 'suma' ? 'suma ' + o0.takes.map(lab).join('+') : 'igualdad') + ')');
      }
    });

    var lines = [];
    if (view.forcedRank) {
      lines.push(line('aviso', 'Ronda obligada: en este primer turno debes jugar un ' + lab(view.forcedRank) + ' (puedes botarlo o capturar con él).'));
    }
    if (castigoUids.length) {
      lines.push(line('aviso', '¡Oportunidad de CASTIGO (+10)! Puedes capturar por igualdad la carta de ronda recién botada.'));
    } else if (fallUids.length) {
      lines.push(line('aviso', '¡Tienes CAÍDA (+2)! Puedes capturar por igualdad la carta recién botada por el rival.'));
    }
    if (limpiaUids.length) {
      lines.push(line('aviso', at38
        ? 'Puedes vaciar la mesa (en 38 la limpia no suma puntos, solo caída o castigo ganan).'
        : 'Puedes hacer LIMPIA (+2) dejando la mesa vacía tras capturar.'));
    }
    if (captureUids.length) {
      lines.push(line('dato', 'Capturas disponibles con ' + captureUids.length + ' carta(s): ' + examples.join(', ') + '.'));
    } else {
      lines.push(line('dato', 'Ninguna de tus cartas captura en esta mesa: tendrás que botar una carta procurando dejar pocas opciones al rival.'));
    }
    if (prof === 'beginner') {
      var hasAce = view.hand.some(function (c) { return c.rank === 'A'; });
      var hasFace = view.hand.some(function (c) { return R.isFace(c.rank); });
      var hasNumTable = view.table.some(function (e) { return R.isNumeric(e.rank); });
      if (hasAce && hasNumTable) lines.push(line('consejo', 'Recuerda: el As (A) vale 1 en las sumas.'));
      else if (hasFace && hasNumTable && !captureUids.length) lines.push(line('consejo', 'Las figuras (J, Q, K) no suman: solo capturan por igualdad o en escalera.'));
    }
    var headline = captureUids.length
      ? (fallUids.length || castigoUids.length ? 'Tienes una jugada con puntos inmediatos.' : 'Tienes ' + captureUids.length + ' carta(s) con captura disponible.')
      : 'Turno de descarte: elige la carta más segura para botar.';

    return {
      profile: prof,
      headline: headline,
      lines: lines.slice(0, 4),
      counts: {
        total: view.hand.length,
        legal: (view.legalUids || []).length,
        capturable: captureUids.length,
        fall: fallUids.length,
        limpia: limpiaUids.length,
        castigo: castigoUids.length,
        botaOnly: botaOnlyUids.length
      },
      highlights: {
        captureUids: captureUids,
        fallUids: fallUids,
        limpiaUids: limpiaUids,
        castigoUids: castigoUids,
        forcedUids: forcedUids
      }
    };
  }

  /** Preguntas 4 y 5: ¿Qué puedo conseguir? + ¿Qué riesgo tiene esta decisión? */
  function previewDecision(view, uid, action, profile) {
    var prof = normalizeProfile(profile);
    var card = myCard(view, uid);
    if (!card) return null;
    var ctx = { fallUid: view.fallUid, castigoUid: view.castigoUid };
    var plan = R.planPlay(view.table, card, action || { captureId: null, ladder: 0 }, ctx);
    if (!plan.ok) return { ok: false, error: plan.error };

    var myScore = view.scores ? view.scores[view.team] : 0;
    var cartonOn = R.cartonApplies(myScore);
    var capBefore = capturedTeamCount(view, view.team);
    var capGain = plan.type === 'bota' ? 0 : plan.capturedUids.length;
    var capAfter = capBefore + capGain;
    var ep = R.addPoints(myScore, plan.points.pts, plan.points.kind);
    var gainLines = [];

    if (plan.type === 'bota') {
      gainLines.push(line('dato', 'Botas ' + lab(card.rank) + ' (0 puntos, 0 cartas). Mesa después: ' + tableText(plan.tableAfter, 'vacía') + '.'));
    } else {
      var took = plan.capturedUids.slice(1).map(function (u) {
        var r = null; view.table.forEach(function (e) { if (e.uid === u) r = e.rank; });
        return lab(r);
      });
      gainLines.push(line('dato', 'Te llevas ' + took.join(', ') + ' + tu ' + lab(card.rank) + ' (' + capGain + ' cartas). Mesa después: ' + tableText(plan.tableAfter, 'vacía') + '.'));
      if (ep.won) gainLines.push(line('aviso', '¡Con esta jugada llegas a ' + ep.score + ' puntos y ganas la partida!'));
      else if (plan.events.castigo) gainLines.push(line('aviso', 'Cobras CASTIGO: +10 puntos.'));
      else if (plan.events.caida) gainLines.push(line('aviso', 'Haces CAÍDA: +2 puntos' + (plan.events.limpia ? ' (con limpia sigue siendo +2 en total).' : '.')));
      else if (plan.events.limpia) {
        gainLines.push(line('aviso', ep.ignored
          ? 'Dejas la mesa vacía, pero en 38 la limpia no suma (solo caída o castigo ganan).'
          : 'Haces LIMPIA: +2 puntos al vaciar la mesa.'));
      }
      if (cartonOn) {
        gainLines.push(line('dato', 'Cartón de la mano: ' + capBefore + ' → ' + capAfter + ' cartas' +
          (capAfter >= 20 ? ' (aseguras al menos +' + R.cartonPoints(capAfter) + ' de cartón).' : ' (te faltan ' + (20 - capAfter) + ' para llegar a 20).')));
      } else {
        gainLines.push(line('dato', myScore >= R.GUARD_38
          ? 'Estás en ' + myScore + ': ya no aplica el cartón y solo caída o castigo ganan.'
          : 'Tienes ' + myScore + ' puntos (desde 30 ya no se suma cartón).'));
      }
    }

    var next = view.nextPlayerId, nextName = playerName(view, next);
    var kn = AI.knowledge(view, true);
    var th = threats(view, plan.tableAfter, next, plan.type === 'bota' ? { fallUid: card.uid, castigoUid: view.forcedRank ? card.uid : null } : {});
    var riskLines = [];
    if (!th.items.length) {
      riskLines.push(line('dato', 'Sin riesgo inmediato: con esta mesa ' + nextName + ' no puede capturar nada.'));
    } else if (th.certainByRonda) {
      riskLines.push(line('aviso', 'Riesgo seguro por ronda anunciada: ' + nextName + ' tiene ' + th.certainRanks.map(lab).join(' o ') + ' (' + th.items[0].text + ').'));
    } else if (prof === 'beginner') {
      if (plan.type === 'bota') {
        var pSame = AI.pHasRank(view, kn, next, card.rank, true);
        var expLabel = pSame >= 0.4 ? 'alto' : (pSame >= 0.2 ? 'medio' : 'bajo');
        riskLines.push(line('aviso', 'Riesgo ' + expLabel + ' de que ' + nextName + ' te haga caída (+2): quedan ' + kn.unseen[card.rank] + ' copias de ' + lab(card.rank) + ' sin ver.'));
      }
      riskLines.push(line('consejo', nextName + ' podría capturar si tiene: ' + th.items.slice(0, 2).map(function (i) { return i.text; }).join(' o ') + '.'));
    } else {
      if (plan.type === 'bota') {
        var pSameAdv = AI.pHasRank(view, kn, next, card.rank, true);
        riskLines.push(line('prob', 'Si botas ' + lab(card.rank) + ': Estimación ~' + pct(pSameAdv) + ' de caída (+2) para ' + nextName + ' (quedan ' + kn.unseen[card.rank] + ' de 4 sin ver).'));
      }
      riskLines.push(line('prob', 'Estimación: ~' + pct(th.pAny) + ' de que ' + nextName + ' capture algo (p. ej. ' + th.items.slice(0, 2).map(function (i) { return i.text; }).join('; ') + ').'));
      if (prof === 'advanced') {
        riskLines.push(line('supuesto', 'Bajo muestra uniforme entre sus ' + th.hand + ' cartas y ' + kn.pool + ' desconocidas.'));
      }
    }

    return {
      ok: true, type: plan.type,
      gainLines: gainLines.slice(0, 4),
      riskLines: riskLines.slice(0, 3),
      tableAfterRanks: plan.tableAfter.map(function (e) { return e.rank; }),
      capturedTeamBefore: capBefore,
      capturedTeamAfter: capAfter,
      cartonApplies: cartonOn,
      certainByRonda: th.certainByRonda,
      riskProb: th.pAny
    };
  }

  /** Preguntas 2 y 3: ¿Qué me recomiendas? + ¿Por qué? + contraste con alternativas. */
  function recommend(view, profile, stage) {
    var prof = normalizeProfile(profile);
    var stg = stage || 2;
    if (stg <= 1) return hint(view, 1);
    var evalLevel = prof === 'beginner' ? 'medium' : 'strong';
    var list = AI.evaluate(view, evalLevel);
    if (!list.length) return null;
    var top = list[0];
    var alts = list.slice(1, 3).map(function (alt) {
      return { label: alt.text, whyWorse: whyDiff(alt, top, view), gap: top.score - alt.score };
    });
    var why = reasonsOf(top, view);
    return {
      level: 2,
      profile: prof,
      action: top.action,
      text: top.text,
      cardUid: top.action.uid,
      targetUids: top.raw.tableTaken.slice(),
      ladderUids: top.raw.ladderUids.slice(),
      why: why,
      reasons: why,
      preview: previewDecision(view, top.action.uid, top.action, prof),
      alternatives: alts
    };
  }

  var RULE_CARDS = [
    { id: 'igualdad', title: 'Igualdad', summary: 'Una carta tuya recoge una carta del mismo valor en la mesa.', example: 'Tu 6 captura un 6 en la mesa. Si hay dos 6, solo te llevas uno.' },
    { id: 'suma', title: 'Suma (2 cartas)', summary: 'Una carta numérica recoge exactamente dos cartas numéricas que sumen su valor.', example: 'Tu 7 captura 3 + 4. No se permiten sumas de 3 cartas.' },
    { id: 'as_uno', title: 'El As vale 1', summary: 'El As (A) siempre vale 1 tanto en igualdad como en sumas.', example: 'Un 6 puede capturar 5 + A (5 + 1 = 6).' },
    { id: 'figuras_no_suman', title: 'Figuras (J, Q, K)', summary: 'Las letras no tienen valor numérico: no participan en sumas.', example: 'J, Q y K solo capturan por igualdad o al continuar una escalera.' },
    { id: 'escalera_salto_7_j', title: 'Escalera y salto 7 → J', summary: 'Tras capturar, puedes recoger cartas consecutivas superiores en orden A-2-3-4-5-6-7-J-Q-K.', example: 'Si capturas un 6 con 7, J y Q en mesa, puedes seguir recogiendo 7 → J → Q (o parar antes).' },
    { id: 'caida', title: 'Caída (+2)', summary: 'Capturar por igualdad la carta que el rival acaba de botar suma +2 puntos.', example: 'Solo vale sobre la carta recién botada por un rival, nunca por suma ni sobre una carta vieja.' },
    { id: 'limpia', title: 'Limpia (+2)', summary: 'Si tras capturar (y tu escalera) la mesa queda vacía, ganas +2 puntos.', example: 'Botar sobre mesa vacía no da puntos: hay que capturar la última carta.' },
    { id: 'caida_limpia_total2', title: 'Caída + Limpia = +2', summary: 'Si haces caída y además dejas la mesa vacía en la misma jugada, el total es +2 (no +4).', example: 'En este reglamento ambos premios combinados suman 2 puntos en total.' },
    { id: 'ronda', title: 'Ronda (+2 o victoria)', summary: 'Tres cartas iguales al repartir suman +2 (cuatro iguales ganan al instante).', example: 'Quien anuncia ronda debe jugar una carta de ese valor en su primer turno.' },
    { id: 'castigo', title: 'Castigo de ronda (+10)', summary: 'Si el rival inmediato captura por igualdad la carta recién botada de tu ronda, cobra +10.', example: 'El castigo reemplaza caída y limpia (+10 en total) y vence tras un turno.' },
    { id: 'carton_umbral_20', title: 'Cartón (20+ cartas)', summary: 'Al terminar la mano, cada equipo con 20 o más cartas capturadas gana puntos extra.', example: '20 cartas = +6; 21–22 = +8; 23–24 = +10… Las cartas sobrantes en mesa no cuentan.' },
    { id: 'regla_30', title: 'Umbral de 30 puntos', summary: 'Al llegar a 30 puntos o más, tu equipo deja de generar puntos por cartón.', example: 'Desde 30 puntos la partida se decide con caídas, limpias, rondas o castigo.' },
    { id: 'regla_38', title: 'Regla de 38 puntos', summary: 'Con 38 o más puntos, limpia, ronda ordinaria y cartón no suman: solo caída o castigo ganan.', example: 'En 38 busca siempre provocar o aprovechar una caída (+2).' },
    { id: 'perros', title: 'Perros del marcador', summary: 'Son fichas tradicionales para llevar el puntaje: no se juegan en la mesa.', example: 'Cada perro visible vale 2 puntos; al llegar a 10 se voltea uno de 10 y se devuelven los otros.' }
  ];

  /** Enseñanza situacional: elige una micro-lección relevante aún no vista. */
  function detectRuleMoments(view, context, seen) {
    seen = seen || {};
    context = context || {};
    var cardMap = {};
    RULE_CARDS.forEach(function (rc) { cardMap[rc.id] = rc; });
    var order = [];
    var le = context.lastEntry;
    if (le && le.events) {
      if (le.events.castigo) order.push('castigo');
      if (le.events.caida && le.events.limpia) order.push('caida_limpia_total2');
      if (le.events.caida) order.push('caida');
      if (le.events.limpia) order.push('limpia');
    }
    if (context.handResult) order.push('carton_umbral_20');
    var myScore = view && view.scores ? view.scores[view.team] : 0;
    if (myScore >= R.GUARD_38) order.push('regla_38');
    else if (myScore >= R.CARTON_CUTOFF) order.push('regla_30');
    if (view && view.forcedRank) order.push('ronda');
    if (view && view.castigoWatch) order.push('castigo');

    var opts = context.options || [];
    if (opts.some(function (o) { return o.tags && o.tags.indexOf('CAÍDA +2') >= 0; })) order.push('caida');
    if (opts.some(function (o) { return o.directLimpia || o.ladderLimpia; })) order.push('limpia');
    if (opts.some(function (o) { return o.ladder && o.ladder.length && (o.ladder.indexOf('J') >= 0); })) order.push('escalera_salto_7_j');
    if (opts.some(function (o) { return o.kind === 'suma' && o.takes && o.takes.indexOf('A') >= 0; })) order.push('as_uno');
    if (opts.some(function (o) { return o.kind === 'suma'; })) order.push('suma');
    if (opts.some(function (o) { return o.kind === 'igualdad'; })) order.push('igualdad');

    if (view && view.hand) {
      if (view.hand.some(function (c) { return c.rank === 'A'; })) order.push('as_uno');
      if (view.hand.some(function (c) { return R.isFace(c.rank); }) && view.table.some(function (e) { return R.isNumeric(e.rank); })) order.push('figuras_no_suman');
    }
    if (myScore >= 2 || (view && view.scores && view.scores.B >= 2)) order.push('perros');

    for (var i = 0; i < order.length; i++) {
      var id = order[i];
      if (!seen[id] && cardMap[id]) return cardMap[id];
    }
    return null;
  }

  /** Explicación didáctica de fin de mano y cálculo del cartón. */
  function explainHandEnd(handResult, players, profile) {
    if (!handResult) return null;
    var prof = normalizeProfile(profile);
    var pMap = {};
    (players || []).forEach(function (p) { pMap[p.id] = p; });
    var lines = [];

    function teamStatusText(t, label) {
      var n = handResult.cards[t] || 0;
      var before = handResult.scoresBefore[t] || 0;
      var pts = handResult.carton[t] || 0;
      var st = handResult.cartonStatus && handResult.cartonStatus[t];
      if (st === 'awarded') return label + ': ' + n + ' cartas → +' + pts + ' pts de cartón (6 + ' + (n - 20) + ( (6 + n - 20) % 2 ? ' redondeado al par superior' : '' ) + ').';
      if (st === 'cutoff30') return label + ': ' + n + ' cartas, pero tenía ' + before + ' pts (desde 30 ya no hay cartón).';
      if (st === 'regla38') return label + ': en ' + before + ' pts el cartón queda bloqueado por regla de 38.';
      return label + ': ' + n + ' cartas (< 20 necesarias para cartón) → +0 pts.';
    }

    lines.push(line('dato', teamStatusText('A', 'Tu equipo')));
    lines.push(line('dato', teamStatusText('B', 'Rivales')));
    if (handResult.leftover > 0) {
      lines.push(line('dato', 'Quedaron ' + handResult.leftover + ' carta(s) sobre la mesa (' + handResult.leftoverRanks.map(lab).join(', ') + '): no suman a ningún equipo.'));
    }

    var evA = handResult.events && handResult.events.A ? handResult.events.A : {};
    var evB = handResult.events && handResult.events.B ? handResult.events.B : {};
    var evText = [];
    if (evA.caida || evB.caida) evText.push('Caídas: Tú ' + (evA.caida || 0) + ' · Rival ' + (evB.caida || 0));
    if (evA.limpia || evB.limpia) evText.push('Limpias: Tú ' + (evA.limpia || 0) + ' · Rival ' + (evB.limpia || 0));
    if (evA.ronda || evB.ronda) evText.push('Rondas: Tú ' + (evA.ronda || 0) + ' · Rival ' + (evB.ronda || 0));
    if (evA.castigo || evB.castigo) evText.push('Castigos: Tú ' + (evA.castigo || 0) + ' · Rival ' + (evB.castigo || 0));
    if (evText.length) lines.push(line('dato', 'Eventos de la mano: ' + evText.join(' | ') + '.'));

    var myAfter = handResult.scoresAfter ? handResult.scoresAfter.A : 0;
    var takeaway = '';
    if (myAfter >= R.GUARD_38) takeaway = 'Ya estás en ' + myAfter + ' puntos: en la próxima mano solo una caída (o castigo / 4 iguales) te dará la victoria.';
    else if (myAfter >= R.CARTON_CUTOFF) takeaway = 'Superaste los 30 puntos: en la siguiente mano enfócate en caídas y limpias, ya no necesitas perseguir las 20 cartas.';
    else if ((handResult.cards.A || 0) >= 16 && (handResult.cards.A || 0) < 20) takeaway = 'Estuviste cerca del cartón (' + handResult.cards.A + '/20). Aprovechar sumas y escaleras ayuda a cruzar ese umbral.';
    else if (prof === 'beginner') takeaway = 'Cada nueva mano baraja de nuevo las 40 cartas y rota quién reparte.';
    else takeaway = 'Se barajan de nuevo las 40 cartas; recuerda observar qué valores ya salieron al inicio del siguiente reparto.';

    var byPlayer = [];
    Object.keys(handResult.cardsByPlayer || {}).forEach(function (pid) {
      byPlayer.push({ id: pid, name: pMap[pid] ? pMap[pid].name : pid, team: pMap[pid] ? pMap[pid].team : 'A', cards: handResult.cardsByPlayer[pid] });
    });

    return {
      hand: handResult.hand,
      title: 'Resumen de la mano ' + handResult.hand,
      lines: lines,
      takeaway: takeaway,
      byPlayer: byPlayer
    };
  }

  /** Lectura breve de una jugada de otra persona/IA (qué pasó + qué se puede inferir). */
  function readPlay(entry, view) {
    var ex = explainPlay(entry);
    var lines = ex.lines.filter(function (l) { return l.kind === 'dato' && /botó|jugó/.test(l.text); }).slice(0, 1);
    ex.lines.filter(function (l) { return l.kind === 'aviso'; }).forEach(function (l) { lines.push(l); });
    if (view && entry.type === 'bota') {
      inferences(view, entry.actorId).slice(0, 2).forEach(function (l) { lines.push(l); });
    }
    return { title: ex.title, lines: lines };
  }

  /** Aviso corto con la situación de marcador (umbrales 30/38/40). */
  function scoreNotes(view) {
    var notes = [];
    ['A', 'B'].forEach(function (t) {
      var s = view.scores[t];
      var who = t === view.team ? 'Tu equipo' : 'Rival';
      if (s >= 38) notes.push(who + ' en ' + s + ': solo una caída (o castigo) gana.');
      else if (s >= 30) notes.push(who + ' en ' + s + ': ya no genera cartón.');
    });
    return notes;
  }

  return {
    memory: memory, analyzeHand: analyzeHand, analyzeSelection: analyzeSelection,
    suggest: suggest, explainPlay: explainPlay, review: review, scoreNotes: scoreNotes,
    // pedagógico
    TOPICS: TOPICS, describeOptions: describeOptions, previewFacts: previewFacts, reflect: reflect,
    inferences: inferences, memoryInsights: memoryInsights, situation: situation, lesson: lesson, LESSONS: LESSONS,
    hint: hint, evaluatePlay: evaluatePlay, readPlay: readPlay, threats: threats,
    // contextual por perfil
    PROFILES: PROFILES, normalizeProfile: normalizeProfile,
    summarizeHand: summarizeHand, previewDecision: previewDecision, recommend: recommend,
    RULE_CARDS: RULE_CARDS, detectRuleMoments: detectRuleMoments, explainHandEnd: explainHandEnd
  };
});
