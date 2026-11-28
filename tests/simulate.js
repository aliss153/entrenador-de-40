'use strict';
/**
 * Simulaciones de partidas completas entre IA.
 *   node tests/simulate.js [partidas=100]
 * Detecta estados imposibles, bloqueos y errores de puntuación.
 */
const Game40 = require('../game40.js');
require('../ai40.js');

const MAX_PLIES = 6000;

function levelsFor(mode, levelA, levelB) {
  return mode === '2v2'
    ? { yo: levelA, compa: levelA, rival1: levelB, rival2: levelB }
    : { yo: levelA, rival: levelB };
}

/** Juega una partida completa solo con IA. Devuelve estadísticas y anomalías. */
function playOne(mode, seed, levels, checkEvery) {
  const g = Game40.create({ mode, seed, humans: [], levels, undo: false });
  const S = g.getState();
  const anomalies = [];
  let plies = 0;
  while (S.phase === 'playing' && plies < MAX_PLIES) {
    const r = g.aiMove();
    if (!r || !r.ok) { anomalies.push('jugada rechazada: ' + (r && r.error)); break; }
    plies++;
    if (plies % (checkEvery || 1) === 0) {
      const v = g.validate();
      if (!v.ok) { anomalies.push('validate: ' + v.errors[0]); break; }
    }
    ['A', 'B'].forEach(t => {
      if (S.scores[t] < 0 || S.scores[t] % 2 !== 0) anomalies.push('puntaje impar/negativo ' + t + '=' + S.scores[t]);
    });
    if (anomalies.length) break;
  }
  if (S.phase !== 'finished') anomalies.push('sin terminar tras ' + plies + ' jugadas (bloqueo)');
  if (S.phase === 'finished') {
    const w = S.winner;
    const loser = w.team === 'A' ? 'B' : 'A';
    if (w.reason !== 'ronda4' && S.scores[w.team] < 40) anomalies.push('ganador con menos de 40: ' + S.scores[w.team]);
    if (S.scores[loser] >= 40 && w.reason !== 'ronda4') anomalies.push('ambos con 40 o más');
    if (w.reason === 'carton' || w.reason === 'ronda') {
      // victoria por cartón solo desde <38; por ronda ordinaria es imposible
      if (w.reason === 'ronda') anomalies.push('victoria por ronda ordinaria');
    }
  }
  return { winner: S.phase === 'finished' ? S.winner.team : null, reason: S.winner && S.winner.reason, hands: S.hand, plies, scores: S.scores, anomalies };
}

/**
 * `levelX` contra `levelY` alternando quién ocupa el equipo A/B y la semilla.
 * Devuelve el % de victorias de X.
 */
function versus(mode, levelX, levelY, games, seed0) {
  let xWins = 0, yWins = 0, hands = 0, plies = 0;
  const reasons = {}, anomalies = [];
  for (let i = 0; i < games; i++) {
    const xIsA = i % 2 === 0;
    const levels = xIsA ? levelsFor(mode, levelX, levelY) : levelsFor(mode, levelY, levelX);
    const r = playOne(mode, (seed0 || 1000) + i, levels, 7);
    if (r.anomalies.length) anomalies.push({ seed: (seed0 || 1000) + i, a: r.anomalies });
    if (r.winner) {
      const xWon = (r.winner === 'A') === xIsA;
      if (xWon) xWins++; else yWins++;
      reasons[r.reason] = (reasons[r.reason] || 0) + 1;
    }
    hands += r.hands; plies += r.plies;
  }
  return { mode, x: levelX, y: levelY, games, xWins, yWins, xRate: xWins / games, avgHands: hands / games, avgPlies: plies / games, reasons, anomalies };
}

module.exports = { playOne, versus, levelsFor };

if (require.main === module) {
  const n = parseInt(process.argv[2], 10) || 100;
  const t0 = Date.now();
  const rows = [];
  ['1v1', '2v2'].forEach(mode => {
    [['strong', 'basic'], ['medium', 'basic'], ['strong', 'medium'], ['strong', 'strong'], ['basic', 'basic']].forEach(([x, y]) => {
      rows.push(versus(mode, x, y, n));
    });
  });
  let bad = 0;
  rows.forEach(r => {
    bad += r.anomalies.length;
    console.log(r.mode + '  ' + r.x.padEnd(6) + ' vs ' + r.y.padEnd(6) + ' | ' + r.x + ' gana ' +
      (100 * r.xRate).toFixed(1).padStart(5) + '% (' + r.xWins + '-' + r.yWins + ' de ' + r.games + ') | manos/partida ' +
      r.avgHands.toFixed(1) + ' | jugadas ' + r.avgPlies.toFixed(0) + ' | motivos ' + JSON.stringify(r.reasons) +
      (r.anomalies.length ? ' | ANOMALÍAS: ' + JSON.stringify(r.anomalies.slice(0, 3)) : ''));
  });
  console.log('\nAnomalías totales: ' + bad + ' · tiempo ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  process.exit(bad ? 1 : 0);
}
