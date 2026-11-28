/**
 * tutorial40.js — currículo interactivo en 7 módulos sobre el motor real (sin DOM).
 *
 * No duplica ninguna regla del 40: cada paso configura una escena determinista
 * mediante `Game40.setup(spec)` y valida únicamente el resultado devuelto por
 * `Game40.play()` / estado de partida.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  root.Tutorial40 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var STEPS = [
    {
      id: 'm1-objetivo',
      moduleIndex: 1,
      moduleCount: 7,
      moduleTitle: 'Objetivo y primera jugada',
      stepLabel: 'Módulo 1 de 7 · Tu primera jugada',
      prompt: 'El objetivo es llegar a 40 puntos. Los palos (oros, copas, espadas, bastos) son solo decorativos. Elige cualquier carta de tu mano y confirma para dejarla en la mesa.',
      goal: 'Bota una carta a la mesa y pulsa Confirmar jugada.',
      setupSpec: {
        hands: { yo: ['Q', '5', '3'], rival: ['2', 'K'] },
        table: [],
        turn: 'yo',
        scores: { A: 0, B: 0 }
      },
      check: function (entry) { return !!(entry && entry.type === 'bota'); },
      onWrong: 'En este primer paso la mesa está vacía: selecciona una carta y pulsa Confirmar jugada.',
      successText: '¡Perfecto! Nada se juega hasta que confirmas y nunca hay límite de tiempo para pensar.'
    },
    {
      id: 'm2a-igualdad',
      moduleIndex: 2,
      moduleCount: 7,
      moduleTitle: 'Capturar: Igualdad y Suma',
      stepLabel: 'Módulo 2 de 7 · Igualdad',
      prompt: 'Puedes capturar cartas de la mesa, aunque nunca es obligatorio. La forma más directa es por igualdad: selecciona tu 6 para llevarte el 6 de la mesa.',
      goal: 'Captura el 6 por igualdad.',
      setupSpec: {
        hands: { yo: ['6', 'K'], rival: ['2', 'Q'] },
        table: ['6', '3', '4', 'J'],
        turn: 'yo',
        scores: { A: 0, B: 0 }
      },
      check: function (entry) { return !!(entry && entry.type === 'igualdad' && entry.rank === '6'); },
      onWrong: 'Aunque también puedes elegir no capturar, aquí practicamos la igualdad: selecciona el 6 y elige «Capturar el 6 (igualdad)».',
      successText: '¡Bien! Con igualdad te llevas una carta del mismo valor junto con la tuya.'
    },
    {
      id: 'm2b-suma',
      moduleIndex: 2,
      moduleCount: 7,
      moduleTitle: 'Capturar: Igualdad y Suma',
      stepLabel: 'Módulo 2 de 7 · Suma (As = 1, figuras no suman)',
      prompt: 'También puedes capturar exactamente DOS cartas numéricas que sumen el valor de la tuya. El As vale 1 y las figuras (J, Q, K) nunca suman. Usa tu 6 para capturar 5 + As.',
      goal: 'Captura 5 + As por suma usando el 6.',
      setupSpec: {
        hands: { yo: ['6', 'K'], rival: ['2', '3'] },
        table: ['5', 'A', 'J'],
        turn: 'yo',
        scores: { A: 0, B: 0 }
      },
      check: function (entry) { return !!(entry && entry.type === 'suma' && entry.rank === '6'); },
      onWrong: 'Selecciona tu 6 y elige «Capturar 5 + As (suma)». Recuerda: As vale 1 y J, Q, K no suman.',
      successText: '¡Exacto! 5 + 1 = 6. Nunca se permiten sumas de tres cartas ni usar figuras.'
    },
    {
      id: 'm3-escalera',
      moduleIndex: 3,
      moduleCount: 7,
      moduleTitle: 'La Escalera y el salto 7 → J',
      stepLabel: 'Módulo 3 de 7 · Escalera opcional',
      prompt: 'Tras capturar, puedes recoger cartas consecutivas superiores en orden A→2→…→7→J→Q→K (del 7 salta directo a la J). Captura el 6 y toca al menos los escalones 7 y J.',
      goal: 'Captura el 6 y continúa la escalera al menos hasta la J.',
      setupSpec: {
        hands: { yo: ['6', '2'], rival: ['A', '3'] },
        table: ['6', '7', 'J', 'Q'],
        turn: 'yo',
        scores: { A: 0, B: 0 }
      },
      check: function (entry) { return !!(entry && entry.type !== 'bota' && entry.ladder >= 2); },
      onWrong: 'Después de elegir «Capturar el 6 (igualdad)», toca los botones de escalera 7 y J (o hasta Q) antes de confirmar.',
      successText: '¡Excelente! La escalera siempre es opcional y puedes detenerte en el paso que prefieras.'
    },
    {
      id: 'm4-caida',
      moduleIndex: 4,
      moduleCount: 7,
      moduleTitle: 'La Caída (+2)',
      stepLabel: 'Módulo 4 de 7 · Caída sobre carta recién botada',
      prompt: 'El rival acaba de botar un 5 (marcado como «recién botada»). Hay otro 5 viejo en la mesa. Selecciona tu 5 y elige la opción etiquetada como CAÍDA +2.',
      goal: 'Consigue +2 puntos capturando el 5 recién botado.',
      setupSpec: {
        hands: { yo: ['5', 'K'], rival: ['A', '2'] },
        table: ['5', '5', 'Q'],
        lastThrown: { tableIndex: 0, playerId: 'rival' },
        turn: 'yo',
        scores: { A: 0, B: 0 }
      },
      check: function (entry) { return !!(entry && entry.events && entry.events.caida); },
      onWrong: 'Solo capturar por igualdad la carta recién botada por el rival da caída (+2). Elige la opción marcada con CAÍDA +2.',
      successText: '¡Caída! Ganaste +2 puntos. Si hubieras tomado el 5 viejo, habría valido 0 puntos.'
    },
    {
      id: 'm5a-limpia',
      moduleIndex: 5,
      moduleCount: 7,
      moduleTitle: 'La Limpia y Caída + Limpia',
      stepLabel: 'Módulo 5 de 7 · Limpia (+2)',
      prompt: 'Si tras capturar (y seguir tu escalera) la mesa queda completamente vacía, haces LIMPIA (+2). Captura 3 + 4 con tu 7 para vaciar la mesa.',
      goal: 'Deja la mesa vacía capturando 3 + 4.',
      setupSpec: {
        hands: { yo: ['7', 'K'], rival: ['A', '2'] },
        table: ['3', '4'],
        turn: 'yo',
        scores: { A: 2, B: 0 }
      },
      check: function (entry) { return !!(entry && entry.events && entry.events.limpia); },
      onWrong: 'Selecciona el 7 y elige «Capturar 3 + 4 (suma)» para dejar la mesa vacía y sumar +2.',
      successText: '¡Limpia! Al vaciar la mesa capturando sumas +2 puntos (botar sobre mesa vacía no da limpia).'
    },
    {
      id: 'm5b-caida-limpia',
      moduleIndex: 5,
      moduleCount: 7,
      moduleTitle: 'La Limpia y Caída + Limpia',
      stepLabel: 'Módulo 5 de 7 · Caída + Limpia = +2 en total',
      prompt: 'El rival acaba de botar un 4 en mesa casi vacía. Si haces caída y limpia al mismo tiempo, en este reglamento suman +2 en total (nunca +4). Captura el 4 para comprobarlo.',
      goal: 'Haz caída + limpia sobre el 4.',
      setupSpec: {
        hands: { yo: ['4', 'K'], rival: ['A', '2'] },
        table: ['4'],
        lastThrown: { tableIndex: 0, playerId: 'rival' },
        turn: 'yo',
        scores: { A: 4, B: 0 }
      },
      check: function (entry) { return !!(entry && entry.events && entry.events.caida && entry.events.limpia); },
      onWrong: 'Elige tu 4 y captura el 4 recién botado de la mesa.',
      successText: '¡Comprobado! Pasaste de 4 a 6 puntos (+2 en total por caída y limpia simultáneas).'
    },
    {
      id: 'm6a-carton',
      moduleIndex: 6,
      moduleCount: 7,
      moduleTitle: 'Cartón, Perros y Ronda',
      stepLabel: 'Módulo 6 de 7 · Cartón (20+ cartas) y Perros',
      prompt: 'Al final de la mano, cada equipo con 20 o más cartas capturadas gana puntos de Cartón. Llevas 19 cartas: captura el 5 para alcanzar 21 cartas (+8 de cartón) y ver el resumen de Fin de Mano y los perros voltearse en 10 puntos.',
      goal: 'Captura el 5 para cerrar la mano con Cartón.',
      setupSpec: {
        hands: { yo: ['5'] },
        table: ['5'],
        turn: 'yo',
        deal: 4,
        dealer: 1,
        captured: { yo: 19, rival: 8 },
        scores: { A: 4, B: 2 }
      },
      check: function (entry, state) { return !!(entry && entry.type !== 'bota' && state && state.phase === 'hand_end'); },
      onWrong: 'Captura el 5 para llegar a 21 cartas capturadas antes de que acabe la mano.',
      successText: '¡Cartón +8! Tenías 4 puntos y al llegar a 12 en el marcador se volteó un perro de 10 y quedó uno visible de 2.'
    },
    {
      id: 'm6b-ronda',
      moduleIndex: 6,
      moduleCount: 7,
      moduleTitle: 'Cartón, Perros y Ronda',
      stepLabel: 'Módulo 6 de 7 · Ronda y Castigo (+10)',
      prompt: 'Con 3 cartas iguales al repartir anuncias Ronda (+2) y en tu primer turno debes jugar una de ellas (botarla o capturar con ella). Si la botas y el rival la iguala enseguida, cobra Castigo (+10). Juega un 4.',
      goal: 'Juega uno de los 4 obligatorios de tu ronda.',
      setupSpec: {
        hands: { yo: ['4', '4', '4', 'K', 'Q'], rival: ['4', 'A', '2'] },
        table: ['J'],
        turn: 'yo',
        forcedRank: { yo: '4' },
        rondas: [{ playerId: 'yo', rank: '4', holdsRemaining: 3, status: 'activa' }],
        scores: { A: 14, B: 2 }
      },
      check: function (entry) { return !!(entry && entry.rank === '4'); },
      onWrong: 'Por la ronda anunciada, solo puedes jugar un 4 en este primer turno.',
      successText: '¡Bien! Con 4 cartas iguales al repartir la victoria es automática sin importar el marcador.'
    },
    {
      id: 'm7-regla38',
      moduleIndex: 7,
      moduleCount: 7,
      moduleTitle: 'Umbral 30, Regla de 38 y Victoria',
      stepLabel: 'Módulo 7 de 7 · Regla de 38 y cómo se gana',
      prompt: 'Desde 30 puntos ya no hay cartón. Estás en 38: aquí la limpia y el cartón no suman, ¡solo una CAÍDA (o castigo) te lleva a 40 y gana! El rival recién botó un 6: cóbrale la caída.',
      goal: 'Captura el 6 recién botado para hacer caída desde 38 y ganar en 40.',
      setupSpec: {
        hands: { yo: ['6', '7'], rival: ['A', '2'] },
        table: ['6', '3', '4'],
        lastThrown: { tableIndex: 0, playerId: 'rival' },
        turn: 'yo',
        scores: { A: 38, B: 34 }
      },
      check: function (entry, state) { return !!(entry && entry.events && entry.events.caida && state && state.phase === 'finished'); },
      onWrong: 'Si capturas 3 + 4 con tu 7 no habrá caída y seguirás en 38. Elige el 6 para capturar el 6 recién botado y ganar.',
      successText: '¡Victoria en 40! Ya dominas todas las reglas fundamentales del 40 ecuatoriano.'
    }
  ];

  function createSession(Game40) {
    var idx = 0;
    var game = null;
    var status = 'ready'; // 'ready' | 'wrong' | 'passed' | 'done'
    var feedback = '';

    function loadStep(i) {
      idx = Math.max(0, Math.min(STEPS.length - 1, i));
      var st = STEPS[idx];
      game = Game40.create({
        mode: '1v1', seed: 1, empty: true, humans: ['yo'],
        level: 'basic', pauseBetweenHands: true
      });
      game.setup(st.setupSpec);
      status = 'ready';
      feedback = '';
      return current();
    }

    function current() {
      return {
        index: idx,
        total: STEPS.length,
        step: STEPS[idx],
        status: status,
        feedback: feedback,
        isLast: idx === STEPS.length - 1,
        game: game
      };
    }

    function evaluateEntry(entry) {
      var st = STEPS[idx];
      var state = game.getState();
      if (st.check(entry, state)) {
        status = idx === STEPS.length - 1 ? 'done' : 'passed';
        feedback = st.successText;
        return { passed: true, done: status === 'done', feedback: feedback, step: st };
      }
      status = 'wrong';
      feedback = st.onWrong;
      return { passed: false, done: false, feedback: feedback, step: st };
    }

    function retry() {
      return loadStep(idx);
    }

    function next() {
      if (idx + 1 >= STEPS.length) {
        status = 'done';
        return current();
      }
      return loadStep(idx + 1);
    }

    function prev() {
      return loadStep(idx - 1);
    }

    loadStep(0);

    return {
      current: current,
      loadStep: loadStep,
      evaluateEntry: evaluateEntry,
      retry: retry,
      next: next,
      prev: prev,
      getGame: function () { return game; }
    };
  }

  return {
    STEPS: STEPS,
    createSession: createSession
  };
});
