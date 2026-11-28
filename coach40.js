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
      return { lines: [line('aviso', 'Primero debes botar un ' + lab(view.forcedRank) + ' (ronda anunciada).')], options: [] };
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
  function reasonsOf(e) {
    var p = e.parts || {}, r = [];
    if (e.raw.events.castigo) r.push('Cobras el castigo de ronda (+10).');
    else if (e.raw.events.caida) r.push('Es una caída (+2).');
    if (e.raw.events.limpia && !e.raw.events.castigo) r.push('Dejas la mesa limpia' + (e.raw.events.caida ? ' (con la caída suma +2 en total).' : ' (+2).'));
    if (e.raw.type !== 'bota') r.push('Capturas ' + (e.raw.capturedUids.length) + ' cartas (cuentan para el cartón).');
    if (p.risk !== undefined) r.push(riskLevel(p.risk) === 'bajo' ? 'Dejas poco que capturar al rival.' : 'Cuidado: el rival tiene opciones sobre lo que dejas (' + riskLevel(p.risk) + ').');
    return r.slice(0, 3);
  }

  function suggest(view) {
    var list = AI.evaluate(view, 'strong');
    if (!list.length) return null;
    var top = list[0];
    return {
      action: top.action, text: top.text, reasons: reasonsOf(top),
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
        line('dato', 'Motivo: ' + (reasonsOf(best)[0] || 'menor riesgo.') + ' (Se juzga con tu información de ese turno, no por lo que pasó después.)')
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
   * carta adecuada. No dice qué tiene: da posibilidades y una estimación.
   */
  function threats(view, tableAfter, pid, ctx) {
    var kn = AI.knowledge(view, true);
    var items = [], K = 0;
    R.RANKS.forEach(function (s) {
      if (kn.unseen[s] <= 0) return;                       // ya no quedan copias por ver
      var opts = R.findCaptureOptions(s, tableAfter, ctx || {});
      if (!opts.length) return;
      var best = null;
      opts.forEach(function (o) {
        var rest = tableAfter.filter(function (e) { return o.uids.indexOf(e.uid) < 0; });
        var lad = R.ladderCandidates(s, rest);
        var plan = R.planPlay(tableAfter, { uid: '?' + s, rank: s }, { captureId: o.id, ladder: lad.length }, ctx || {});
        var n = o.uids.length + lad.length;
        var score = plan.points.pts * 10 + n;
        if (!best || score > best.score) best = { o: o, n: n, lad: lad.length, pts: plan.points.pts, score: score };
      });
      var how = best.o.type === 'suma' ? 'suma ' + best.o.ranks.map(lab).join('+') : 'igualdad';
      items.push({
        rank: s, n: best.n, pts: best.pts, score: best.score,
        text: 'un ' + lab(s) + ' (' + how + (best.lad ? ' + escalera' : '') + (best.o.castigo ? ' · CASTIGO' : (best.o.fall ? ' · caída' : '')) + ')'
      });
      K += kn.unseen[s];
    });
    items.sort(function (a, b) { return b.score - a.score; });
    var n = view.handCounts[pid] || 0;
    var pAny = items.length ? Prob.probAtLeastOne(kn.pool, K, n) : 0;
    return { items: items, pAny: pAny, hand: n };
  }

  /** Posibilidades REALES de una carta, descritas sin elegir ni puntuar «lo mejor». */
  function describeOptions(view, uid) {
    var card = myCard(view, uid);
    if (!card) return [];
    var ctx = { fallUid: view.fallUid, castigoUid: view.castigoUid };
    var out = [];
    var bota = R.planPlay(view.table, card, { captureId: null, ladder: 0 }, ctx);
    out.push({
      key: 'bota', captureId: null, kind: 'bota', ladder: [],
      label: 'No capturar: dejar el ' + lab(card.rank) + ' en la mesa',
      takes: [], leaves: bota.tableAfter.map(function (e) { return e.rank; }), tags: [],
      summary: 'Quedaría en mesa: ' + tableText(bota.tableAfter, 'solo tu carta') + '.'
    });
    R.findCaptureOptions(card.rank, view.table, ctx).forEach(function (o) {
      var rest = view.table.filter(function (e) { return o.uids.indexOf(e.uid) < 0; });
      var lad = R.ladderCandidates(card.rank, rest);
      var plan = R.planPlay(view.table, card, { captureId: o.id, ladder: 0 }, ctx);
      var tags = [];
      if (o.castigo) tags.push('CASTIGO +10'); else if (o.fall) tags.push('CAÍDA +2');
      if (plan.events.limpia && !plan.events.castigo && !plan.events.caida) tags.push('LIMPIA +2');
      out.push({
        key: o.id, captureId: o.id, kind: o.type, ladder: lad.map(function (e) { return e.rank; }),
        label: o.type === 'suma' ? 'Capturar ' + o.ranks.map(lab).join(' + ') + ' (suma)' : 'Capturar el ' + lab(o.ranks[0]) + ' (igualdad)',
        takes: o.ranks.slice(), leaves: plan.tableAfter.map(function (e) { return e.rank; }), tags: tags,
        summary: 'Te llevas ' + plan.capturedUids.length + ' cartas con la tuya. Quedaría: ' + tableText(plan.tableAfter, 'mesa vacía') + '.' +
          (lad.length ? ' Escalera posible: ' + lad.map(function (e) { return lab(e.rank); }).join(' ') + '.' : '')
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
      else {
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
    var text;
    if (top.raw.points.pts > 0) text = 'Alguna jugada puntúa: revisa si hay caída, limpia o castigo disponibles.';
    else if (spread > 1.5) text = 'Fíjate en lo que dejas en la mesa: unas jugadas dejan mucho más que otras al rival.';
    else text = 'Compara cuántas cartas puedes llevarte y cuáles conservarías para después.';
    return { level: 1, text: text, reasons: [], action: null };
  }

  /* --------------------------- evaluación pedagógica --------------------------- */
  function whyDiff(alt, ch) {
    var a = alt.parts || {}, c = ch.parts || {}, pros = [], cons = [];
    if (a.immediate - c.immediate >= 1) pros.push('+' + Math.round(a.immediate - c.immediate) + ' punto(s) más');
    if (c.immediate - a.immediate >= 1) cons.push('menos puntos');
    if (c.risk - a.risk >= 0.5) pros.push('dejaba menos opciones al rival');
    if (a.risk - c.risk >= 0.5) cons.push('dejaba más opciones al rival');
    if (a.cards - c.cards >= 0.3) pros.push('más cartas para el cartón');
    if (c.cards - a.cards >= 0.3) cons.push('menos cartas para el cartón');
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
  function evaluatePlay(entry) {
    if (!entry || !entry.viewBefore) return null;
    var view = entry.viewBefore;
    var list = AI.evaluate(view, 'strong');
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

    var benefit = [];
    if (entry.events.castigo) benefit.push('Cobraste el castigo de ronda: +10.');
    else if (entry.events.caida) benefit.push('Hiciste caída: +2' + (entry.events.limpia ? ' (con limpia no suma más).' : '.'));
    else if (entry.events.limpia) benefit.push('Dejaste la mesa limpia: +2.');
    if (entry.type !== 'bota') benefit.push('Te llevaste ' + entry.capturedUids.length + ' cartas para tu cartón.');
    else benefit.push('Soltaste una carta y conservaste tus capturas.');

    var risk = [];
    var th = threats(view, chosen.raw.tableAfter, view.nextPlayerId,
      entry.type === 'bota' ? { fallUid: entry.uid, castigoUid: entry.forced ? entry.uid : null } : {});
    if (!th.items.length) risk.push({ kind: 'dato', text: 'Dejaste una mesa sin capturas posibles para el rival.' });
    else risk.push({ kind: 'prob', text: 'El rival podría capturar, por ejemplo, con ' + th.items.slice(0, 2).map(function (i) { return i.text; }).join(' o ') +
      '. Estimación: ~' + pct(th.pAny) + ' de que tenga alguna carta con la que pueda capturar algo.' });

    var alts = [];
    list.forEach(function (e) {
      if (e === chosen || alts.length >= 2) return;
      var distinctType = (e.raw.type === 'bota') !== (chosen.raw.type === 'bota');
      var better = best === e && gap >= 0.4;
      if (better || (distinctType && !alts.some(function (x) { return x.type === e.raw.type; }))) {
        alts.push({ label: e.text, type: e.raw.type, why: whyDiff(e, chosen) });
      }
    });
    return {
      verdict: verdict, headline: headline, gap: gap,
      benefit: benefit.slice(0, 2), risk: risk.slice(0, 1), alternatives: alts,
      note: 'Se evalúa con tu información de ese turno, no por lo que pasó después: en el 40 también hay suerte.'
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
    hint: hint, evaluatePlay: evaluatePlay, readPlay: readPlay, threats: threats
  };
});
