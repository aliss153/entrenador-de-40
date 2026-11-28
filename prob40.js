/**
 * prob40.js — datos de valores y matemática de probabilidades (sin DOM).
 *
 * Extraído tal cual de la antigua cabecera de sim40-core.js para que la
 * calculadora conserve sus funciones globales: CARD_RANKS, combinations,
 * calcAtLeastOneProb y formatProb (se publican también como globales).
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  root.Prob40 = api;
  // Compatibilidad: la calculadora usa estos nombres como globales.
  root.CARD_RANKS = api.CARD_RANKS;
  root.combinations = api.combinations;
  root.calcAtLeastOneProb = api.calcAtLeastOneProb;
  root.formatProb = api.formatProb;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  /**
   * Los 10 valores del 40 ecuatoriano con su sistema nemotécnico
   * (A a 7, J, Q, K — 4 copias por valor = 40 cartas).
   */
  var CARD_RANKS = [
    { id: 'A', label: 'As', nextRank: '2', isFace: false, mnemonicIcon: '🕯️', mnemonicName: 'Vela',     mnemonicHint: '1 vela encendida' },
    { id: '2', label: '2',  nextRank: '3', isFace: false, mnemonicIcon: '🦆', mnemonicName: 'Pato',     mnemonicHint: 'Cuello de pato' },
    { id: '3', label: '3',  nextRank: '4', isFace: false, mnemonicIcon: '🔱', mnemonicName: 'Tridente', mnemonicHint: '3 puntas' },
    { id: '4', label: '4',  nextRank: '5', isFace: false, mnemonicIcon: '⛵', mnemonicName: 'Velero',   mnemonicHint: 'Vela triangular' },
    { id: '5', label: '5',  nextRank: '6', isFace: false, mnemonicIcon: '🪝', mnemonicName: 'Garfio',   mnemonicHint: 'Garfio pirata' },
    { id: '6', label: '6',  nextRank: '7', isFace: false, mnemonicIcon: '🪈', mnemonicName: 'Silbato',  mnemonicHint: 'Silbato redondo' },
    { id: '7', label: '7',  nextRank: 'J', isFace: false, mnemonicIcon: '🪓', mnemonicName: 'Hacha',    mnemonicHint: '¡Salta a la J!' },
    { id: 'J', label: 'J',  nextRank: 'Q', isFace: true,  mnemonicIcon: '🎣', mnemonicName: 'Anzuelo',  mnemonicHint: 'Orden: 7 → J → Q' },
    { id: 'Q', label: 'Q',  nextRank: 'K', isFace: true,  mnemonicIcon: '🔍', mnemonicName: 'Lupa',     mnemonicHint: 'Orden: J → Q → K' },
    { id: 'K', label: 'K',  nextRank: null, isFace: true, mnemonicIcon: '👑', mnemonicName: 'Corona',   mnemonicHint: 'Último valor de la escalera' }
  ];

  /** Cálculo combinatorio exacto: C(n, k). */
  function combinations(n, k) {
    if (k < 0 || k > n) return 0;
    if (k === 0 || k === n) return 1;
    if (k > n / 2) k = n - k;
    var res = 1;
    for (var i = 1; i <= k; i++) {
      res = (res * (n - i + 1)) / i;
    }
    return res;
  }

  /**
   * Probabilidad hipergeométrica (en %) de que un jugador con `handSize`
   * cartas tenga AL MENOS 1 copia de un valor del que quedan `remainingCopies`
   * dentro de `unseenPool` cartas desconocidas.
   * P(X >= 1) = 1 - C(N - K, n) / C(N, n)
   */
  function calcAtLeastOneProb(unseenPool, remainingCopies, handSize) {
    if (remainingCopies <= 0 || handSize <= 0 || unseenPool <= 0) return 0;
    if (remainingCopies >= unseenPool) return 100;
    if (handSize > unseenPool) handSize = unseenPool;

    var nonTargetCards = unseenPool - remainingCopies;
    if (handSize > nonTargetCards) return 100;

    var waysWithZero = combinations(nonTargetCards, handSize);
    var totalWays = combinations(unseenPool, handSize);
    if (totalWays === 0) return 0;

    var probAtLeastOne = (1 - waysWithZero / totalWays) * 100;
    return Math.min(100, Math.max(0, probAtLeastOne));
  }

  /** Igual que calcAtLeastOneProb pero en escala 0..1. */
  function probAtLeastOne(unseenPool, remainingCopies, handSize) {
    return calcAtLeastOneProb(unseenPool, remainingCopies, handSize) / 100;
  }

  /** Formato de porcentaje que evita mostrar "0%" cuando la probabilidad es positiva. */
  function formatProb(p) {
    if (p > 0 && p < 1) return p.toFixed(1) + '%';
    return p.toFixed(0) + '%';
  }

  return {
    CARD_RANKS: CARD_RANKS,
    combinations: combinations,
    calcAtLeastOneProb: calcAtLeastOneProb,
    probAtLeastOne: probAtLeastOne,
    formatProb: formatProb
  };
});
