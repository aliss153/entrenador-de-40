/**
 * sim40-core.js — CALCULADORA DE PROBABILIDADES (interfaz) + ADAPTADOR Sim40.
 *
 * Requiere, cargados antes y en este orden:
 *   prob40.js, rules40.js, game40.js, ai40.js
 *
 * 1) Calculadora: se conserva tal cual (estado, render y funciones globales
 *    addSeen, removeSeen, addInHand, removeInHand, playFromMyHand, resetRank,
 *    resetRankWithWarning, setGameMode, updateNextOppCards, setHandPhase,
 *    toggleMnemonics, clearMyHandOnly, nextHandDeal, resetAll...). Sus
 *    funciones matemáticas (CARD_RANKS, combinations, calcAtLeastOneProb,
 *    formatProb) viven ahora en prob40.js y siguen siendo globales.
 * 2) Sim40: adaptador de compatibilidad con la API antigua (start, setMode,
 *    playCard, undo, syncCounter, ...) construido sobre el motor nuevo
 *    (game40.js). La interfaz completa es entrenador_40_ecuatoriano.html.
 */

    // Estado central de la aplicación
    let state = {
      gameMode: 4,          // 4 = 2 vs 2 (Parejas), 2 = 1 vs 1
      nextOppCards: 5,      // Cartas actuales en la mano del rival siguiente (1 a 5)
      handPhase: 1,         // 1 = 1ra Mano, 2 = 2da Mano
      showMnemonics: true,  // Mostrar/ocultar iconos nemotécnicos
      // Conteo por cada valor: seen (vistas/jugadas en mesa), inHand (en mi mano actual)
      counts: {}
    };

    // Inicializar conteos en 0
    function initCounts() {
      CARD_RANKS.forEach(rank => {
        state.counts[rank.id] = { seen: 0, inHand: 0 };
      });
    }

    /**
     * Muestra un mensaje toast temporal
     */
    let toastTimeout = null;
    function showToast(msg, icon = '✅') {
      const banner = document.getElementById('toastBanner');
      const msgEl = document.getElementById('toastMsg');
      const iconEl = document.getElementById('toastIcon');
      if (!banner || !msgEl || !iconEl) return;
      msgEl.textContent = msg;
      iconEl.textContent = icon;
      banner.classList.remove('hidden');
      clearTimeout(toastTimeout);
      toastTimeout = setTimeout(() => {
        banner.classList.add('hidden');
      }, 2400);
    }

    /**
     * Devuelve el total de cartas en la mano del usuario
     */
    function getTotalInHand() {
      return CARD_RANKS.reduce((acc, r) => acc + state.counts[r.id].inHand, 0);
    }

    /**
     * Devuelve el total de cartas vistas en mesa
     */
    function getTotalSeen() {
      return CARD_RANKS.reduce((acc, r) => acc + state.counts[r.id].seen, 0);
    }

    /**
     * Acciones de usuario sobre cada valor de carta
     */
    function addSeen(rankId) {
      const c = state.counts[rankId];
      if (c.seen + c.inHand >= 4) {
        showToast(`Ya están localizadas las 4 copias de ${rankId}.`, '⚠️');
        return;
      }
      c.seen++;
      render();
    }

    function removeSeen(rankId) {
      const c = state.counts[rankId];
      if (c.seen > 0) {
        c.seen--;
        render();
      }
    }

    function addInHand(rankId) {
      const c = state.counts[rankId];
      if (getTotalInHand() >= 5) {
        showToast('Ya tienes 5 cartas en tu mano (máximo por reparto).', '✋');
        return;
      }
      if (c.seen + c.inHand >= 4) {
        showToast(`No quedan copias disponibles de ${rankId}.`, '⚠️');
        return;
      }
      c.inHand++;
      render();
    }

    function removeInHand(rankId) {
      const c = state.counts[rankId];
      if (c.inHand > 0) {
        c.inHand--;
        render();
      }
    }

    /**
     * Pasa una carta de "En mi mano" a "Vista / Jugada" (cuando el usuario la bota)
     */
    function playFromMyHand(rankId) {
      const c = state.counts[rankId];
      if (c.inHand > 0) {
        c.inHand--;
        c.seen++;
        showToast(`Botaste ${rankId}: movida a cartas vistas en mesa.`, '🃏');
        render();
      }
    }

    function resetRank(rankId) {
      state.counts[rankId] = { seen: 0, inHand: 0 };
      render();
    }

    /**
     * Evita que "Limpiar" elimine cartas de la mano sin advertencia previa.
     */
    function resetRankWithWarning(rankId) {
      const inHand = state.counts[rankId].inHand;
      if (inHand > 0) {
        const ok = window.confirm(
          `${rankId} tiene ${inHand} carta(s) marcada(s) en tu mano. Al limpiar el valor también se eliminarán de tu mano. ¿Continuar?`
        );
        if (!ok) return;
      }
      resetRank(rankId);
    }

    /**
     * DETECCIÓN AUTOMÁTICA DESACTIVADA EN ESTA FASE.
     * El momento exacto en que termina un reparto depende del tamaño real del mazo
     * inicial y de cómo se contabilicen las capturas; ambos son datos no confirmados.
     * No se inventa un umbral: la transición se realiza con los botones de fase.
     * La función se conserva para activarla cuando el usuario confirme la regla.
     */
    function autoDetectPhase() {
      return;
    }

    /**
     * Controles globales
     */
    function setGameMode(mode) {
      state.gameMode = mode;
      render();
    }

    function updateNextOppCards(val) {
      state.nextOppCards = parseInt(val, 10);
      render();
    }

    function setHandPhase(phase) {
      state.handPhase = phase;
      render();
    }

    function toggleMnemonics() {
      state.showMnemonics = !state.showMnemonics;
      render();
    }

    function clearMyHandOnly() {
      const cleared = getTotalInHand();
      CARD_RANKS.forEach(r => {
        state.counts[r.id].inHand = 0;
      });
      showToast(cleared > 0
        ? `Acción confirmada: ${cleared} carta(s) de tu mano pasan al pozo desconocido. Se conservan las vistas.`
        : 'No había cartas marcadas en tu mano.', '✨');
      render();
    }

    function nextHandDeal() {
      // No se modifica la mano ni el slider: hacerlo cambiaría el universo
      // desconocido sin una regla confirmada. Solo se prepara la fase manual.
      state.handPhase = 2;
      const kept = getTotalInHand();
      showToast(kept > 0
        ? `Fase 2 preparada. Conservo ${kept} carta(s) en tu mano y las vistas; ajusta el rival siguiente y vacía la mano solo si confirmas que esas cartas vuelven al pozo desconocido.`
        : 'Fase 2 preparada. Se conservan las cartas vistas; ajusta manualmente el rival siguiente.', '🔄');
      render();
    }

    function resetAll() {
      initCounts();
      state.handPhase = 1;
      state.nextOppCards = 5;
      document.getElementById('nextOppCardsRange').value = 5;
      showToast('Nueva ronda iniciada (40 cartas frescas). Fase 1 en modo manual.', '🆕');
      render();
    }

    /**
     * Obtiene metadatos visuales y consejo estratégico según el riesgo
     */
    function getRiskProfile(probNextOpp, remainingCopies, rankObj) {
      if (remainingCopies === 0) {
        const origen = [];
        if (rankObj.inHand > 0) origen.push(`${rankObj.inHand} en tu mano`);
        if (rankObj.seen > 0) origen.push(`${rankObj.seen} vistas`);
        return {
          level: '0% SIN COPIAS OCULTAS',
          badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
          barColor: 'bg-emerald-500',
          cardBorder: 'border-emerald-700/40 opacity-80',
          advice: `No quedan copias desconocidas (${origen.length ? origen.join(' y ') : '4 localizadas'}). Posibilidad de copia igual: 0 %. Captura por escalera: no calculada.`
        };
      }
      if (probNextOpp < 18) {
        return {
          level: 'POSESIÓN BAJA',
          badgeClass: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
          barColor: 'bg-teal-400',
          cardBorder: 'border-emerald-800/60',
          advice: remainingCopies === 1
            ? 'Solo queda 1 copia oculta: baja probabilidad de copia igual en el rival siguiente.'
            : 'Baja probabilidad de copia igual en el rival siguiente.'
        };
      }
      if (probNextOpp < 36) {
        return {
          level: 'POSESIÓN MEDIA',
          badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
          barColor: 'bg-amber-400',
          cardBorder: 'border-amber-700/50',
          advice: 'Probabilidad moderada de copia igual. No evalúa escalera ni captura real.'
        };
      }
      return {
        level: 'POSESIÓN ALTA',
        badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
        barColor: 'bg-rose-500',
        cardBorder: 'border-rose-700/60',
        advice: remainingCopies === 4
          ? 'Valor virgen (4/4 ocultas): alta probabilidad de copia igual en el rival siguiente.'
          : `Quedan ${remainingCopies} copias ocultas: alta probabilidad de copia igual en el rival siguiente.`
      };
    }

    /**
     * Renderizado principal de toda la interfaz
     */
    function render() {
      if (!document.getElementById('cardsGrid')) return;
      const totalSeen = getTotalSeen();
      const totalInHand = getTotalInHand();
      const totalAccounted = totalSeen + totalInHand;
      const unseenPool = Math.max(0, 40 - totalAccounted);

      // Actualizar contadores superiores
      const effectiveNextOpp = Math.min(state.nextOppCards, unseenPool);
      document.getElementById('totalAccountedEl').textContent = totalAccounted;
      document.getElementById('totalUnseenEl').textContent = unseenPool;
      document.getElementById('myHandCounterBadge').textContent = `${totalInHand} / 5 cartas en tu mano`;
      document.getElementById('nextOppCardsBadge').textContent = `${state.nextOppCards} ${state.nextOppCards === 1 ? 'carta' : 'cartas'}${effectiveNextOpp !== state.nextOppCards ? ` (efectivas: ${effectiveNextOpp})` : ''}`;

      // Botones de modalidad
      const mode4Btn = document.getElementById('mode4Btn');
      const mode2Btn = document.getElementById('mode2Btn');
      if (state.gameMode === 4) {
        mode4Btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer bg-emerald-600 text-white shadow';
        mode2Btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer text-gray-400 hover:text-white';
      } else {
        mode2Btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer bg-emerald-600 text-white shadow';
        mode4Btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer text-gray-400 hover:text-white';
      }

      // Botones de fase
      const phase1Btn = document.getElementById('phase1Btn');
      const phase2Btn = document.getElementById('phase2Btn');
      const phaseSuggestion = document.getElementById('phaseSuggestion');
      if (state.handPhase === 1) {
        phase1Btn.className = 'py-1.5 px-2 rounded-lg text-xs font-bold border transition cursor-pointer bg-emerald-600/25 border-emerald-500 text-emerald-200';
        phase2Btn.className = 'py-1.5 px-2 rounded-lg text-xs font-bold border transition cursor-pointer bg-transparent border-emerald-800/60 text-gray-400 hover:text-gray-200';
        phaseSuggestion.textContent = '1ra Mano (fase manual)';
      } else {
        phase2Btn.className = 'py-1.5 px-2 rounded-lg text-xs font-bold border transition cursor-pointer bg-amber-600/25 border-amber-500 text-amber-200';
        phase1Btn.className = 'py-1.5 px-2 rounded-lg text-xs font-bold border transition cursor-pointer bg-transparent border-emerald-800/60 text-gray-400 hover:text-gray-200';
        phaseSuggestion.textContent = '2da Mano (fase manual)';
      }

      // Toggle nemotécnico
      document.getElementById('mnemonicBtnText').textContent = state.showMnemonics ? 'Ocultar Imágenes' : 'Mostrar Imágenes';
      document.getElementById('mnemonicEyeIcon').textContent = state.showMnemonics ? '👁️' : '🙈';

      // Calcular estadísticas por cada carta
      let deadRanksCount = 0;
      const computedRanks = CARD_RANKS.map(rank => {
        const { seen, inHand } = state.counts[rank.id];
        const remaining = Math.max(0, 4 - seen - inHand);
        if (remaining === 0) deadRanksCount++;

        // Probabilidad de que el rival siguiente tenga >= 1 copia IGUAL (supuesto uniforme)
        const probNextOpp = calcAtLeastOneProb(unseenPool, remaining, effectiveNextOpp);

        // Probabilidad de que CUALQUIER rival (2 en 2vs2, 1 en 1vs1) tenga >= 1 copia igual
        const numOpponents = state.gameMode === 4 ? 2 : 1;
        const totalOppCards = Math.min(unseenPool, effectiveNextOpp * numOpponents);
        const probAnyOpp = calcAtLeastOneProb(unseenPool, remaining, totalOppCards);

        const risk = getRiskProfile(probNextOpp, remaining, rank);

        return {
          ...rank,
          seen,
          inHand,
          remaining,
          probNextOpp,
          probAnyOpp,
          risk
        };
      });

      document.getElementById('deadRanksCountEl').textContent = deadRanksCount;

      // Renderizar cuadrícula de las 10 cartas
      const gridEl = document.getElementById('cardsGrid');
      gridEl.innerHTML = computedRanks.map(item => {
        const isDead = item.remaining === 0;
        const canAdd = item.remaining > 0;

        // Generar los 4 indicadores visuales (pips) de las copias de este valor
        // Orden: [Vistas en mesa (ámbar)] + [En mi mano (azul)] + [Disponibles (verde)]
        let pipsHtml = '';
        for (let i = 0; i < item.seen; i++) {
          pipsHtml += `<span title="Vista en mesa" class="h-2.5 flex-1 rounded-full bg-amber-400 shadow-sm"></span>`;
        }
        for (let i = 0; i < item.inHand; i++) {
          pipsHtml += `<span title="En mi mano" class="h-2.5 flex-1 rounded-full bg-sky-400 shadow-sm"></span>`;
        }
        for (let i = 0; i < item.remaining; i++) {
          pipsHtml += `<span title="Disponible en juego" class="h-2.5 flex-1 rounded-full bg-emerald-500/35 border border-emerald-400/50"></span>`;
        }

        return `
          <article class="card-tile bg-[#092119]/90 border ${item.risk.cardBorder} rounded-2xl p-4 flex flex-col justify-between shadow-lg relative overflow-hidden">
            ${isDead ? `
              <div class="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-gray-800/90 border border-gray-600 text-[10px] font-extrabold text-gray-300 tracking-wider">
                4/4 LOCALIZADA
              </div>
            ` : ''}

            <!-- Cabecera de Carta + Nemotecnia -->
            <div>
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-2.5">
                  <div class="w-11 h-12 rounded-xl ${isDead ? 'bg-gray-800 text-gray-400 border-gray-700' : 'bg-white text-gray-950 border-gray-200'} border-2 flex flex-col items-center justify-center shadow font-extrabold text-xl leading-none select-none">
                    <span>${item.id}</span>
                    <span class="text-[9px] font-bold uppercase tracking-tighter ${isDead ? 'text-gray-500' : 'text-emerald-700'} mt-0.5">
                      ${item.isFace ? 'Letra' : 'Num'}
                    </span>
                  </div>

                  <div>
                    <div class="flex items-center gap-1.5">
                      <h3 class="text-base font-extrabold text-white">${item.label}</h3>
                      ${item.nextRank ? `<span class="text-[10px] text-gray-400 font-medium">→ ${item.nextRank}</span>` : ''}
                    </div>
                    ${state.showMnemonics ? `
                      <div class="flex items-center gap-1 mt-0.5 text-xs text-emerald-300 font-semibold">
                        <span>${item.mnemonicIcon}</span>
                        <span>${item.mnemonicName}</span>
                      </div>
                      <p class="text-[10px] text-gray-400">${item.mnemonicHint}</p>
                    ` : `
                      <p class="text-[11px] text-gray-500 italic mt-0.5">Modo memoria activo</p>
                    `}
                  </div>
                </div>
              </div>

              <!-- Indicador visual de las 4 copias -->
              <div class="mt-3">
                <div class="flex justify-between items-center text-[11px] mb-1">
                  <span class="text-gray-400 font-medium">Quedan ocultas:</span>
                  <span class="font-extrabold ${isDead ? 'text-gray-400' : 'text-emerald-300'}">${item.remaining} de 4</span>
                </div>
                <div class="flex gap-1.5">
                  ${pipsHtml}
                </div>
                <div class="flex justify-between text-[10px] text-gray-400 mt-1.5">
                  <span>Mesa: <strong class="text-amber-300">${item.seen}</strong></span>
                  <span>Tu mano: <strong class="text-sky-300">${item.inHand}</strong></span>
                  ${(item.seen > 0 || item.inHand > 0) ? `
                    <button onclick="resetRankWithWarning('${item.id}')" class="text-gray-400 hover:text-white underline cursor-pointer">
                      Limpiar
                    </button>
                  ` : '<span></span>'}
                </div>
              </div>

              <!-- Bloque de probabilidades de posesión de copia igual -->
              <div class="mt-3 pt-3 border-t border-emerald-800/40">
                <div class="flex items-center justify-between gap-1 mb-1">
                  <span class="text-[11px] text-gray-300 font-medium" title="Supuesto: distribución uniforme de las cartas desconocidas">Copia igual - rival sig.:</span>
                  <span class="text-sm font-extrabold ${isDead ? 'text-emerald-400' : 'text-white'}">
                    ${formatProb(item.probNextOpp)}
                  </span>
                </div>

                <!-- Barra de progreso -->
                <div class="w-full h-2 bg-[#040e0b] rounded-full overflow-hidden border border-emerald-900/50">
                  <div class="prob-bar h-full ${item.risk.barColor}" style="width: ${item.probNextOpp}%"></div>
                </div>

                <div class="flex items-center justify-between mt-2">
                  <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${item.risk.badgeClass}">
                    ${item.risk.level}
                  </span>
                  ${state.gameMode === 4 ? `
                    <span class="text-[10px] text-gray-400" title="Al menos una copia igual entre ambos rivales, bajo el mismo supuesto uniforme">
                      Cualquier rival: <strong class="text-gray-200">${formatProb(item.probAnyOpp)}</strong>
                    </span>
                  ` : `
                    <span class="text-[10px] text-gray-400" title="Un solo rival: coincide con la probabilidad anterior">
                      Cualquier rival: <strong class="text-gray-200">= rival sig.</strong>
                    </span>
                  `}
                </div>
                <p class="text-[10px] text-gray-500 mt-1.5 leading-tight" title="Se requiere la carta superior de la mesa y reglas de captura validadas">
                  Captura por escalera: sin calcular (faltan datos de mesa y validación de reglas).
                </p>
              </div>
            </div>

            <!-- Botones de Acción Rápida -->
            <div class="mt-3 pt-2.5 border-t border-emerald-800/40 grid grid-cols-2 gap-2">
              <!-- Control Vista en Mesa -->
              <div class="flex items-center bg-[#05120e] rounded-xl border border-amber-500/30 overflow-hidden">
                <button onclick="removeSeen('${item.id}')" ${item.seen === 0 ? 'disabled' : ''}
                  aria-label="Restar vista en mesa"
                  class="px-2.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 disabled:opacity-30 disabled:pointer-events-none cursor-pointer">
                  −
                </button>
                <button onclick="addSeen('${item.id}')" ${!canAdd ? 'disabled' : ''}
                  class="flex-1 py-2 text-[11px] font-bold text-amber-200 hover:bg-amber-500/20 disabled:opacity-30 disabled:pointer-events-none cursor-pointer text-center">
                  + Vista
                </button>
              </div>

              <!-- Control En Mi Mano -->
              <div class="flex items-center bg-[#05120e] rounded-xl border border-sky-500/30 overflow-hidden">
                <button onclick="removeInHand('${item.id}')" ${item.inHand === 0 ? 'disabled' : ''}
                  aria-label="Restar de mi mano"
                  class="px-2.5 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/20 disabled:opacity-30 disabled:pointer-events-none cursor-pointer">
                  −
                </button>
                <button onclick="addInHand('${item.id}')" ${!canAdd || totalInHand >= 5 ? 'disabled' : ''}
                  class="flex-1 py-2 text-[11px] font-bold text-sky-200 hover:bg-sky-500/20 disabled:opacity-30 disabled:pointer-events-none cursor-pointer text-center">
                  + Mano
                </button>
              </div>
            </div>
          </article>
        `;
      }).join('');

      // Renderizar Panel de "Mi Mano Actual"
      renderMyHandAnalysis(computedRanks);
    }

    /**
     * Renderiza el análisis comparativo de las cartas que el usuario tiene en su mano
     */
    function renderMyHandAnalysis(computedRanks) {
      const container = document.getElementById('myHandAnalysisContainer');
      if (!container) return;
      const handItems = [];

      computedRanks.forEach(rank => {
        for (let i = 0; i < rank.inHand; i++) {
          handItems.push(rank);
        }
      });

      if (handItems.length === 0) {
        container.innerHTML = `
          <div class="col-span-full bg-[#05120e]/70 border border-dashed border-emerald-700/60 rounded-xl p-4 text-center text-xs text-gray-400">
            Aún no has marcado cartas en tu mano. Pulsa <strong class="text-sky-300">+ Mano</strong> para comparar la probabilidad de copia igual. El destacado no es una recomendación estratégica.
          </div>
        `;
        return;
      }

      // Criterio explícito y limitado: menor probabilidad de copia igual en el rival siguiente.
      const minProb = Math.min(...handItems.map(c => c.probNextOpp));

      container.innerHTML = handItems.map(card => {
        const isBestChoice = card.probNextOpp === minProb;
        return `
          <div class="rounded-xl p-3 border ${isBestChoice ? 'bg-emerald-900/50 border-emerald-400 shadow-lg shadow-emerald-950/50' : 'bg-[#05120e]/80 border-emerald-800/60'} flex flex-col justify-between gap-2 relative">
            ${isBestChoice ? `
              <span class="self-start px-2 py-0.5 rounded-md bg-emerald-500 text-gray-950 text-[10px] font-extrabold uppercase tracking-wider">
                ★ Menor riesgo de copia igual
              </span>
            ` : `
              <span class="self-start px-2 py-0.5 rounded-md ${card.risk.badgeClass} border text-[10px] font-bold">
                ${card.risk.level}
              </span>
            `}

            <div class="flex items-center justify-between mt-1">
              <div class="flex items-center gap-2">
                <span class="w-8 h-9 rounded-lg bg-white text-gray-950 font-extrabold text-base flex items-center justify-center shadow">
                  ${card.id}
                </span>
                <div>
                  <p class="text-xs font-bold text-white">${card.label} ${state.showMnemonics ? card.mnemonicIcon : ''}</p>
                  <p class="text-[11px] text-gray-400">Quedan ${card.remaining} ocultas</p>
                </div>
              </div>
              <div class="text-right">
                <span class="text-base font-extrabold ${isBestChoice ? 'text-emerald-300' : 'text-white'}">
                  ${formatProb(card.probNextOpp)}
                </span>
                <p class="text-[10px] text-gray-400">copia igual</p>
              </div>
            </div>

            <p class="text-[11px] text-gray-300 leading-snug bg-black/25 p-2 rounded-lg">
              ${card.risk.advice}
            </p>

            <button onclick="playFromMyHand('${card.id}')"
              class="w-full py-1.5 rounded-lg text-xs font-bold bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-200 border border-emerald-500/40 transition cursor-pointer">
              Botar esta carta a la mesa →
            </button>
          </div>
        `;
      }).join('');
    }

    // Inicialización condicional: solo si la calculadora está presente en esta página
    function initCalculatorIfPresent() {
      if (!document.getElementById('cardsGrid')) return;
      initCounts();
      render();
    }
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('load', initCalculatorIfPresent);
    }


    /* ============================================================
       ADAPTADOR Sim40 — compatibilidad con la API antigua.
       Usa el motor nuevo (game40.js + ai40.js). Modos: 'solo' = 1 vs 1,
       'team' = 2 vs 2 con tu compañero en el mismo dispositivo.
       El modo «YO vs 3 PC» ya no existe.
       ============================================================ */
    (function () {
      'use strict';

      const G = window.Game40;
      const RU = window.Rules40;
      const LOC = Object.freeze({ DECK: 'DECK', HAND: 'HAND', TABLE: 'TABLE', CAPTURED: 'CAPTURED' });

      // Reglas confirmadas (informativo; ya no hay valores «provisionales»).
      const RULES = {
        firstDealCards: 5, secondDealCards: 5,
        dealsPerHand: { '1v1': 4, '2v2': 2 },
        captures: ['igualdad', 'suma de dos cartas (A=1)', 'escalera opcional'],
        scoring: ['caída +2', 'limpia +2', 'caída+limpia = +2', 'ronda +2', 'castigo +10', 'cartón', 'regla de 38'],
        victoryRule: 'implemented'
      };
      const RULE_NOTE =
        'Reglas confirmadas: igualdad, suma de dos cartas (A vale 1) y escalera opcional; caída, limpia (caída + limpia = +2), ' +
        'ronda y castigo, cartón por cartas capturadas, regla de 38 y victoria a 40. En esta mini-versión la jugada se resuelve ' +
        'con la mejor captura automática: usa el Entrenador completo para elegir capturas y escalera.';

      let G1 = null;          // partida actual
      let mode = 'solo';
      let paused = false;
      let aiDelay = 320;
      let handoffFor = 'yo';
      let timer = null;

      const el = id => document.getElementById(id);
      const modeId = () => (mode === 'team' ? '2v2' : '1v1');
      const modeName = () => (mode === 'team' ? 'YO + COMPA vs 2 RIVALES' : 'YO vs RIVAL');
      const cur = () => (G1 ? G1.currentPlayer() : null);

      function clearTimer() { if (timer) { clearTimeout(timer); timer = null; } }

      function scheduleAI() {
        clearTimer();
        if (!G1 || paused) return;
        const S = G1.getState();
        const p = cur();
        if (S.phase !== 'playing' || !p || p.human) return;
        timer = setTimeout(function () {
          timer = null;
          if (!G1 || paused) return;
          G1.aiMove();
          renderSim();
          scheduleAI();
        }, aiDelay);
      }

      function validate() {
        if (!G1) return { ok: false, errors: ['Sin partida inicializada'] };
        return G1.validate();
      }

      function fmtCard(rank) {
        return '<span class="px-1.5 py-0.5 rounded bg-white text-gray-950 font-extrabold">' + rank + '</span>';
      }

      function renderSim() {
        if (!el('simTable')) return;
        el('simRulesNote').textContent = RULE_NOTE;
        if (!G1) {
          el('simStatus').textContent = 'Sin iniciar';
          el('simMode').textContent = modeName();
          el('simPhase').textContent = '—';
          el('simTurn').textContent = '—';
          el('simDeck').textContent = '—';
          el('simIntegrity').textContent = '—';
          el('simPlayers').innerHTML = '<p class="text-gray-500">Pulsa Iniciar para repartir.</p>';
          el('simTable').innerHTML = '';
          el('simCaptured').innerHTML = '';
          el('simHand').innerHTML = '';
          el('simLog').innerHTML = '';
          return;
        }
        const S = G1.getState();
        const v = G1.validate();
        const p = cur();
        el('simStatus').textContent = S.phase === 'finished'
          ? 'Terminada · gana ' + G1.teamName(S.winner.team)
          : (paused ? 'Pausada' : 'En juego');
        el('simMode').textContent = modeName() + ' · ' + S.scores.A + '–' + S.scores.B;
        el('simPhase').textContent = 'Mano ' + S.hand + ' · reparto ' + S.deal + '/' + S.dealsPerHand;
        el('simTurn').textContent = p ? p.name : '—';
        el('simDeck').textContent = S.deck.length + ' cartas';
        el('simIntegrity').textContent = v.ok ? '40/40 OK' : 'ERROR: ' + v.errors[0];
        el('simIntegrity').className = 'font-bold ' + (v.ok ? 'text-emerald-300' : 'text-rose-300');

        el('simPlayers').innerHTML = S.players.map(pl => {
          const n = G1.hand(pl.id).length;
          const cap = S.cards.filter(c => c.location === LOC.CAPTURED && c.owner === pl.id).length;
          const act = p && p.id === pl.id ? 'border-emerald-400 bg-emerald-900/40' : 'border-emerald-900/50';
          return '<div class="rounded-lg border ' + act + ' p-2">' +
            '<strong class="text-white">' + pl.name + '</strong> · ' + (pl.human ? 'Humano' : 'PC (' + pl.ai + ')') +
            ' · Eq. ' + pl.team + '<br>' +
            '<span class="text-gray-400">mano ' + n + ' · capturas ' + cap + (pl.human ? '' : ' · mano oculta') + '</span></div>';
        }).join('');

        el('simTable').innerHTML = S.table.length
          ? G1.tableEntries().map(e => fmtCard(e.rank)).join('')
          : '<span class="text-gray-500">Mesa vacía</span>';

        el('simCaptured').innerHTML = S.players.map(pl => {
          const cs = S.cards.filter(c => c.location === LOC.CAPTURED && c.owner === pl.id);
          return '<div><strong class="text-gray-200">' + pl.name + ':</strong> ' +
            (cs.length ? cs.map(c => c.rank).join(' ') : '—') + '</div>';
        }).join('');

        if (p && p.human && !paused && S.phase === 'playing') {
          if (handoffFor !== p.id) {
            el('simHand').innerHTML =
              '<div class="rounded-lg border border-amber-600/50 bg-amber-950/30 p-3 text-[11px] text-amber-200">' +
              'Turno privado de <strong>' + p.name + '</strong>. Entrega el dispositivo y confirma antes de mostrar la mano.' +
              '<button onclick="Sim40.revealHand()" class="mt-2 block w-full py-1.5 rounded-lg text-xs font-bold bg-amber-600/30 border border-amber-500/50 hover:bg-amber-600/50 cursor-pointer">Mostrar mi mano</button>' +
              '</div>';
          } else {
            const legal = G1.legalUids(p.id);
            el('simHand').innerHTML = G1.hand(p.id).map(c =>
              '<button ' + (legal.indexOf(c.uid) < 0 ? 'disabled ' : '') + 'onclick="Sim40.playCard(\'' + c.uid + '\')" class="px-2 py-1 rounded-lg bg-white text-gray-950 font-extrabold text-xs hover:bg-emerald-200 disabled:opacity-40 cursor-pointer">' +
              c.rank + '</button>'
            ).join('') || '<span class="text-gray-500">Sin cartas</span>';
          }
        } else {
          el('simHand').innerHTML = '<span class="text-gray-500">' +
            (S.phase === 'finished' ? 'Partida terminada' : 'Turno de ' + (p ? p.name : '—')) + '</span>';
        }

        el('simLog').innerHTML = S.log.slice(-25).reverse().map(l =>
          '<div><span class="text-gray-500">' + l.n + '.</span> ' + l.text + '</div>'
        ).join('') || '<span class="text-gray-500">Sin acciones</span>';
      }

      function paintModeButtons() {
        const a = el('simModeSoloBtn'), b = el('simModeTeamBtn');
        if (!a || !b) return;
        const on = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white shadow cursor-pointer';
        const off = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-transparent border border-emerald-800/60 text-gray-400 hover:text-white cursor-pointer';
        a.className = mode === 'solo' ? on : off;
        b.className = mode === 'team' ? on : off;
      }

      function setMode(kind) {
        clearTimer();
        G1 = null;
        paused = false;
        mode = kind === 'team' ? 'team' : 'solo';   // cualquier otro valor (p. ej. el antiguo «3 PC») → 1 vs 1
        handoffFor = 'yo';
        paintModeButtons();
        renderSim();
      }

      function start(seed) {
        clearTimer();
        const s = seed === undefined ? (Date.now() % 1000000000) : seed;
        G1 = G.create({
          mode: modeId(), seed: s, partner: mode === 'team' ? 'human' : 'ai',
          level: 'medium', undo: true
        });
        paused = false;
        handoffFor = 'yo';
        renderSim();
        scheduleAI();
        return validate();
      }

      function togglePause() {
        if (!G1) return;
        paused = !paused;
        clearTimer();
        renderSim();
        scheduleAI();
      }

      function reset() {
        clearTimer();
        G1 = null; paused = false; handoffFor = 'yo';
        renderSim();
      }

      function undo() {
        if (!G1) return false;
        const ok = G1.undo();
        if (ok) { const p = cur(); handoffFor = p && p.human ? p.id : 'yo'; }
        renderSim();
        scheduleAI();
        return ok;
      }

      /** Juega una carta del jugador humano en turno. Sin captureId elige la mejor captura. */
      function playCard(uid, captureId, ladder) {
        if (!G1 || paused) return false;
        const p = cur();
        if (!p || !p.human || handoffFor !== p.id) return false;
        let cap = captureId === undefined ? null : captureId;
        let lad = ladder | 0;
        if (captureId === undefined) {
          const opts = G1.options(uid) || [];
          const withScore = opts.map(o => {
            const plan = G1.preview({ uid: uid, captureId: o.id, ladder: o.ladder.length });
            return { o: o, n: plan.ok ? plan.capturedUids.length : 0, pts: plan.ok ? plan.points.pts : 0 };
          }).sort((a, b) => b.pts - a.pts || b.n - a.n);
          if (withScore.length) { cap = withScore[0].o.id; lad = withScore[0].o.ladder.length; }
        }
        const r = G1.play({ uid: uid, captureId: cap, ladder: lad });
        if (!r.ok) return false;
        if (mode === 'team') handoffFor = '';   // el siguiente humano debe confirmar antes de ver su mano
        renderSim();
        scheduleAI();
        return true;
      }

      function revealHand() {
        if (!G1) return false;
        const p = cur();
        if (!p || !p.human) return false;
        handoffFor = p.id;
        renderSim();
        return true;
      }

      /** Sincroniza el contador con lo que «YO» puede observar (mano, mesa y capturas vistas). */
      function syncCounter() {
        if (!G1) return false;
        const view = G1.buildView('yo');
        const counts = {};
        RU.RANKS.forEach(r => { counts[r] = { seen: 0, inHand: 0 }; });
        view.hand.forEach(c => { counts[c.rank].inHand++; });
        view.table.forEach(c => { counts[c.rank].seen++; });
        view.captured.forEach(c => { counts[c.rank].seen++; });
        RU.RANKS.forEach(r => {
          const c = state.counts[r];
          if (!c) return;
          c.inHand = Math.min(4, counts[r].inHand);
          c.seen = Math.min(4 - c.inHand, counts[r].seen);
        });
        if (typeof render === 'function') render();
        if (typeof showToast === 'function') {
          showToast('Contador sincronizado solo con cartas observables por YO.', '↻');
        }
        return true;
      }

      function setAiDelay(ms) { aiDelay = Math.max(0, Number(ms) || 0); return aiDelay; }
      function aiTurn() { if (!G1) return false; const r = G1.aiMove(); renderSim(); return !!(r && r.ok); }
      function runAllAI(max) { if (!G1) return 0; const n = G1.runAI(max || 30); renderSim(); return n; }

      /** Compatibilidad: capturas posibles de una carta contra una mesa [{uid, rank}]. */
      function detectCaptures(rank, table) {
        return RU.findCaptureOptions(rank, table || [], {}).map(o => ({ type: o.type, uids: o.uids.slice(), size: o.uids.length, id: o.id }));
      }

      window.Sim40 = {
        RULES, LOC, start, reset, setMode, togglePause, setAiDelay, undo, playCard, revealHand,
        syncCounter, aiTurn, runAllAI, validate, detectCaptures,
        buildView: id => (G1 ? G1.buildView(id || 'yo') : null),
        currentPlayer: () => cur(),
        getState: () => (G1 ? G1.getState() : null),
        getGame: () => G1,
        getTimeline: () => (G1 ? G1.getState().timeline.slice() : []),
        getHandoffFor: () => handoffFor
      };

      if (typeof window.addEventListener === 'function') {
        window.addEventListener('load', renderSim);
      }
    })();
