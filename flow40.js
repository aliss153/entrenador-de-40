/**
 * flow40.js — controlador de turnos del entrenador (sin DOM).
 *
 * Garantías pedagógicas (cubiertas por tests/experience.test.js):
 *  - El turno de una persona NUNCA se ejecuta solo: no existe ningún temporizador,
 *    ritmo ni método que juegue por ella. Solo `confirm()` lo hace, y solo con una
 *    jugada que ella armó (carta + captura/no captura + escalera).
 *  - La IA espera: con ritmo «paused» solo avanza con `advance()`; con otro ritmo
 *    usa un temporizador, pero jamás durante el turno humano.
 *  - `holdAfterHuman` (modo Aprender): tras confirmar, la IA espera a «Continuar»
 *    aunque el ritmo sea automático, para dar tiempo de leer el resultado.
 *  - La velocidad solo decide cuándo juega la IA; no toca reglas ni turnos humanos.
 *
 * El reloj es inyectable (schedule/cancel) para poder probarlo sin esperas.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  root.Flow40 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  var DELAYS = { slow: 1600, normal: 900, fast: 300 };
  var SPEEDS = ['paused', 'slow', 'normal', 'fast'];

  function create(opts) {
    opts = opts || {};
    var game = opts.game;
    var speed = SPEEDS.indexOf(opts.speed) >= 0 ? opts.speed : 'paused';   // por defecto: pausado
    var hold = !!opts.holdAfterHuman;
    var handPause = opts.handPause !== false;
    var handoff = !!opts.handoff;                   // 2 vs 2 con persona en el mismo dispositivo
    var schedule = opts.schedule || function (fn, ms) { return setTimeout(fn, ms); };
    var cancel = opts.cancel || function (h) { clearTimeout(h); };
    var listener = opts.onChange || function () {};

    var handle = null;       // temporizador de la IA (nunca para humanos)
    var held = false;        // esperando «Continuar» tras la jugada humana
    var revealedFor = null;  // handoff: quién confirmó ver su mano
    var draft = null;        // jugada humana en preparación (no toca la partida)
    var lastHumanEntry = null;

    function S() { return game.getState(); }
    function actor() { return game.currentPlayer(); }
    function playing() { return S().phase === 'playing'; }
    function isHandEnd() { return S().phase === 'hand_end'; }
    function isHumanTurn() { var a = actor(); return !!(playing() && a && a.human); }
    function isAiTurn() { var a = actor(); return !!(playing() && a && !a.human); }
    function needsReveal() { var a = actor(); return !!(handoff && isHumanTurn() && revealedFor !== a.id); }
    function emit(type) { listener({ type: type, status: status() }); }

    function clearTimer() { if (handle !== null) { cancel(handle); handle = null; } }

    /** Programa a la IA solo si corresponde: es su turno, hay ritmo automático y no hay espera. */
    function scheduleAi() {
      clearTimer();
      if (!isAiTurn() || speed === 'paused' || held) return;
      handle = schedule(function () { handle = null; tick(); }, DELAYS[speed]);
    }

    function tick() {
      if (!isAiTurn()) return null;           // jamás actúa en el turno humano
      if (speed === 'paused' || held) return null;   // pausado / esperando «Continuar»: solo avanza con advance()
      return playAi();
    }

    function playAi() {
      clearTimer();
      var r = game.aiMove();
      afterMove();
      return r;
    }

    function afterMove() {
      draft = null;
      if (!isHumanTurn()) revealedFor = null;
      if (isHandEnd() && !handPause && typeof game.nextHand === 'function') {
        game.nextHand();
      }
      scheduleAi();
      emit('move');
    }

    /* ----------------------------- estado visible ----------------------------- */
    function status() {
      var a = playing() ? actor() : null;
      var human = !!(a && a.human);
      var waitingAi = !!(a && !a.human);
      var he = isHandEnd();
      return {
        phase: S().phase,
        actorId: a ? a.id : null,
        actorName: a ? a.name : null,
        humanTurn: human,
        aiTurn: waitingAi,
        handEnd: he,
        handPause: handPause,
        canContinueHand: he,
        speed: speed,
        held: held,
        needsReveal: needsReveal(),
        // La IA espera un clic (pausado o tras la jugada humana) o un temporizador; en fin de mano espera continuar.
        waiting: he ? 'hand-end' : (!a ? 'none' : (human ? 'human' : (speed === 'paused' || held ? 'click' : 'timer'))),
        canAdvance: waitingAi,
        canConfirm: human && !needsReveal() && !!draft && draft.captureId !== undefined
      };
    }

    function continueHand() {
      if (!isHandEnd() || typeof game.nextHand !== 'function') return { ok: false, reason: 'not-hand-end' };
      clearTimer();
      draft = null; held = false; revealedFor = null;
      var r = game.nextHand();
      scheduleAi();
      emit('hand');
      return r;
    }

    function setHandPause(on) {
      handPause = !!on;
      if (!handPause && isHandEnd()) return continueHand();
      emit('hand-pause');
      return true;
    }

    /* ------------------------------ control de la IA ------------------------------ */
    /** «Avanzar»/«Continuar»: juega UNA jugada de la IA. Nunca juega por una persona. */
    function advance() {
      held = false;
      if (!isAiTurn()) return { ok: false, reason: isHumanTurn() ? 'human-turn' : 'finished' };
      var r = playAi();
      return r && r.ok ? r : { ok: false, reason: 'ai-failed' };
    }

    function setSpeed(next) {
      if (SPEEDS.indexOf(next) < 0) return false;
      speed = next;
      scheduleAi();      // no hace nada si es turno humano
      emit('speed');
      return true;
    }

    function setHold(on) { hold = !!on; if (!hold) { held = false; scheduleAi(); } emit('hold'); }

    /* --------------------------- jugada humana (borrador) --------------------------- */
    function humanReady() { return isHumanTurn() && !needsReveal(); }

    function reveal() {
      if (!handoff || !isHumanTurn()) return false;
      revealedFor = actor().id;
      emit('reveal');
      return true;
    }

    /** Elegir una carta NO ejecuta nada: solo abre el análisis. */
    function select(uid) {
      if (!humanReady()) return { ok: false, reason: 'not-your-turn' };
      if (game.legalUids(actor().id).indexOf(uid) < 0) return { ok: false, reason: 'illegal-card' };
      var opts2 = game.options(uid) || [];
      // Sin capturas posibles solo existe botar: queda elegido, pero igual hay que confirmar.
      draft = { uid: uid, captureId: opts2.length ? undefined : null, ladder: 0 };
      emit('draft');
      return { ok: true, options: opts2, draft: draftCopy() };
    }

    /** captureId: id de una captura, o null para «no capturar». */
    function choose(captureId) {
      if (!humanReady() || !draft) return { ok: false, reason: 'no-card' };
      if (captureId !== null) {
        var found = (game.options(draft.uid) || []).filter(function (o) { return o.id === captureId; })[0];
        if (!found) return { ok: false, reason: 'invalid-capture' };
      }
      draft.captureId = captureId;
      draft.ladder = 0;
      emit('draft');
      return { ok: true, draft: draftCopy() };
    }

    /** Longitud de la escalera (0 = detenerse). Solo tras elegir una captura. */
    function setLadder(n) {
      if (!humanReady() || !draft || !draft.captureId) return { ok: false, reason: 'no-capture' };
      var opt = (game.options(draft.uid) || []).filter(function (o) { return o.id === draft.captureId; })[0];
      if (!opt || n < 0 || n > opt.ladder.length) return { ok: false, reason: 'invalid-ladder' };
      draft.ladder = n | 0;
      emit('draft');
      return { ok: true, draft: draftCopy() };
    }

    function clearDraft() { draft = null; emit('draft'); }
    function draftCopy() { return draft ? { uid: draft.uid, captureId: draft.captureId, ladder: draft.ladder } : null; }

    function preview() {
      if (!draft || draft.captureId === undefined) return null;
      var p = game.preview({ uid: draft.uid, captureId: draft.captureId, ladder: draft.ladder });
      return p && p.ok ? p : null;
    }

    /** ÚNICO camino que ejecuta una jugada humana: requiere un borrador completo. */
    function confirm() {
      if (!humanReady()) return { ok: false, reason: 'not-your-turn' };
      if (!draft || draft.captureId === undefined) return { ok: false, reason: 'incomplete' };
      var r = game.play({ uid: draft.uid, captureId: draft.captureId, ladder: draft.ladder });
      if (!r.ok) return r;
      lastHumanEntry = r.entry;
      revealedFor = null;
      held = hold && isAiTurn();
      afterMove();
      return r;
    }

    function undo() {
      var ok = game.undo();
      clearTimer();
      held = false; draft = null; revealedFor = null;
      emit('undo');
      return ok;
    }

    function setGame(g, o) {
      clearTimer();
      game = g; draft = null; held = false; revealedFor = null; lastHumanEntry = null;
      if (o && o.speed && SPEEDS.indexOf(o.speed) >= 0) speed = o.speed;
      if (o && o.holdAfterHuman !== undefined) hold = !!o.holdAfterHuman;
      if (o && o.handPause !== undefined) handPause = !!o.handPause;
      if (o && o.handoff !== undefined) handoff = !!o.handoff;
      scheduleAi();
      emit('new');
    }

    function destroy() { clearTimer(); }

    // Arranque: si empieza la IA y el ritmo es automático, se programa; si es pausado, espera.
    scheduleAi();

    return {
      status: status, advance: advance, setSpeed: setSpeed, setHold: setHold,
      continueHand: continueHand, setHandPause: setHandPause, getHandPause: function () { return handPause; },
      select: select, choose: choose, setLadder: setLadder, clearDraft: clearDraft, preview: preview, confirm: confirm,
      reveal: reveal, undo: undo, setGame: setGame, destroy: destroy,
      getDraft: draftCopy, getSpeed: function () { return speed; },
      getLastHumanEntry: function () { return lastHumanEntry; },
      hasPendingTimer: function () { return handle !== null; },
      // Para depuración/pruebas: ejecuta el temporizador pendiente (nunca actúa en turno humano).
      tick: tick
    };
  }

  return { create: create, SPEEDS: SPEEDS, DELAYS: DELAYS };
});
