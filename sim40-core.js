
    /**
     * Definición de los 10 valores del 40 ecuatoriano con su sistema nemotécnico
     * (As a 7, J, Q, K — 4 copias por valor = 40 cartas)
     */
    const CARD_RANKS = [
      { id: 'A',  label: 'As', nextRank: '2',  isFace: false, mnemonicIcon: '🕯️', mnemonicName: 'Vela',     mnemonicHint: '1 vela encendida' },
      { id: '2',  label: '2',  nextRank: '3',  isFace: false, mnemonicIcon: '🦆', mnemonicName: 'Pato',     mnemonicHint: 'Cuello de pato' },
      { id: '3',  label: '3',  nextRank: '4',  isFace: false, mnemonicIcon: '🔱', mnemonicName: 'Tridente', mnemonicHint: '3 puntas' },
      { id: '4',  label: '4',  nextRank: '5',  isFace: false, mnemonicIcon: '⛵', mnemonicName: 'Velero',   mnemonicHint: 'Vela triangular' },
      { id: '5',  label: '5',  nextRank: '6',  isFace: false, mnemonicIcon: '🪝', mnemonicName: 'Garfio',   mnemonicHint: 'Garfio pirata' },
      { id: '6',  label: '6',  nextRank: '7',  isFace: false, mnemonicIcon: '🪈', mnemonicName: 'Silbato',  mnemonicHint: 'Silbato redondo' },
      { id: '7',  label: '7',  nextRank: 'J',  isFace: false, mnemonicIcon: '🪓', mnemonicName: 'Hacha',    mnemonicHint: '¡Salta a la J!' },
      { id: 'J',  label: 'J',  nextRank: 'Q',  isFace: true,  mnemonicIcon: '🎣', mnemonicName: 'Anzuelo',  mnemonicHint: 'Orden mostrado: 7 → J → Q' },
      { id: 'Q',  label: 'Q',  nextRank: 'K',  isFace: true,  mnemonicIcon: '🔍', mnemonicName: 'Lupa',     mnemonicHint: 'Orden mostrado: J → Q → K' },
      { id: 'K',  label: 'K',  nextRank: null, isFace: true,  mnemonicIcon: '👑', mnemonicName: 'Corona',   mnemonicHint: 'Tope del orden mostrado' }
    ];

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
     * Cálculo combinatorio exacto: C(n, k)
     */
    function combinations(n, k) {
      if (k < 0 || k > n) return 0;
      if (k === 0 || k === n) return 1;
      if (k > n / 2) k = n - k;
      let res = 1;
      for (let i = 1; i <= k; i++) {
        res = (res * (n - i + 1)) / i;
      }
      return res;
    }

    /**
     * Probabilidad hipergeométrica de que un jugador con `handSize` cartas
     * tenga AL MENOS 1 copia de un valor del cual quedan `remainingCopies`
     * dentro de un universo total de `unseenPool` cartas desconocidas.
     * P(X >= 1) = 1 - C(N - K, n) / C(N, n)
     */
    function calcAtLeastOneProb(unseenPool, remainingCopies, handSize) {
      if (remainingCopies <= 0 || handSize <= 0 || unseenPool <= 0) return 0;
      if (remainingCopies >= unseenPool) return 100;
      if (handSize > unseenPool) handSize = unseenPool;

      const nonTargetCards = unseenPool - remainingCopies;
      if (handSize > nonTargetCards) return 100;

      const waysWithZero = combinations(nonTargetCards, handSize);
      const totalWays = combinations(unseenPool, handSize);
      if (totalWays === 0) return 0;

      const probAtLeastOne = (1 - waysWithZero / totalWays) * 100;
      return Math.min(100, Math.max(0, probAtLeastOne));
    }

    /**
     * Formato de porcentaje que evita mostrar "0%" cuando la probabilidad es positiva.
     */
    function formatProb(p) {
      if (p > 0 && p < 1) return p.toFixed(1) + '%';
      return p.toFixed(0) + '%';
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
       SIMULADOR LOCAL — motor de juego, reglas e IA básica
       Se añade sin sustituir la calculadora anterior.
       ============================================================ */
    (function () {
      'use strict';

      const RANKS = CARD_RANKS.map(r => r.id);
      const LOC = Object.freeze({
        DECK: 'DECK',
        HAND: 'PLAYER_HAND',
        TABLE: 'TABLE',
        CAPTURED: 'CAPTURED'
      });

      // Puntos pendientes: valores provisionales explícitos, NO reglas oficiales.
      const RULES = {
        firstDealCards: 5,
        secondDealCards: 5,
        drawAfterPlay: false,
        drawAfterCapture: false,
        equalityScope: 'any-table',
        ladderMinimumLength: 2,
        capturePrecedence: 'largest',
        ambiguousChoice: 'first',
        secondDealSource: 'deck-only',
        aiAssumesCapturesVisible: true,
        victoryRule: 'pending'
      };

      const RULE_NOTE =
        'Sin robo automático (configurable); igualdad captura la carta del mismo valor ' +
        '(opción de capturar toda la mesa); precedencia provisional por captura más grande, ' +
        'que cumple el ejemplo confirmado 7 contra 7-J-Q-K; alternativas registradas en historial; ' +
        'segundo reparto usa solo el mazo restante y conserva capturas y cartas de la primera mano; ' +
        'capturas visibles para la IA; ganador/puntaje pendiente de regla oficial.';

      let S = null;
      let mode = 'solo';
      let paused = false;
      let rngState = 20241127;
      let undoStack = [];
      let aiDelay = 320;
      let handoffFor = 'yo';

      const el = id => document.getElementById(id);
      const byUid = uid => S.cards.find(c => c.uid === uid);
      const clone = obj => JSON.parse(JSON.stringify(obj));
      const hyper = (N, K, n) => (typeof calcAtLeastOneProb === 'function')
        ? calcAtLeastOneProb(N, K, n)
        : 0;

      function seedRand(seed) { rngState = (seed >>> 0) || 1; }
      function rand() {
        rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
        return rngState / 4294967296;
      }
      function shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
        }
        return arr;
      }

      function makePlayers(kind) {
        const base = [
          { id: 'yo', name: 'YO', human: true, team: 'A', seat: 1 },
          { id: 'pc1', name: 'PC 1', human: false, team: 'B', seat: 2 }
        ];
        if (kind === 'team') {
          base.push({ id: 'compa', name: 'MI COMPA', human: true, team: 'A', seat: 3 });
          base.push({ id: 'pc2', name: 'PC 2', human: false, team: 'B', seat: 4 });
        } else {
          base.push({ id: 'pc2', name: 'PC 2', human: false, team: 'B', seat: 3 });
          base.push({ id: 'pc3', name: 'PC 3', human: false, team: 'B', seat: 4 });
        }
        return base;
      }

      function buildDeck() {
        const cards = [];
        RANKS.forEach(rank => {
          for (let n = 1; n <= 4; n++) {
            cards.push({ uid: rank + '-' + n, rank, location: LOC.DECK, owner: null, capturedBy: null });
          }
        });
        return cards;
      }

      function handOf(playerId) {
        return S ? S.cards.filter(c => c.location === LOC.HAND && c.owner === playerId) : [];
      }
      function currentPlayer() {
        return S ? S.players[S.turn] : null;
      }
      function nextPlayerId(viewerId) {
        if (!S) return viewerId;
        const i = S.players.findIndex(p => p.id === viewerId);
        return S.players[(i + 1) % S.players.length].id;
      }
      function addLog(msg) {
        if (!S) return;
        S.log.push({ n: S.log.length + 1, msg });
      }
      function pushUndo(label) {
        undoStack.push({
          label,
          snap: { S: clone(S), rngState, mode, paused }
        });
        if (undoStack.length > 50) undoStack.shift();
      }

      function snapshotState() {
        if (!S) return null;
        const copy = clone(S);
        copy.timeline = [];
        return copy;
      }

      function emitChange(entry) {
        if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
        try {
          const detail = { event: entry || null, length: S ? S.timeline.length : 0 };
          if (typeof CustomEvent === 'function') {
            window.dispatchEvent(new CustomEvent('sim40:change', { detail }));
          } else {
            window.dispatchEvent(new Event('sim40:change'));
          }
        } catch (e) { /* entorno sin eventos */ }
      }

      function draw(player, n) {
        for (let i = 0; i < n; i++) {
          const uid = S.deck.shift();
          if (!uid) break;
          const c = byUid(uid);
          c.location = LOC.HAND;
          c.owner = player.id;
        }
      }

      function deal(n) {
        S.players.forEach(p => draw(p, n));
      }

      function tableEntries() {
        if (!S) return [];
        return S.table.map(uid => {
          const c = byUid(uid);
          return { uid, rank: c ? c.rank : null };
        });
      }

      // Detección pura: recibe (rank de carta jugada, cartas visibles en mesa).
      // No consulta manos ajenas.
      function detectCaptures(rank, table) {
        const opts = [];
        if (RULES.equalityScope === 'whole-table') {
          if (table.length && table[table.length - 1].rank === rank) {
            opts.push({ type: 'igualdad', uids: table.map(e => e.uid), size: table.length });
          }
        } else {
          table.forEach((e, i) => {
            if (e.rank !== rank) return;
            const uids = RULES.equalityScope === 'whole-table'
              ? table.map(x => x.uid)
              : [e.uid];
            opts.push({ type: 'igualdad', uids, size: uids.length, index: i });
          });
        }

        for (let start = 0; start < table.length; start++) {
          const suffix = table.slice(start);
          if (suffix.length < RULES.ladderMinimumLength) continue;
          if (suffix[0].rank !== rank) continue;
          let ok = true;
          for (let i = 1; i < suffix.length; i++) {
            if (RANKS.indexOf(suffix[i].rank) !== RANKS.indexOf(suffix[i - 1].rank) + 1) {
              ok = false;
              break;
            }
          }
          if (ok) {
            opts.push({ type: 'escalera', uids: suffix.map(e => e.uid), size: suffix.length, start });
          }
        }

        const seen = new Set();
        return opts.filter(o => {
          const key = o.type + '|' + o.uids.join(',');
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      }

      function resolveCapture(options, player, rank) {
        if (options.length === 1) return options[0];
        const ordered = options.slice().sort((a, b) => {
          if (RULES.capturePrecedence === 'equality-first') {
            const pa = a.type === 'igualdad' ? 0 : 1;
            const pb = b.type === 'igualdad' ? 0 : 1;
            if (pa !== pb) return pa - pb;
          } else if (RULES.capturePrecedence === 'ladder-first') {
            const pa = a.type === 'escalera' ? 0 : 1;
            const pb = b.type === 'escalera' ? 0 : 1;
            if (pa !== pb) return pa - pb;
          }
          return b.size - a.size || (a.type === 'igualdad' ? -1 : 1);
        });
        addLog(
          'Ambigüedad con ' + rank + ': alternativas [' +
          options.map(o => o.type + '(' + o.size + ')').join(', ') +
          ']. Aplicada configuración provisional (' + RULES.capturePrecedence + ').'
        );
        return ordered[0];
      }

      function validate() {
        const errors = [];
        if (!S) return { ok: false, errors: ['Sin partida inicializada'] };
        if (S.cards.length !== 40) errors.push('El registro no tiene 40 cartas');
        const uids = new Set();
        const rankCount = {};
        RANKS.forEach(r => { rankCount[r] = 0; });
        S.cards.forEach(c => {
          if (uids.has(c.uid)) errors.push('UID duplicado: ' + c.uid);
          uids.add(c.uid);
          rankCount[c.rank] = (rankCount[c.rank] || 0) + 1;
          if (!Object.values(LOC).includes(c.location)) errors.push('Ubicación inválida: ' + c.uid);
          if (c.location === LOC.HAND && !c.owner) errors.push('Mano sin dueño: ' + c.uid);
          if (c.location === LOC.CAPTURED && !c.owner) errors.push('Captura sin dueño: ' + c.uid);
          if (c.location === LOC.DECK && c.owner) errors.push('Carta en mazo con dueño: ' + c.uid);
        });
        RANKS.forEach(r => {
          if (rankCount[r] !== 4) errors.push('El valor ' + r + ' tiene ' + rankCount[r] + ' copias');
        });
        S.table.forEach(uid => {
          const c = byUid(uid);
          if (!c || c.location !== LOC.TABLE) errors.push('Carta de mesa inconsistente: ' + uid);
        });
        const deckUids = new Set(S.deck);
        if (deckUids.size !== S.deck.length) errors.push('Mazo con duplicados');
        S.deck.forEach(uid => {
          const c = byUid(uid);
          if (!c || c.location !== LOC.DECK) errors.push('Carta del mazo inconsistente: ' + uid);
        });
        return { ok: errors.length === 0, errors };
      }

      function prepareSecondDeal() {
        addLog('Primera mano completada. Preparando segundo reparto.');
        const need = RULES.secondDealCards * S.players.length;
        if (S.deck.length < need && RULES.drawAfterPlay) {
          const tableUids = S.table.splice(0);
          tableUids.forEach(uid => {
            const c = byUid(uid);
            c.location = LOC.DECK;
            c.owner = null;
            c.capturedBy = null;
            S.deck.push(uid);
          });
          shuffle(S.deck);
          addLog('Configuración con robo activo: se reciclan cartas de mesa para completar el reparto (provisional). Las capturas NO se reciclan.');
        }
        if (S.deck.length < need) {
          addLog('ERROR: mazo insuficiente para el segundo reparto. La partida se detiene sin borrar cartas.');
          S.finished = true;
          paused = true;
          return;
        }
        S.players.forEach(p => draw(p, RULES.secondDealCards));
        S.phase = 2;
        S.repacks++;
        addLog('Segundo reparto: ' + RULES.secondDealCards + ' cartas por jugador desde el mazo restante. Capturas y cartas previas conservadas.');
      }

      function finish() {
        S.finished = true;
        paused = true;
        const resumen = S.players.map(p =>
          p.name + '=' + S.cards.filter(c => c.location === LOC.CAPTURED && c.owner === p.id).length
        ).join(', ');
        addLog('Operaciones de reparto completadas. Capturas: ' + resumen + '. Puntaje/victoria pendiente de regla oficial.');
      }

      function checkPhase() {
        const allEmpty = S.players.every(p => handOf(p.id).length === 0);
        if (S.phase === 1 && allEmpty) {
          prepareSecondDeal();
        } else if (S.phase === 2 && allEmpty) {
          finish();
        }
      }

      function advanceTurn() {
        S.turn = (S.turn + 1) % S.players.length;
      }

      function performPlay(player, uid, label) {
        if (!S || paused || S.finished) return false;
        const card = byUid(uid);
        if (!card || card.location !== LOC.HAND || card.owner !== player.id) return false;

        pushUndo(label || player.name + ' juega ' + card.rank);
        const options = detectCaptures(card.rank, tableEntries());
        const before = {
          table: S.table.slice(),
          captured: S.cards.filter(c => c.location === LOC.CAPTURED).map(c => ({ uid: c.uid, rank: c.rank, owner: c.owner })),
          handCounts: S.players.reduce((o, p) => { o[p.id] = handOf(p.id).length; return o; }, {}),
          turn: currentPlayer().id,
          phase: S.phase,
          repacks: S.repacks
        };
        const detail = {
          actor: player.name,
          actorId: player.id,
          handCardsBefore: handOf(player.id).map(c => ({ uid: c.uid, rank: c.rank })),
          tableBeforeCards: tableEntries(),
          rank: card.rank,
          playedUid: uid,
          alternatives: options.map(o => ({ type: o.type, size: o.size, uids: o.uids.slice() })),
          chosen: null,
          capturedUids: []
        };

        if (!options.length) {
          card.location = LOC.TABLE;
          card.owner = null;
          S.table.push(uid);
          addLog(player.name + ' bota ' + card.rank + ' a la mesa.');
        } else {
          const chosen = resolveCapture(options, player, card.rank);
          const capturedUids = [uid].concat(chosen.uids);
          chosen.uids.forEach(u => {
            const idx = S.table.indexOf(u);
            if (idx >= 0) S.table.splice(idx, 1);
          });
          capturedUids.forEach(u => {
            const c = byUid(u);
            c.location = LOC.CAPTURED;
            c.owner = player.id;
            c.capturedBy = { player: player.name, type: chosen.type, phase: S.phase };
          });
          detail.chosen = { type: chosen.type, size: chosen.size, uids: chosen.uids.slice() };
          detail.capturedUids = capturedUids.slice();
          addLog(
            player.name + ' captura ' + capturedUids.length + ' carta(s) [' +
            capturedUids.map(u => byUid(u).rank).join('-') + '] por ' + chosen.type + '.'
          );
        }

        if (RULES.drawAfterPlay && S.deck.length) draw(player, 1);
        checkPhase();
        if (!S.finished) advanceTurn();

        detail.index = S.timeline.length + 1;
        detail.tableBefore = before.table;
        detail.tableAfterCards = tableEntries();
        detail.tableAfter = S.table.slice();
        detail.capturedBefore = before.captured;
        detail.capturedAfter = S.cards.filter(c => c.location === LOC.CAPTURED).map(c => ({ uid: c.uid, rank: c.rank, owner: c.owner }));
        detail.handCountsBefore = before.handCounts;
        detail.handCountsAfter = S.players.reduce((o, p) => { o[p.id] = handOf(p.id).length; return o; }, {});
        detail.turnBefore = before.turn;
        detail.turnAfter = currentPlayer().id;
        detail.phaseBefore = before.phase;
        detail.phaseAfter = S.phase;
        detail.repacksAfter = S.repacks;
        detail.finished = S.finished;
        detail.log = S.log.length ? S.log[S.log.length - 1].msg : '';
        detail.snap = snapshotState();
        S.timeline.push(detail);

        renderSim();
        emitChange(detail);
        scheduleAI();
        return true;
      }

      function buildView(viewerId) {
        const own = S.cards
          .filter(c => c.location === LOC.HAND && c.owner === viewerId)
          .map(c => ({ uid: c.uid, rank: c.rank }));
        const table = tableEntries().map(e => ({ uid: e.uid, rank: e.rank }));
        const captured = RULES.aiAssumesCapturesVisible
          ? S.cards.filter(c => c.location === LOC.CAPTURED)
            .map(c => ({ uid: c.uid, rank: c.rank, owner: c.owner }))
          : S.cards.filter(c => c.location === LOC.CAPTURED && c.owner === viewerId)
            .map(c => ({ uid: c.uid, rank: c.rank, owner: c.owner }));
        const handCounts = {};
        S.players.forEach(p => {
          handCounts[p.id] = S.cards.filter(c => c.location === LOC.HAND && c.owner === p.id).length;
        });
        return {
          viewerId,
          hand: own,
          table,
          captured,
          deckCount: S.deck.length,
          handCounts,
          players: S.players.map(p => ({ id: p.id, name: p.name, human: p.human, team: p.team, seat: p.seat }))
        };
      }

      function riskFor(view, rank) {
        const known = view.hand.concat(view.table, view.captured);
        const pool = Math.max(0, 40 - known.length);
        const count = {};
        known.forEach(c => { count[c.rank] = (count[c.rank] || 0) + 1; });
        const same = Math.max(0, 4 - (count[rank] || 0));
        const i = RANKS.indexOf(rank);
        const next = i >= 0 && i + 1 < RANKS.length ? RANKS[i + 1] : null;
        const remNext = next ? Math.max(0, 4 - (count[next] || 0)) : 0;
        const n = view.handCounts[nextPlayerId(view.viewerId)] || 0;
        return hyper(pool, same, n) + (next ? hyper(pool, remNext, n) : 0);
      }

      function aiTurn() {
        if (!S || paused || S.finished) return false;
        const p = currentPlayer();
        if (!p || p.human) return false;
        const view = buildView(p.id);
        let best = null;
        view.hand.forEach(card => {
          const options = detectCaptures(card.rank, view.table);
          const score = options.length
            ? 1000 + Math.max.apply(null, options.map(o => o.size)) * 10
            : -riskFor(view, card.rank);
          if (!best || score > best.score) best = { card, score };
        });
        if (!best) return false;
        return performPlay(p, best.card.uid, 'IA ' + p.name + ' juega ' + best.card.rank);
      }

      function scheduleAI() {
        if (!S || paused || S.finished || currentPlayer().human) return;
        if (typeof setTimeout === 'function') {
          setTimeout(() => {
            if (S && !paused && !S.finished && !currentPlayer().human) aiTurn();
          }, aiDelay);
        }
      }

      function fmtCards(u) { return '<span class="px-1.5 py-0.5 rounded bg-white text-gray-950 font-extrabold">' + byUid(u).rank + '</span>'; }

      function renderSim() {
        if (!el('simTable')) return;
        el('simRulesNote').textContent = RULE_NOTE;

        if (!S) {
          el('simStatus').textContent = 'Sin iniciar';
          el('simMode').textContent = mode === 'team' ? 'YO + COMPA vs 2 PC' : 'YO vs 3 PC';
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

        const v = validate();
        el('simStatus').textContent = paused ? (S.finished ? 'Completada' : 'Pausada') : 'En juego';
        el('simMode').textContent = mode === 'team' ? 'YO + COMPA vs 2 PC' : 'YO vs 3 PC';
        el('simPhase').textContent = S.phase + ' / reparto ' + S.repacks;
        el('simTurn').textContent = currentPlayer().name;
        el('simDeck').textContent = S.deck.length + ' cartas';
        el('simIntegrity').textContent = v.ok ? '40/40 OK' : 'ERROR: ' + v.errors[0];
        el('simIntegrity').className = 'font-bold ' + (v.ok ? 'text-emerald-300' : 'text-rose-300');

        el('simPlayers').innerHTML = S.players.map(p => {
          const n = handOf(p.id).length;
          const cap = S.cards.filter(c => c.location === LOC.CAPTURED && c.owner === p.id).length;
          const act = currentPlayer().id === p.id ? 'border-emerald-400 bg-emerald-900/40' : 'border-emerald-900/50';
          const priv = p.human ? '' : ' · mano oculta';
          return '<div class="rounded-lg border ' + act + ' p-2">' +
            '<strong class="text-white">' + p.name + '</strong> · ' + (p.human ? 'Humano' : 'PC') +
            ' · Eq. ' + p.team + ' · Asiento ' + p.seat + '<br>' +
            '<span class="text-gray-400">mano ' + n + ' · capturas ' + cap + priv + '</span></div>';
        }).join('');

        el('simTable').innerHTML = S.table.length
          ? S.table.map(fmtCards).join('')
          : '<span class="text-gray-500">Mesa vacía</span>';

        el('simCaptured').innerHTML = S.players.map(p => {
          const cs = S.cards.filter(c => c.location === LOC.CAPTURED && c.owner === p.id);
          return '<div><strong class="text-gray-200">' + p.name + ':</strong> ' +
            (cs.length ? cs.map(c => c.rank).join(' ') : '—') + '</div>';
        }).join('');

        const cp = currentPlayer();
        if (cp && cp.human && !paused && !S.finished) {
          if (handoffFor !== cp.id) {
            el('simHand').innerHTML =
              '<div class="rounded-lg border border-amber-600/50 bg-amber-950/30 p-3 text-[11px] text-amber-200">' +
              'Turno privado de <strong>' + cp.name + '</strong>. Entrega el dispositivo y confirma antes de mostrar la mano.' +
              '<button onclick="Sim40.revealHand()" class="mt-2 block w-full py-1.5 rounded-lg text-xs font-bold bg-amber-600/30 border border-amber-500/50 hover:bg-amber-600/50 cursor-pointer">Mostrar mi mano</button>' +
              '</div>';
          } else {
            el('simHand').innerHTML = handOf(cp.id).map(c =>
              '<button onclick="Sim40.playCard(\'' + c.uid + '\')" class="px-2 py-1 rounded-lg bg-white text-gray-950 font-extrabold text-xs hover:bg-emerald-200 cursor-pointer">' +
              c.rank + '</button>'
            ).join('') || '<span class="text-gray-500">Sin cartas</span>';
          }
        } else {
          el('simHand').innerHTML = '<span class="text-gray-500">' +
            (S.finished ? 'Partida completada' : 'Turno de ' + (cp ? cp.name : '—')) + '</span>';
        }

        el('simLog').innerHTML = S.log.slice(-25).reverse().map(l =>
          '<div><span class="text-gray-500">' + l.n + '.</span> ' + l.msg + '</div>'
        ).join('') || '<span class="text-gray-500">Sin acciones</span>';
      }

      function setMode(kind) {
        if (S) {
          S = null;
          undoStack = [];
          paused = false;
        }
        mode = kind === 'team' ? 'team' : 'solo';
        handoffFor = 'yo';
        const a = el('simModeSoloBtn'), b = el('simModeTeamBtn');
        if (a && b) {
          a.className = mode === 'solo'
            ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white shadow cursor-pointer'
            : 'px-3 py-1.5 rounded-lg text-xs font-bold bg-transparent border border-emerald-800/60 text-gray-400 hover:text-white cursor-pointer';
          b.className = mode === 'team'
            ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white shadow cursor-pointer'
            : 'px-3 py-1.5 rounded-lg text-xs font-bold bg-transparent border border-emerald-800/60 text-gray-400 hover:text-white cursor-pointer';
        }
        renderSim();
      }

      function start(seed) {
        seedRand(seed === undefined ? 20241127 : seed);
        S = {
          cards: buildDeck(),
          players: makePlayers(mode),
          table: [],
          deck: [],
          turn: 0,
          phase: 1,
          repacks: 1,
          finished: false,
          log: [],
          timeline: [],
          initialSnapshot: null
        };
        paused = false;
        undoStack = [];
        handoffFor = 'yo';
        S.deck = S.cards.filter(c => c.location === LOC.DECK).map(c => c.uid);
        shuffle(S.deck);
        deal(RULES.firstDealCards);
        addLog('Partida iniciada (' + (mode === 'team' ? 'YO + COMPA vs 2 PC' : 'YO vs 3 PC') + '). Reparto 1: ' + RULES.firstDealCards + ' cartas por jugador.');
        S.initialSnapshot = snapshotState();
        renderSim();
        emitChange(null);
        scheduleAI();
        return validate();
      }

      function togglePause() {
        if (!S) return;
        paused = !paused;
        addLog(paused ? 'Partida pausada.' : 'Partida reanudada.');
        renderSim();
        scheduleAI();
      }

      function reset() {
        S = null;
        paused = false;
        undoStack = [];
        handoffFor = 'yo';
        seedRand(20241127);
        renderSim();
        emitChange(null);
      }

      function undo() {
        if (!undoStack.length) return false;
        const item = undoStack.pop();
        S = item.snap.S;
        rngState = item.snap.rngState;
        mode = item.snap.mode;
        paused = item.snap.paused;
        addLog('Deshecho: ' + item.label);
        S.initialSnapshot = snapshotState();
        renderSim();
        emitChange(null);
        scheduleAI();
        return true;
      }

      function playCard(uid) {
        if (!S || paused || S.finished) return false;
        const p = currentPlayer();
        if (!p || !p.human) return false;
        if (handoffFor !== p.id) return false;
        return performPlay(p, uid);
      }

      function revealHand() {
        if (!S || paused || S.finished) return false;
        const p = currentPlayer();
        if (!p || !p.human) return false;
        handoffFor = p.id;
        renderSim();
        return true;
      }

      function syncCounter() {
        if (!S) return false;
        const view = buildView('yo');
        const counts = {};
        RANKS.forEach(r => { counts[r] = { seen: 0, inHand: 0 }; });
        view.hand.forEach(c => { counts[c.rank].inHand++; });
        view.table.forEach(c => { counts[c.rank].seen++; });
        view.captured.forEach(c => { counts[c.rank].seen++; });
        RANKS.forEach(r => {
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

      function setAiDelay(ms) {
        aiDelay = Math.max(0, Number(ms) || 0);
        return aiDelay;
      }

      function runAllAI(max) {
        let n = 0;
        const limit = max || 30;
        while (n < limit && S && !paused && !S.finished && !currentPlayer().human) {
          if (!aiTurn()) break;
          n++;
        }
        return n;
      }

      window.Sim40 = {
        RULES,
        LOC,
        start,
        reset,
        setMode,
        togglePause,
        setAiDelay,
        undo,
        playCard,
        revealHand,
        syncCounter,
        aiTurn,
        runAllAI,
        validate,
        buildView,
        detectCaptures,
        currentPlayer: () => currentPlayer(),
        getState: () => S,
        getTimeline: () => S ? S.timeline.slice() : [],
        getHandoffFor: () => handoffFor
      };

      if (typeof window.addEventListener === 'function') {
        window.addEventListener('load', renderSim);
      }
    })();
  