/**
 * rules40.js — reglas PURAS del 40 ecuatoriano (sin DOM, sin estado global).
 *
 * Fuente de verdad: reglas confirmadas por la usuaria (ver README, sección
 * «Reglas implementadas»). Todo aquí son funciones deterministas que reciben
 * datos y devuelven datos; el estado de la partida vive en game40.js.
 *
 * Estructuras:
 *   carta     {uid, rank}                  rank ∈ A,2..7,J,Q,K
 *   mesa      [carta, ...]                 (el orden físico no importa para las reglas)
 *   ctx       {fallUid, castigoUid}        uid de la carta que daría caída / castigo
 *   acción    {uid, captureId, ladder}     captureId=null → botar sin capturar
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  root.Rules40 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var RANKS = ['A', '2', '3', '4', '5', '6', '7', 'J', 'Q', 'K'];
  var ORDER = {};
  RANKS.forEach(function (r, i) { ORDER[r] = i; });
  // A vale 1; J, Q y K son figuras y no participan en sumas.
  var VALUE = { A: 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7 };
  var LABEL = { A: 'As', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', J: 'J', Q: 'Q', K: 'K' };

  var TARGET = 40;          // se gana al llegar a 40
  var CARTON_CUTOFF = 30;   // desde 30 puntos ya no se genera cartón
  var GUARD_38 = 38;        // a los 38 solo caída (o castigo / ronda de cuatro) puede ganar
  // Los eventos que SÍ pueden puntuar/ganar estando en 38 o más.
  var UNGUARDED = { caida: true, castigo: true };

  function isNumeric(rank) { return VALUE[rank] !== undefined; }
  function isFace(rank) { return rank === 'J' || rank === 'Q' || rank === 'K'; }
  function label(rank) { return LABEL[rank] || String(rank); }

  /* ------------------------------------------------------------------ *
   * Baraja y azar (determinista por semilla)
   * ------------------------------------------------------------------ */

  /** 40 cartas: 4 copias de cada valor. uid = «valor-copia». */
  function buildDeck() {
    var cards = [];
    RANKS.forEach(function (rank) {
      for (var n = 1; n <= 4; n++) cards.push({ uid: rank + '-' + n, rank: rank });
    });
    return cards;
  }

  /** mulberry32 sobre un objeto {rng:number}; muta o.rng y devuelve [0,1). */
  function rngNext(o) {
    var a = (o.rng | 0);
    a = (a + 0x6D2B79F5) | 0;
    o.rng = a;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function shuffle(arr, o) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rngNext(o) * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /* ------------------------------------------------------------------ *
   * Capturas: igualdad, suma, escalera
   * ------------------------------------------------------------------ */

  /**
   * Opciones de captura (igualdad o suma) de una carta de valor `rank`.
   * - Igualdad: una carta del mismo valor. Si hay dos iguales solo se captura
   *   una; se ofrecen dos opciones únicamente cuando una de ellas es la carta
   *   que daría caída (la elección importa), si no, una sola.
   * - Suma: exactamente DOS cartas numéricas (A=1) cuya suma sea el valor de la
   *   carta jugada. J, Q y K no suman; la carta jugada debe ser numérica.
   * Las opciones de suma equivalentes (mismos valores) se muestran una vez.
   */
  function findCaptureOptions(rank, table, ctx) {
    ctx = ctx || {};
    var fallUid = ctx.fallUid || null;
    var castigoUid = ctx.castigoUid || null;
    var opts = [];
    var fallCard = null, other = null;
    table.forEach(function (e) {
      if (e.rank !== rank) return;
      if (e.uid === fallUid) fallCard = e;
      else if (!other) other = e;
    });
    if (fallCard) {
      opts.push({ id: 'ig:' + fallCard.uid, type: 'igualdad', uids: [fallCard.uid], ranks: [rank], fall: true, castigo: fallCard.uid === castigoUid });
    }
    if (other) {
      opts.push({ id: 'ig:' + other.uid, type: 'igualdad', uids: [other.uid], ranks: [rank], fall: false, castigo: false });
    }
    if (isNumeric(rank) && VALUE[rank] >= 2) {
      var seen = {};
      for (var i = 0; i < table.length; i++) {
        for (var j = i + 1; j < table.length; j++) {
          var a = table[i], b = table[j];
          if (!isNumeric(a.rank) || !isNumeric(b.rank)) continue;
          if (VALUE[a.rank] + VALUE[b.rank] !== VALUE[rank]) continue;
          var pair = VALUE[a.rank] <= VALUE[b.rank] ? [a, b] : [b, a];
          var key = pair[0].rank + '+' + pair[1].rank;
          if (seen[key]) continue;
          seen[key] = true;
          opts.push({
            id: 'su:' + pair[0].uid + '+' + pair[1].uid, type: 'suma',
            uids: [pair[0].uid, pair[1].uid], ranks: [pair[0].rank, pair[1].rank],
            fall: false, castigo: false
          });
        }
      }
    }
    return opts;
  }

  /**
   * Escalera posible tras una captura: valores consecutivos SUPERIORES a la
   * carta jugada (A→2→…→7→J→Q→K, sin volver a A), una copia por valor, sin
   * importar el orden físico en la mesa. Se detiene al faltar un valor.
   * Devuelve la lista ordenada de cartas que se pueden recoger paso a paso.
   */
  function ladderCandidates(playedRank, table, excludeUids) {
    var ex = {};
    (excludeUids || []).forEach(function (u) { ex[u] = true; });
    var out = [];
    for (var i = ORDER[playedRank] + 1; i < RANKS.length; i++) {
      var found = null;
      for (var k = 0; k < table.length; k++) {
        if (!ex[table[k].uid] && table[k].rank === RANKS[i]) { found = table[k]; break; }
      }
      if (!found) break;
      out.push(found);
    }
    return out;
  }

  /** Puntos de una jugada según los eventos (variante B: caída+limpia = +2). */
  function playPoints(ev) {
    if (ev.castigo) return { pts: 10, kind: 'castigo' };   // 10 en total, sin sumar caída
    if (ev.caida) return { pts: 2, kind: 'caida' };        // con limpia simultánea sigue siendo +2
    if (ev.limpia) return { pts: 2, kind: 'limpia' };
    return { pts: 0, kind: null };
  }

  /**
   * Resuelve una jugada sin mutar nada.
   * @param table  cartas visibles en mesa antes de jugar
   * @param card   carta jugada {uid, rank}
   * @param action {captureId, ladder}
   * @param ctx    {fallUid, castigoUid}
   */
  function planPlay(table, card, action, ctx) {
    action = action || {};
    var ladderN = action.ladder | 0;
    if (!action.captureId) {
      if (ladderN > 0) return { ok: false, error: 'La escalera requiere una captura previa.' };
      return {
        ok: true, type: 'bota', option: null, capturedUids: [], tableTaken: [], ladderUids: [],
        tableAfter: table.concat([{ uid: card.uid, rank: card.rank }]),
        events: { caida: false, castigo: false, limpia: false }, points: { pts: 0, kind: null }
      };
    }
    var opt = null;
    findCaptureOptions(card.rank, table, ctx).forEach(function (o) { if (o.id === action.captureId) opt = o; });
    if (!opt) return { ok: false, error: 'Captura no válida: ' + action.captureId };

    var remaining = table.filter(function (e) { return opt.uids.indexOf(e.uid) < 0; });
    var lad = ladderCandidates(card.rank, remaining);
    if (ladderN < 0 || ladderN > lad.length) {
      return { ok: false, error: 'Escalera no válida: pide ' + ladderN + ' y hay ' + lad.length + '.' };
    }
    var ladderUids = lad.slice(0, ladderN).map(function (e) { return e.uid; });
    var taken = opt.uids.concat(ladderUids);
    var after = table.filter(function (e) { return taken.indexOf(e.uid) < 0; });
    var caida = opt.type === 'igualdad' && opt.fall === true;
    var events = {
      caida: caida,
      castigo: caida && opt.castigo === true,
      limpia: after.length === 0
    };
    return {
      ok: true, type: opt.type, option: opt,
      capturedUids: [card.uid].concat(taken), tableTaken: taken, ladderUids: ladderUids,
      tableAfter: after, events: events, points: playPoints(events)
    };
  }

  /**
   * Todas las acciones legales de una mano (botar, y cada captura con cada
   * longitud de escalera). `legalUids` restringe las cartas (p. ej. ronda).
   */
  function enumerateActions(hand, table, ctx, legalUids) {
    var out = [];
    hand.forEach(function (card) {
      if (legalUids && legalUids.indexOf(card.uid) < 0) return;
      function push(captureId, ladder) {
        var plan = planPlay(table, card, { captureId: captureId, ladder: ladder }, ctx);
        if (!plan.ok) return;
        out.push({
          uid: card.uid, rank: card.rank, captureId: captureId, ladder: ladder,
          type: plan.type, option: plan.option, capturedUids: plan.capturedUids,
          tableTaken: plan.tableTaken, ladderUids: plan.ladderUids, tableAfter: plan.tableAfter,
          events: plan.events, points: plan.points
        });
      }
      push(null, 0);
      findCaptureOptions(card.rank, table, ctx).forEach(function (opt) {
        var remaining = table.filter(function (e) { return opt.uids.indexOf(e.uid) < 0; });
        var lad = ladderCandidates(card.rank, remaining);
        for (var k = 0; k <= lad.length; k++) push(opt.id, k);
      });
    });
    return out;
  }

  /* ------------------------------------------------------------------ *
   * Ronda («dos por guapo»)
   * ------------------------------------------------------------------ */

  /** Ronda en una mano: {rank,count} si hay 3 (ronda) o 4 (victoria) iguales. */
  function detectRonda(ranks) {
    var counts = {};
    ranks.forEach(function (r) { counts[r] = (counts[r] || 0) + 1; });
    var best = null;
    Object.keys(counts).forEach(function (r) {
      if (counts[r] >= 3 && (!best || counts[r] > best.count)) best = { rank: r, count: counts[r] };
    });
    return best;
  }

  /* ------------------------------------------------------------------ *
   * Cartón y puntaje
   * ------------------------------------------------------------------ */

  /**
   * Cartón por cartas capturadas: <20 → 0; ≥20 → base 6 + (n−20); si la base
   * es impar se sube al siguiente par.  20→6, 21→8, 22→8, 23→10 … 29→16.
   */
  function cartonPoints(cards) {
    if (cards < 20) return 0;
    var base = 6 + (cards - 20);
    if (base % 2 === 1) base += 1;
    return base;
  }

  /** Un equipo con 30 o más puntos deja de generar cartón. */
  function cartonApplies(score) { return score < CARTON_CUTOFF; }

  /**
   * Aplica puntos respetando la regla de 38 y el umbral de victoria.
   * kind: 'ronda' | 'caida' | 'limpia' | 'castigo' | 'carton' | 'ronda4'.
   *  - ronda4 (cuatro iguales): victoria automática, no altera el marcador.
   *  - Con 38 o más solo caída y castigo puntúan (y pueden ganar). Los demás
   *    eventos se IGNORAN (supuesto documentado: no hay 40 «sin ganar»).
   *  - El puntaje real se conserva (sin tope de 40): 32 + castigo 10 = 42.
   */
  function addPoints(score, pts, kind) {
    if (kind === 'ronda4') return { score: score, applied: 0, ignored: false, won: true, reason: 'ronda4' };
    if (!(pts > 0)) return { score: score, applied: 0, ignored: false, won: false };
    if (score >= GUARD_38 && !UNGUARDED[kind]) {
      return { score: score, applied: 0, ignored: true, won: false, reason: 'regla38' };
    }
    var ns = score + pts;
    return { score: ns, applied: pts, ignored: false, won: ns >= TARGET };
  }

  return {
    RANKS: RANKS, ORDER: ORDER, VALUE: VALUE, TARGET: TARGET, CARTON_CUTOFF: CARTON_CUTOFF, GUARD_38: GUARD_38,
    isNumeric: isNumeric, isFace: isFace, label: label,
    buildDeck: buildDeck, rngNext: rngNext, shuffle: shuffle,
    findCaptureOptions: findCaptureOptions, ladderCandidates: ladderCandidates,
    playPoints: playPoints, planPlay: planPlay, enumerateActions: enumerateActions,
    detectRonda: detectRonda, cartonPoints: cartonPoints, cartonApplies: cartonApplies, addPoints: addPoints
  };
});
