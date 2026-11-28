/**
 * perros40.js — representación del marcador con «perros».
 *
 * Los perros NO son cartas jugables: son 14 cartas auxiliares (8, 9 y 10 ×4 y
 * dos jokers) que solo sirven para llevar la cuenta.
 *   - Perro visible  = 2 puntos.
 *   - Perro volteado = 10 puntos (al llegar a 10 una carta se voltea y las
 *     otras cuatro se devuelven).
 * Puntos ≥ 40 muestran 4 volteados; el número exacto se informa aparte.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  root.Perros40 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // Inventario fijo de los 14 perros (solo informativo).
  var INVENTORY = { '8': 4, '9': 4, '10': 4, JOKER: 2 };
  var TOTAL = 14;
  // Cartas que se usan para mostrar: visibles en abanico, volteadas boca abajo.
  var VISIBLE_LABELS = ['8', '9', '10', 'JOKER'];
  var FLIPPED_LABELS = ['8', '9', '10', 'JOKER'];

  /**
   * @param {number} points puntaje del equipo
   * @returns {{points, flipped, visible, cards, overflow, total}}
   *   cards: lista en orden de dibujo (primero las volteadas, luego las visibles)
   *          [{kind:'flipped'|'visible', label, index}]
   */
  function represent(points) {
    var p = Math.max(0, Math.floor(points || 0));
    var flipped = Math.min(4, Math.floor(p / 10));
    var visible = p >= 40 ? 0 : Math.floor((p % 10) / 2);
    var cards = [];
    for (var f = 0; f < flipped; f++) cards.push({ kind: 'flipped', label: FLIPPED_LABELS[f], index: f });
    for (var v = 0; v < visible; v++) cards.push({ kind: 'visible', label: VISIBLE_LABELS[v], index: v });
    return {
      points: p, flipped: flipped, visible: visible, cards: cards,
      overflow: p > 40 ? p - 40 : 0, total: flipped * 10 + visible * 2
    };
  }

  /**
   * Diferencia entre dos marcadores para animar:
   *  added    → perros visibles nuevos
   *  flips    → perros que se voltean
   *  returned → perros visibles que se devuelven al voltear
   */
  function diff(prevPoints, nextPoints) {
    var a = represent(prevPoints), b = represent(nextPoints);
    var flips = Math.max(0, b.flipped - a.flipped);
    var added = Math.max(0, b.visible - a.visible);
    var returned = 0;
    if (flips > 0) {
      // Al voltear se devuelven los visibles previos y se colocan los nuevos.
      returned = a.visible;
      added = b.visible;
    }
    return { added: added, flips: flips, returned: returned, from: a, to: b };
  }

  return { INVENTORY: INVENTORY, TOTAL: TOTAL, represent: represent, diff: diff };
});
