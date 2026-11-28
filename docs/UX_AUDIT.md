# Auditoría integral: Entrenador de 40 Ecuatoriano — UX, aprendizaje y arquitectura

> **Alcance de esta fase:** Diagnóstico y propuesta fundamentada sin modificar ningún archivo de código, estilos, reglas ni pruebas del repositorio.
>
> **Metodología y límites de verificación:** Todas las afirmaciones sobre arquitectura, reglas, lógica pedagógica, textos de interfaz y bugs se verificaron directamente mediante lectura íntegra del código fuente (`6.326` líneas en el repositorio), la ejecución completa de la suite `npm test` (`111` pruebas pasadas, `0` fallidas) y una ejecución muestral de simulaciones IA vs IA (`node tests/simulate.js 30`, `300` partidas, `0` anomalías). **No se verificó** el renderizado ni la interacción en un navegador web real, no se ejecutaron pruebas de usabilidad con personas reales sin experiencia en 40 y no se contrastaron variantes regionales del juego fuera de lo documentado en [`README.md`](file:///home/chae/Proyectos/entrenador-de-40/README.md).

---

## 1. Resumen ejecutivo

### Diagnóstico honesto

El proyecto tiene una **base de ingeniería notablemente sólida**, pero **como producto educativo para personas que nunca han jugado 40 fracasa en su objetivo principal**.

Desde el punto de vista técnico, la arquitectura es limpia: las reglas puras están aisladas en [`rules40.js`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js), el estado determinista y las vistas sin fuga de información oculta viven en [`game40.js`](file:///home/chae/Proyectos/entrenador-de-40/game40.js), la soberanía del turno humano está blindada en [`flow40.js`](file:///home/chae/Proyectos/entrenador-de-40/flow40.js), la IA en [`ai40.js`](file:///home/chae/Proyectos/entrenador-de-40/ai40.js) no hace trampa, la suite de [`tests/`](file:///home/chae/Proyectos/entrenador-de-40/tests/run.js) verifica 111 invariantes reales sin dependencias externas y todo funciona abriendo archivos locales (`file://`).

Sin embargo, la capa de experiencia de usuario y el entrenador pedagógico ([`entrenador_40_ecuatoriano.html`](file:///home/chae/Proyectos/entrenador-de-40/entrenador_40_ecuatoriano.html), [`entrenador.js`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js), [`entrenador.css`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css) y [`coach40.js`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js)) están construidos desde la mentalidad de un ingeniero que ya conoce el 40, no desde la de un principiante:

1. **Bloqueo e incomprensión desde el segundo cero:** Al abrir la aplicación se arranca inmediatamente una partida real (`newGame()` en [`entrenador.js#L687`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L687)) sin tutorial ni bienvenida. En aproximadamente la mitad de las aperturas empieza jugando el rival, y como el ritmo por defecto es `paused`, el novato ve sus cartas deshabilitadas al 45 % de opacidad y la pantalla detenida esperando que descubra el botón `Avanzar ▸` ([`#advanceBtn`](file:///home/chae/Proyectos/entrenador-de-40/entrenador_40_ecuatoriano.html#L103)).
2. **Paradoja del modo `Aprender`:** El modo destinado a principiantes es, paradójicamente, el **más saturado visualmente**. Desde el primer turno muestra simultáneamente una matriz de memoria de 40 cartas abierta por defecto, porcentajes hipergeométricos, inferencias, un marcador con tres codificaciones distintas (cifra, barra con hitos `30/38/40` y "perros" sin explicar), 5 chips de reflexión y un flujo de 5 pasos partido entre columna izquierda, derecha y barra central.
3. **Un coach honesto en lo estadístico, pero pobre en lo didáctico y con errores concretos:** [`coach40.js`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js) tiene principios valiosos (no espía manos ajenas, etiqueta lo conocido frente a lo inferido/estimado y no castiga por la suerte posterior), pero repite 5 lecciones genéricas estáticas, no explica qué cartas tiene el jugador, esconde las recomendaciones tras dos clics de pista sin detallar sumas ni escaleras, juzga al principiante usando la IA fuerte de memoria perfecta y contiene bugs reales en sus explicaciones (como informar `"+60 punto(s) más"` cuando una alternativa ganaba, o mencionar `"limpia (+2)"` y `"cuentan para el cartón"` cuando las reglas de 30 y 38 los anulan).
4. **Desajuste entre los 3 modos actuales y los 3 perfiles objetivo:** Hoy existen `Aprender`, `Practicar` y `Partida real`, que modulan cuántas cajitas se muestran pero **no adaptan el lenguaje, las reglas explicadas ni los criterios de evaluación** a los perfiles **Principiante**, **Intermedio** y **Avanzado**.

### La buena noticia

No hace falta reescribir el motor ni introducir frameworks ni dependencias. El repositorio ya cuenta con piezas infrautilizadas que permiten construir un entrenador de primer nivel: [`Game40.setup()`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L512-L566) para escenarios de tutorial guiados, `entry.viewBefore` en el timeline para evaluación contextual y repetición de jugadas con `undo()`, y `CARD_RANKS` en [`prob40.js`](file:///home/chae/Proyectos/entrenador-de-40/prob40.js#L25-L36) con apoyos nemotécnicos hoy ausentes del entrenador.

---

## 2. Diagnóstico de la experiencia actual

Esta sección evalúa la aplicación actual ([`entrenador_40_ecuatoriano.html`](file:///home/chae/Proyectos/entrenador-de-40/entrenador_40_ecuatoriano.html)) poniéndose en los zapatos de alguien que abre la página sin haber jugado jamás al 40 ecuatoriano.

### 2.1. Entrada en frío y fricción del primer minuto

- **Sin ruta de entrada para principiantes:** [`entrenador.js#L687`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L687) ejecuta `newGame()` en la carga inicial con `exp: 'learn'`, `mode: '1v1'`, `level: 'basic'`, `speed: 'paused'`. No existe pantalla de bienvenida, evaluación de experiencia ni primer contacto guiado.
- **50 % de probabilidad de empezar "roto" a ojos de un novato:** [`startHand()`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L194-L198) elige aleatoriamente al repartidor (`Math.floor(R.rngNext(S) * n)`). Cuando reparte el jugador humano (`dealer = 0` en 1v1), abre turno la IA (`rival`). Con `speed: 'paused'`, el sistema se detiene esperando un clic en [`#advanceBtn`](file:///home/chae/Proyectos/entrenador-de-40/entrenador_40_ecuatoriano.html#L103) (`Avanzar ▸`). Mientras tanto:
  - Las 5 cartas de `Mi mano` aparecen atenuadas (`button.card:disabled { opacity: .45 }`, [`entrenador.css#L159`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L159)).
  - El área principal bajo la mano (`#actionPanel`) solo muestra `"Esperando la jugada de RIVAL."` ([`entrenador.js#L272`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L272)), **sin indicar allí que hay que pulsar `Avanzar ▸`**. Ese aviso vive arriba en `#flowText` ([`entrenador.js#L195`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L195)).
  - Para alguien que no entiende el juego, la app parece congelada o averiada.
- **Un manual denso como única puerta de entrada:** El botón `Cómo se juega` (`#helpBtn`) abre `#helpOverlay` ([`entrenador_40_ecuatoriano.html#L167-L178`](file:///home/chae/Proyectos/entrenador-de-40/entrenador_40_ecuatoriano.html#L167-L178)): un muro de seis párrafos sin ilustraciones, cartas de ejemplo ni interacción, que introduce de golpe 11 conceptos técnicos (`reparto`, `mano`, `igualdad`, `suma`, `figuras`, `escalera`, `caída`, `limpia`, `ronda`, `castigo`, `cartón`, `regla de 38`, `perros`).

### 2.2. Elementos que generan sobrecarga visual

En el primer turno del modo `Aprender` (`exp: 'learn'`), la pantalla despliega **más de 15 bloques de información compitiendo por atención**:

1. `.topbar` con subtítulo conceptual (`Observa · piensa · juega · aprende`) y tres botones (`Coach`, `Cómo se juega`, `Calculadora`).
2. Acordeón `<details id="setup">` con resumen de 4 parámetros (`Aprender · 1 vs 1 · IA básica · ritmo pausado`).
3. `#scoreboard`: dos tarjetas con puntaje grande, barra de progreso con 3 marcas (`30`, `38`, `40`), grupo de cartas "perros" y bloque central `#matchInfo`.
4. `#board`: asiento del rival (nombre, etiqueta de IA, 5 dorsos, contadores de mano y capturas) + paño `#felt` (cabecera con 3 contadores, cartas de mesa, pie con estado de turno).
5. `#flowBar`: texto de estado, texto de última jugada (enriquecido con inferencias), selector de 4 velocidades (`Pausado`, `Lento`, `Normal`, `Rápido`), botón `Avanzar ▸` y `↶ Deshacer`.
6. `#handDock`: barra de 5 pasos (`1 Observar · 2 Analizar · 3 Pensar · 4 Jugar · 5 Aprender`), título con capturas propias, subtítulo de ayuda, 5 cartas y `#actionPanel`.
7. `<aside id="coach">` (330 px fijos en escritorio): `#panelNow` (`Coach · ahora` con lecciones y situación), `#panelFeedback` (`Paso 5 · Aprender: tu última jugada` en cuanto juegas el primer turno) y el panel de pestañas con **`Memoria` abierta por defecto**: cuadrícula de 10 valores × 4 círculos + textos estadísticos de cuántas cartas faltan + porcentajes hipergeométricos + inferencias.

Para alguien que aún no distingue una **caída** de una **igualdad**, presentar una matriz de 40 cartas y probabilidades hipergeométricas en el turno 1 es abrumador.

### 2.3. Información redundante o prematura

| Qué se repite o llega antes de tiempo | Evidencia en código | Por qué estorba |
|---|---|---|
| `Mano X · Reparto Y/Z` duplicado | `#matchInfo` ([`entrenador.js#L133`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L133)) y `#phaseLabel` ([`entrenador.js#L182`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L182)) | Ocupa cabecera del marcador y cabecera del tapete con exactamente el mismo dato. |
| Quién tiene el turno en 4 sitios a la vez | `#turnLabel` ([`entrenador.js#L184-L185`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L184-L185)), `#flowText` (`L193-196`), `#handStatus` (`L260-263`), `#actionPanel` (`L272`) + `.seat.active` | Diluye la señal principal: "es tu turno" vs "esperando a rival". |
| `C.situation()` repite marcador y mesa en texto | [`coach40.js#L442`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L442) | `"Marcador: tú 0 · ellos 0. Mesa: vacía."` narra literalmente lo que ya está dibujado al lado en `#scoreboard` y `#tableCards`. |
| Previsualización duplicada al elegir opción | `o.summary` dentro de `.poss` ([`coach40.js#L281`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L281)) y `footFacts` ([`entrenador.js#L317`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L317)) | Tras pulsar una opción en `#actionPanel`, el pie repite lo mismo que acabas de leer en el botón seleccionado. |
| Matriz de memoria y probabilidades abierta en `Aprender` | `ui.tab = 'memory'` ([`entrenador.js#L46`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L46)), `M().insights = true` ([`entrenador.js#L27`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L27)) | El conteo de 40 cartas y las estimaciones hipergeométricas pertenecen al aprendizaje intermedio/avanzado, no al minuto 1 de un principiante. |
| "Perros" visibles sin explicación | `dogsHtml()` ([`entrenador.js#L92-L111`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L92-L111)) | Muestra cartas `8`, `9`, `10`, `★` y cartas boca abajo con `"10"` encima junto al número y la barra. Un principiante que ve cartas `8, 9, 10` puede creer que existen en el juego (cuando la baraja salta de `7` a `J`). |
| Hitos `30` y `38` sin leyenda en marcador | `.tick` en [`entrenador.js#L127-L129`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L127-L129) | Al inicio (0–0) aparecen ticks marcados `30`, `38` y `40` sin explicar qué significan hasta que el equipo alcanza ese puntaje (`pills` en `L119-120`). |

### 2.4. Controles cuyo propósito no resulta evidente y fallos de interacción

1. **La `.flowbar` rompe la mesa y genera fatiga de clics:** Situada físicamente entre `#board` (mesa) y `#handDock` (tu mano) en [`entrenador_40_ecuatoriano.html#L88-L106`](file:///home/chae/Proyectos/entrenador-de-40/entrenador_40_ecuatoriano.html#L88-L106), separa visualmente tus cartas del tapete donde caen. Además, en modo `2 vs 2` con ritmo `Pausado`, tras cada turno humano el usuario debe pulsar `Avanzar ▸` **cuatro veces** (1 por `Continuar ▸` tras `holdAfterHuman`, más 3 por `RIVAL 1`, `MI COMPA` y `RIVAL 2`) antes de volver a jugar.
2. **Distinción oscura entre `Pausado` y `Continuar ▸`:** En `Aprender` (`hold: true`), el botón `#advanceBtn` cambia de etiqueta entre `Avanzar ▸` y `Continuar ▸` ([`entrenador.js#L208`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L208)). Si el usuario cambia el ritmo a `Normal` esperando que la IA juegue sola, descubre que tras cada jugada suya la IA sigue detenida por `held` y debe pulsar `Continuar ▸` igualmente.
3. **Etiquetas crípticas sobre cartas y asientos:**
   - `.card.capturable::after` ([`entrenador.css#L161`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L161)) pone un icono `✦` dorado en la esquina de algunas cartas de la mano, **sin texto, leyenda ni tooltip** que explique que significa "esta carta puede capturar algo".
   - El badge `R` junto al nombre del repartidor ([`entrenador.js#L155, #L239`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L155)) solo tiene `title="Reparte esta mano"`, inaccesible en pantallas táctiles y ambiguo (puede confundirse con "Ronda" o "Rival").
   - `.card.fall-card::after` ([`entrenador.css#L163`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L163)) etiqueta la carta en mesa como `"recién botada"`, pero no explica en ese lugar que igualarla da **CAÍDA (+2)**.
   - `.card.ronda-mark` ([`entrenador.css#L165`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L165)) solo añade un borde ámbar sin insignia ni explicación sobre la propia carta.
4. **Bug en la leyenda de `Memoria`:** En [`entrenador.js#L438-L440`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L438-L440):
   ```js
   $('memoryLines').innerHTML = (M().insights && !cfg.memoryHidden)
     ? linesHtml(C.memoryInsights(view)) : '<div class="cl dato"><small>Conocido</small>' +
       (cfg.memoryHidden ? 'Conteo oculto: intenta recordar qué salió.' : 'Verde = tu mano · dorado = ya jugadas.') + '</div>';
   ```
   El texto explicativo `'Verde = tu mano · dorado = ya jugadas.'` **solo se muestra cuando `M().insights` es falso** (es decir, en `Partida real`). En `Aprender` y `Practicar`, donde `M().insights === true`, los puntos verdes y dorados de `#memoryGrid` aparecen **sin ninguna leyenda de color**.
5. **Controles de escalera poco claros:** Al capturar con escalera disponible, [`entrenador.js#L298-L304`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L298-L304) dibuja pequeños rectángulos con letras/números (`data-act="step"`), por ejemplo `[J] [Q] [K]`. Para un principiante no es evidente por qué `7` salta a `J`, ni que al tocar `Q` se llevan tanto `J` como `Q`, hasta después de pulsar y leer el pie. Además, en mesa (`#tableCards`), las cartas de escalera solo se marcan después de haber hecho clic en los botones de paso.
6. **Bug funcional al marcar `Sin animaciones`:** En [`entrenador.js#L479`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L479), activar `#skipAnim` (`cfg.skip`) ejecuta `if (cfg.skip) { ui.bannerQueue = []; return; }`, **suprimiendo por completo los avisos visuales de caída, limpia, ronda, castigo, cartón y victoria** en `#banner` en lugar de limitarse a quitar la animación CSS (`body.no-anim`).
7. **Cambiar configuración destruye la partida:** Modificar experiencia (`learn` / `practice` / `real`), nivel de IA o modalidad dispara `confirmRestart()` y `newGame()` ([`entrenador.js#L593-L623`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L593-L623)). Si un principiante quiere probar un consejo en `Practicar` o consultar las ayudas de `Aprender` a mitad de partida, pierde su partida actual.
8. **Salto abrupto al enlace `Calculadora`:** El enlace de `.topbar` ([`entrenador_40_ecuatoriano.html#L18`](file:///home/chae/Proyectos/entrenador-de-40/entrenador_40_ecuatoriano.html#L18)) saca al usuario de la página sin advertirle que perderá su partida en curso (no hay `localStorage` ni persistencia), lo lleva a una interfaz visualmente ajena (Tailwind oscuro verde/cian dependiente de internet por CDN) y llena de textos desactualizados heredados de una versión anterior (`"pendiente de validación"`, `"Captura por escalera: sin calcular"`, [`contador_y_calculadora_de_probabilidades_40_ecuatoriano.html#L244, #L275`](file:///home/chae/Proyectos/entrenador-de-40/contador_y_calculadora_de_probabilidades_40_ecuatoriano.html#L244) y [`sim40-core.js#L435`](file:///home/chae/Proyectos/entrenador-de-40/sim40-core.js#L435)).

### 2.5. Información dispersa y problemas de jerarquía visual

- **Ojo saltando por 5 zonas para una sola decisión:** En modo `Aprender`, un jugador que selecciona una carta tiene que mirar:
  1. Sus cartas abajo a la izquierda (`#handCards`).
  2. Las posibilidades y botones de confirmación abajo a la derecha (`#actionPanel`).
  3. Las cartas resaltadas en el centro-arriba (`#tableCards`).
  4. La lección teórica en la columna derecha (`#coachNow`), separada de la acción.
  5. Tras confirmar, la evaluación aparece en otro panel (`#panelFeedback`) de la columna derecha, y si está en móvil/tablet (`<= 1050px`), **queda oculta dentro de un cajón inferior colapsado a 46 px** ([`entrenador.css#L380-L391`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L380-L391)) donde `#drawerBrief` solo muestra el primer texto de `#coachNow`, ni siquiera el veredicto de `#panelFeedback`.
- **Stepper inconsistente:** El indicador de 5 pasos (`#stepper`, [`entrenador.js#L217-L230`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L217-L230)) resalta simultáneamente los pasos 3 y 4 (`active = [3, 4]`) al elegir posibilidad, mientras el Paso 5 (`5 Aprender`) se ilumina después en el stepper pero su contenido está fuera del dock, en el panel lateral del coach.
- **Fin de mano sin pausa ni conteo comprensible del cartón:** Cuando se juega la última carta de una mano, [`endHand()`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L205-L228) calcula el cartón e **inmediatamente llama a `startHand()`** (`L227`), limpiando la mesa y repartiendo la mano siguiente en el mismo tick. El jugador solo ve un banner fugaz de `1.25 s` ([`entrenador.js#L472`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L472)) con `CARTÓN +X` (o ni siquiera eso si es 0, o si activó `Sin animaciones`), sin poder revisar cuántas cartas capturó cada equipo, qué cartas sobraron en mesa ni por qué sumó (o dejó de sumar por tener ≥30 o 38 puntos). Además, durante la mano, en `2 vs 2` las capturas se muestran por jugador individual (`#handTitle` y `.seat .s-meta`) y en ningún sitio se ve la suma del equipo hacia el umbral clave de **20 cartas**.

### 2.6. Acciones que requieren conocimiento previo del juego

| Concepto necesario para entender la UI actual | Dónde se asume sin explicar en contexto |
|---|---|
| Los palos (`oros, copas, espadas, bastos`) son decorativos | [`entrenador.js#L15-L16`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L15-L16) dibuja 4 palos distintos en las cartas; `#helpOverlay` no dice en ningún lugar que el palo no importa para capturar ni hacer escalera. |
| `As = 1`, `J/Q/K` no valen `11/12/13` para sumar | `#helpOverlay` lo menciona de pasada, pero en el tablero nada recuerda el valor de `A` ni por qué una `J` no puede sumar `5 + 6` o un `7` no suma con figuras. |
| Salto `7 → J → Q → K` (sin `8, 9, 10`) | Solo visible en botones de paso cuando ya existe escalera o en la calculadora externa (que tiene los iconos nemotécnicos de `Prob40.CARD_RANKS`, ausentes del entrenador). |
| Por qué existe `"No capturar"` cuando sí puedes capturar | [`describeOptions()`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L266) ofrece `"No capturar: dejar el X en la mesa"`, pero no explica al novato cuándo conviene (p. ej., conservar una carta o no abrir mesa). |
| Diferencia entre `Igualdad`, `Caída` y `Castigo` | El novato ve una carta con tag `CAÍDA +2` junto a otra de igualdad normal sin entender por qué una vale +2 y la otra 0. |
| Qué es `Ronda` y qué obligación impone | El badge `Ronda de X` y el aviso de [`entrenador.js#L261`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L261) dicen que debes `"botar"` ese valor; no explican qué es la ronda ni por qué el rival puede cobrarte 10 puntos (castigo). |
| Reglas de `30` (sin cartón) y `38` (solo caída gana) | Aparecen como marcas y píldoras breves, pero sin explicar sus consecuencias estratégicas al jugar. |

### 2.7. Evaluación por componente de la interfaz actual

| Componente | Estado actual (referencias) | Diagnóstico crítico |
|---|---|---|
| **Mesa (`.board`, `.felt`)** | [`entrenador_40_ecuatoriano.html#L71-L86`](file:///home/chae/Proyectos/entrenador-de-40/entrenador_40_ecuatoriano.html#L71-L86), [`renderTable`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L163-L186) | Clara visualmente en reposo, pero cortada del dock de mano por `.flowbar`. El orden de mesa no refleja cuándo llegó una carta salvo por la etiqueta `"recién botada"`. |
| **Cartas (`.card`)** | [`cardHtml`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L73-L83), [`entrenador.css#L145-L165`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L145-L165) | Legibles y limpias, pero sobrecargadas de signos sin leyenda (`✦`, borde ámbar de ronda, `recién botada`). En `As` muestra `<small>As</small>` pero no indica valor `1`. |
| **Marcador (`#scoreboard`)** | [`renderScore`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L113-L134), [`perros40.js`](file:///home/chae/Proyectos/entrenador-de-40/perros40.js) | Excesivo en altura y densidad conceptual: combina número, barra con `30/38/40`, píldoras y cartas "perros" (`8, 9, 10, ★`) que confunden a novatos. No muestra progreso de cartón (`X / 20`). |
| **Coach (`#coach` + `#actionPanel`)** | [`coach40.js`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js), [`renderActions`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L266-L348), [`renderCoachNow`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L358-L426) | Partido en 3 sitios (`#actionPanel`, `#panelNow`, `#panelFeedback`), texto plano sin resaltar cartas, consejos repetitivos, y oculto en móvil detrás de un drawer cerrado. |
| **Memoria (`#tabMemory`)** | [`renderMemory`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L428-L440) | Útil para jugadores intermedios/avanzados, pero visible por defecto desde el primer segundo en `Aprender`, y sin leyenda de colores en `Aprender` y `Practicar` por bug condicional. |
| **Historial (`#tabHistory`)** | [`renderMemory`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L441-L448) | Lista de texto plano invertida (últimos 40 eventos) escondida tras pestaña; no agrupa por mano/reparto ni permite filtrar eventos clave (caídas, limpias, cartones). |
| **Controles de aprendizaje** | `#setup`, `#flowBar`, `#stepper`, `#helpOverlay` | Demasiados interruptores mezclados (experiencia + modalidad + nivel IA + ritmo + animaciones) y ningún tutorial interactivo. |

---

## 3. Problemas priorizados por impacto

| Prioridad | Problema | Evidencia exacta en el código | Perfil más afectado | Impacto en el producto |
|---|---|---|---|---|
| **P0** | **Ausencia de tutorial inicial y arranque directo en partida congelada (~50 % de veces empieza la IA en pausa)** | [`entrenador.js#L42, #L687`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L42), [`game40.js#L195`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L195), [`entrenador.css#L159`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L159) | Principiante | Abandono inmediato: el usuario ve cartas apagadas sin saber cómo jugar ni qué botón desbloquea la mesa. |
| **P0** | **Sobrecarga cognitiva en el modo `Aprender`** (memoria 40 cartas + probabilidades + inferencias + 5 chips + perros + 5 pasos dispersos) | [`entrenador.js#L24-L29, #L46, #L438`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L24-L29), [`entrenador_40_ecuatoriano.html#L108-L156`](file:///home/chae/Proyectos/entrenador-de-40/entrenador_40_ecuatoriano.html#L108-L156) | Principiante | Confusión extrema: el modo supuestamente guiado muestra más datos estadísticos que el modo libre. |
| **P0** | **Feedback post-jugada oculto en móvil/tablet (`<=1050px`)** | [`entrenador.css#L380-L392`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L380-L392), [`entrenador.js#L392, #L401-L426`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L401-L426) | Todos (móvil/tablet) | Paso 5 (`Aprender`) pide leer el resultado de la jugada mientras permanece cerrado en el cajón inferior. |
| **P0** | **El coach no enseña mecánicas ni explica decisiones reales paso a paso** (5 textos repetitivos, recomendaciones opacas sin decir qué suma/escalera usar) | [`coach40.js#L451-L474`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L451-L474), [`ai40.js#L143-L146`](file:///home/chae/Proyectos/entrenador-de-40/ai40.js#L143-L146) | Principiante e Intermedio | El usuario no aprende *por qué* una jugada es mejor o peor ni qué ocurrirá tras jugarla. |
| **P1** | **Bug pedagógico en `whyDiff`: reporta `"+60 punto(s) más"` cuando una alternativa ganaba la partida** | [`coach40.js#L479`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L479), [`ai40.js#L32, #L88`](file:///home/chae/Proyectos/entrenador-de-40/ai40.js#L32) | Todos | Falsedad manifiesta ante el usuario: en el 40 no existen jugadas de +60 puntos (`WIN = 60` es peso heurístico interno). |
| **P1** | **Bug de reglas en `reasonsOf`: afirma puntos de cartón con ≥30 y puntos de limpia en 38** | [`coach40.js#L146-L147`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L146-L147) | Todos | Contradice el marcador real y confunde al jugador sobre las reglas de 30 y 38. |
| **P1** | **Bug de caché en `ui.evalCache` al usar `Deshacer`** | [`entrenador.js#L395-L399, #L634`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L395-L399) | Todos | Al deshacer y jugar otra carta con el mismo índice `hand:n`, muestra la evaluación vieja de la jugada anulada. |
| **P1** | **Fin de mano instantáneo sin resumen de Cartón ni conteo por equipo visible** | [`game40.js#L227`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L227), [`entrenador.js#L158, #L240, #L472`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L158) | Principiante e Intermedio | El novato nunca entiende de dónde salen los +6/+8/+10/+12/+14/+16 puntos del cartón ni cuántas cartas lleva su equipo. |
| **P1** | **Evaluación injusta del principiante frente a IA `strong` (memoria perfecta)** | [`coach40.js#L500`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L500) | Principiante | Califica como `"mejorable"` jugadas normales solo por no haber memorizado las 40 cartas o no optimizar `cardW` en 0.5. |
| **P1** | **Bug de etiqueta en `describeOptions`: omite `LIMPIA +2` cuando la limpia depende de la escalera** | [`coach40.js#L273-L276`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L273-L276) | Todos | El jugador no ve que completando la escalera dejaría la mesa limpia (+2). |
| **P1** | **Bug de amenaza en `threats()`: ignora rondas anunciadas (`view.rondas`)** | [`coach40.js#L228-L255`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L228-L255) | Intermedio y Avanzado | Estima probabilidad hipergeométrica uniforme incluso cuando el rival anunció ronda de ese valor (`p = 100 %` real en [`ai40.js#L64-L77`](file:///home/chae/Proyectos/entrenador-de-40/ai40.js#L64-L77)). |
| **P1** | **Bug en leyenda de `Memoria`: colores ocultos en `Aprender` y `Practicar`** | [`entrenador.js#L438-L440`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L438-L440) | Principiante e Intermedio | Los círculos verdes y dorados carecen de explicación precisamente en los modos de aprendizaje. |
| **P1** | **Bug en `Sin animaciones`: silencia los banners de puntos y eventos** | [`entrenador.js#L479`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L479) | Accesibilidad / Todos | Desactivar animaciones elimina los avisos de caída, limpia, ronda, castigo y cartón. |
| **P2** | **`.flowbar` separa mano y mesa; exceso de clics en `2 vs 2` pausado** | [`entrenador_40_ecuatoriano.html#L88-L106`](file:///home/chae/Proyectos/entrenador-de-40/entrenador_40_ecuatoriano.html#L88-L106) | Todos | Rompe la continuidad espacial mesa ↔ mano y hace tediosos los turnos de 3 IAs. |
| **P2** | **Cambio de nivel/experiencia reinicia toda la partida** | [`entrenador.js#L593-L623`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L593-L623) | Todos | Impide consultar o ajustar el nivel de ayuda durante una mano real. |
| **P2** | **Texto impreciso sobre ronda obligatoria (`"debes botar"`)** | [`game40.js#L152, #L348`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L152), [`coach40.js#L104`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L104) | Principiante | Dice `"botar"` aunque el motor permite también capturar con esa carta en su primer turno. |
| **P2** | **Falta de herramientas analíticas reales para el perfil Avanzado** | [`entrenador.js#L35-L39`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L35-L39) | Avanzado | `Partida real` simplemente apaga el coach; no ofrece desglose EV/riesgo, estadísticas por mano ni revisión pospartida profunda. |
| **P2** | **Inaccesibilidad por teclado y falta de gestión de foco en modales** | [`entrenador.js#L541-L561, #L673-L674`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L541-L561) | Accesibilidad / Teclado | Reemplazar `innerHTML` en cada `render()` destruye el foco actual; `#helpOverlay` no cierra con `Escape` ni atrapa foco. |
| **P3** | **Textos heredados desactualizados en la Calculadora y CSS muerto de v1** | [`contador_y_calculadora_de_probabilidades_40_ecuatoriano.html#L148-L275`](file:///home/chae/Proyectos/entrenador-de-40/contador_y_calculadora_de_probabilidades_40_ecuatoriano.html#L148-L275), [`entrenador.css#L168-L192, #L236-L238`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L168-L192) | Todos / Mantenedores | Genera desconfianza al mencionar "reglas pendientes de validación" ya implementadas y complica el CSS. |

---

## 4. Auditoría pedagógica del coach

El corazón pedagógico del proyecto vive en [`coach40.js`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js) (576 líneas) conectado a [`entrenador.js`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js). Su diseño tiene una base ética y técnica muy valiosa: trabaja estrictamente sobre `game.buildView()`, distingue en datos (`kind`) entre `dato` (Conocido), `infer` (Inferencia), `prob` (Probabilidad), `supuesto` (Suposición), `consejo` (Idea) y `aviso` (Ojo), y evalúa la jugada humana usando `entry.viewBefore` en lugar de castigar por la suerte posterior.

Sin embargo, al auditarlo frente a las **8 capacidades pedagógicas requeridas**, el resultado real queda muy por debajo de lo esperado.

### 4.1. Evaluación frente a las 8 capacidades objetivo

| Capacidad requerida | Estado actual | Cómo funciona hoy (evidencia) | Deficiencias críticas |
|---|---|---|---|
| **1. Explicar qué cartas tiene el jugador** | **No implementado en UI** | `C.analyzeHand(view)` existe en [`coach40.js#L70-L89`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L70-L89), pero **no es llamado en ningún punto de `entrenador.js`** (código muerto en interfaz). | Al empezar el turno no hay resumen natural de la mano (p. ej., qué cartas capturan, cuáles están duplicadas/protegidas, qué valores son figuras o As=1, ni cuál está expuesta). Solo hay un símbolo `✦` sin explicar. |
| **2. Identificar las jugadas posibles** | **Parcial** | [`describeOptions()`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L258-L286) lista `botar`, `igualdad` y `suma` para la carta seleccionada, más longitud de escalera. | No muestra un panorama global de opciones en toda la mano antes de clicar cartas; además evalúa `ladder: 0` en [`coach40.js#L273`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L273), por lo que **no etiqueta `LIMPIA +2`** cuando la limpia ocurre tras la escalera. |
| **3. Recomendar qué carta jugar** | **Deficiente y oculto** | Solo accesible tras hacer clic en `Pedir una pista` → `Ver sugerencia` ([`hintHtml`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L339-L348)). Nivel 1 ([`coach40.js#L469-L473`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L469-L473)) usa solo 3 frases fijas; nivel 2 llama a `suggest(view)`. | `suggest()` usa `AI.describe(a)` ([`ai40.js#L143-L146`](file:///home/chae/Proyectos/entrenador-de-40/ai40.js#L143-L146)), que produce textos opacos como `"jugar 7 y capturar por suma + escalera de 2"`, **sin decir qué cartas suman 7 ni qué cartas forman la escalera**, ni resaltar visualmente la carta recomendada. |
| **4. Explicar por qué esa carta es conveniente** | **Superficial y con errores** | [`reasonsOf(e)`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L142-L150) redacta hasta 3 frases desde `e.parts`. | Ignora `partner`, `future` y `risk2`; no distingue por qué un descarte es mejor que otro (`risk` iguala todos si la mesa es parecida); dice `"cuentan para el cartón"` incluso con ≥30 puntos y `"limpia (+2)"` incluso en 38 puntos; no explica el umbral ganador (`WIN`). |
| **5. Mostrar qué podría suceder después de jugarla** | **Fragmentado y oculto** | [`reflect()`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L331-L390) con chips opcionales (`¿Qué dejo al rival?`, `¿Y a mi compañero?`, `¿Qué capturas conservo?`, `¿Hay riesgo de caída?`, `¿Me conviene guardarla?`). | Exige ya haber elegido carta *y* opción de captura, pulsar un chip manual cada turno (`ui.reflectTopic` se resetea en [`entrenador.js#L514-L517`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L514-L517)), no muestra vista previa visual de las cartas que quedan en mesa y [`threats()`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L228-L255) ignora rondas anunciadas. |
| **6. Explicar por qué otras alternativas son menos convenientes** | **Solo post-jugada y genérico** | [`evaluatePlay()`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L497-L543) y [`whyDiff()`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L477-L491) comparan hasta 2 alternativas después de confirmar. | En `hint()`, `entrenador.js#L344` **descarta `h.alternatives`** de `suggest()`. Después de jugar, `whyDiff()` sufre el **bug `"+60 punto(s) más"`** (`coach40.js#L479`) y produce frases robóticas sin explicar el concepto táctico (p. ej., *"dejaste escapar una caída"* o *"regalaste una escalera al rival"*). |
| **7. Enseñar reglas conforme aparecen situaciones reales** | **Muy limitado y repetitivo** | `LESSONS` ([`coach40.js#L451-L457`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L451-L457)) tiene 5 párrafos fijos (`igualdad`, `suma`, `escalera`, `bota`, `pareja`) mostrados en `nowLines()` (`entrenador.js#L370-L384`). | Faltan lecciones situacionales para **caída**, **limpia**, **caída+limpia (+2 total)**, **ronda**, **castigo (+10)**, **cartón**, **regla de 30**, **regla de 38**, **As = 1**, **figuras no suman**, **salto 7→J** y **perros**. Como no guarda qué conceptos ya vio el usuario, repite el mismo párrafo de `igualdad` o `bota` veinte veces en una partida. |
| **8. Explicar los errores después de cometerlos** | **Enfoque sano, ejecución incompleta** | [`evaluatePlay()`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L497-L543) clasifica en `buena` (`gap < 0.4`), `razonable` (`< 1.5`) o `mejorable` (`>= 1.5`) usando `viewBefore`. | Siempre compara contra `AI.evaluate(view, 'strong')`, penalizando al novato por sutilezas de conteo avanzado. Al botar, dice siempre `"conservaste tus capturas"` ([`coach40.js#L520`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L520)) aunque no existiera ninguna captura en mano. No permite corregir de inmediato ("Probar otra jugada") y en móvil queda oculto en el cajón. |

### 4.2. Código muerto o infrautilizado en `coach40.js`

Se comprobó mediante búsqueda en todo el repositorio que tres funciones públicas exportadas por [`coach40.js#L568-L575`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L568-L575) **nunca se llaman desde `entrenador.js`** (solo desde [`tests/`](file:///home/chae/Proyectos/entrenador-de-40/tests/)):
- `analyzeHand(view)` ([`coach40.js#L70-L89`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L70-L89))
- `analyzeSelection(view, uid, opts)` ([`coach40.js#L92-L139`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L92-L139))
- `review(entry)` ([`coach40.js#L187-L206`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L187-L206), sustituida por `evaluatePlay`)

### 4.3. Viabilidad y limitaciones técnicas para el nuevo coach

**¿Permite el sistema actual construir el coach deseado?**
**Sí, sin tocar el motor de reglas.** `Game40.buildView()` ya entrega toda la información pública legítima (`hand`, `legalUids`, `table`, `captured`, `scores`, `handCounts`, `plays`, `lastThrown`, `fallUid`, `castigoUid`, `forcedRank`, `rondas`), `Rules40.planPlay()` / `enumerateActions()` permiten simular cualquier alternativa sin mutar el estado, y `entry.viewBefore` conserva la fotografía exacta para evaluar decisiones retrospectivas sin trampa.

**Limitaciones reales que deben corregirse en `ai40.js` y `coach40.js`:**
1. **Colapso de victoria en puntaje (`WIN = 60`):** `AI.val()` ([`ai40.js#L84-L90`](file:///home/chae/Proyectos/entrenador-de-40/ai40.js#L84-L90)) sustituye los puntos reales por `60` cuando la jugada gana, contaminando `parts.immediate` en `whyDiff()` (`coach40.js#L479`). Se necesita separar `wins: boolean` y `rawPts: number` en `parts`.
2. **Pérdida de detalle al describir acciones:** `AI.describe()` ([`ai40.js#L143-L146`](file:///home/chae/Proyectos/entrenador-de-40/ai40.js#L143-L146)) no incluye `a.option.ranks` ni `a.ladderUids` en el texto legible ni expone una estructura semántica para que la UI resalte las cartas implicadas.
3. **Ausencia de parámetro de perfil y memoria pedagógica:** Ni `Coach40` ni `entrenador.js` reciben el perfil del jugador (`principiante / intermedio / avanzado`) ni llevan un registro de hitos explicados (`seenConcepts`).
4. **Criterio único basado en heurística numérica:** Los umbrales `0.4` y `1.5` en [`evaluatePlay`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L508) son opacos y mezclan heurísticas posicionales con errores tácticos graves (p. ej., regalar un castigo o dejar pasar una caída).
5. **Omisión de reglas de 30, 38 y rondas en el coach:** `reasonsOf`, `whyDiff` y `threats` no reflejan consistentemente si el cartón sigue activo (`< 30`), si solo gana caída (`>= 38`) o si un rival tiene ronda activa (`view.rondas`).
6. **Transición inmediata de fin de mano:** [`endHand()`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L227) inicia la mano siguiente automáticamente, impidiendo que el coach cierre pedagógicamente la mano mostrando cómo se contó el cartón.

---

## 5. Auditoría de las reglas de 40

Esta auditoría documenta estrictamente lo implementado en el código fuente, separando reglas verificadas, supuestos/textos pendientes y aspectos no verificables.

### 5.1. Dónde están implementadas las reglas

| Módulo | Responsabilidad exacta | Verificación en pruebas |
|---|---|---|
| [`rules40.js`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js) | Reglas **puras** y deterministas (sin estado ni DOM): baraja, PRNG `mulberry32`, capturas (`igualdad`, `suma`, `escalera`), puntos por jugada, ronda, cartón, regla de 38 y victoria. | [`tests/rules.test.js`](file:///home/chae/Proyectos/entrenador-de-40/tests/rules.test.js) (25 pruebas) |
| [`game40.js`](file:///home/chae/Proyectos/entrenador-de-40/game40.js) | Orquestación de partida: modalidades, asientos, orden de turnos, repartos, rotación de repartidor, ventana de caída/castigo, obligación de ronda, cartón al fin de mano, `undo`, `buildView`. | [`tests/game.test.js`](file:///home/chae/Proyectos/entrenador-de-40/tests/game.test.js) (47 pruebas) |
| [`perros40.js`](file:///home/chae/Proyectos/entrenador-de-40/perros40.js) | Representación del marcador físico con 14 "perros" (`2` puntos visibles, `10` volteados). | [`tests/rules.test.js#L197-L224`](file:///home/chae/Proyectos/entrenador-de-40/tests/rules.test.js#L197-L224) |
| [`prob40.js`](file:///home/chae/Proyectos/entrenador-de-40/prob40.js) | Orden de valores (`CARD_RANKS`) y cálculo combinatorio/hipergeométrico. | [`tests/compat.test.js#L74-L86`](file:///home/chae/Proyectos/entrenador-de-40/tests/compat.test.js#L74-L86) |
| [`entrenador.js`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js) | **Cero reglas propias**: validado por test estático [`tests/compat.test.js#L190-L194`](file:///home/chae/Proyectos/entrenador-de-40/tests/compat.test.js#L190-L194). | [`tests/compat.test.js`](file:///home/chae/Proyectos/entrenador-de-40/tests/compat.test.js) |

### 5.2. Reglas efectivamente implementadas y verificadas

#### A. Baraja, valores y modalidades
- **40 cartas:** 4 copias de cada uno de los 10 valores `['A', '2', '3', '4', '5', '6', '7', 'J', 'Q', 'K']`, con `uid` único `<rank>-<1..4>` ([`rules40.js#L22, #L44-L50`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L22)).
- **Valores numéricos vs figuras:** `A` vale `1`; `2..7` valen `2..7`; `J, Q, K` son figuras (`isFace`) y no tienen valor numérico en sumas ([`rules40.js#L26, #L35-L36`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L26)).
- **Palos:** La interfaz asigna palos visuales (`oros, copas, espadas, bastos`, [`entrenador.js#L15`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js#L15)) únicamente estéticos; las reglas no distinguen palos.
- **Modalidades:** Únicamente **`1v1`** (equipos A y B, 2 jugadores: `yo`, `rival`) y **`2v2`** (4 jugadores sentados en cruz, compañeros frente a frente: `yo` + `compa` vs `rival1` + `rival2`). El compañero puede ser IA o humano en el mismo dispositivo (`partner: 'human'`). El antiguo modo `YO vs 3 PC` fue eliminado ([`game40.js#L45-L60`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L45-L60), [`tests/game.test.js#L58-L62`](file:///home/chae/Proyectos/entrenador-de-40/tests/game.test.js#L58-L62)).

#### B. Reglas de reparto, rondas de reparto y turnos
- **Reparto:** `HAND_SIZE = 5` cartas por jugador en cada reparto ([`game40.js#L34, #L157-L175`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L34)).
  - En `1v1`: `4` repartos por mano (`4 × 2 × 5 = 40` cartas).
  - En `2v2`: `2` repartos por mano (`2 × 4 × 5 = 40` cartas).
- **Orden y rotación:** Empieza el jugador situado a la derecha del repartidor `(dealer + 1) % n` y los turnos avanzan hacia la derecha (`bottom → right → top → left`, [`game40.js#L41-L43, #L169, #L440`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L41-L43)). En cada nueva mano el repartidor rota un puesto a la derecha (`(S.dealer + 1) % n`, [`game40.js#L197`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L197)).
- **Transición entre repartos:** Cuando todos se quedan sin cartas y aún quedan repartos en la mano (`S.deal < S.dealsPerHand`), se reparten 5 nuevas cartas del mazo restante; las cartas en mesa permanecen sobre el tapete, pero `S.lastThrown = null` y `S.castigoWatch = null` impiden hacer caída o castigo sobre cartas sobrantes del reparto anterior ([`game40.js#L170-L171, #L436-L438`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L170-L171)).
- **Transición entre manos:** Al agotarse el último reparto de la mano, se ejecuta [`endHand()`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L205-L228) y, si nadie ganó, [`startHand()`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L177-L203) recoge las cartas sobrantes de la mesa (no suman a ningún equipo) y baraja de nuevo las 40 cartas.

#### C. Mecánica de cartas y capturas
- **Captura nunca obligatoria:** Incluso teniendo igualdad o suma disponible, jugar la carta a la mesa (`captureId: null`, tipo `'bota'`) siempre es legal ([`rules40.js#L161-L168, #L212`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L161-L168)).
- **Igualdad:** Recoge **una sola** carta de la mesa con el mismo `rank` ([`rules40.js#L89-L99`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L89-L99)). Si hay dos iguales en mesa, solo se muestran como dos opciones distintas cuando una de ellas es `fallUid` (porque elegirla da caída/castigo y la otra no); en otro caso, solo se ofrece una.
- **Suma:** Recoge **exactamente dos** cartas numéricas de la mesa (`isNumeric`) cuya suma iguale el valor de la carta jugada (`VALUE[a] + VALUE[b] === VALUE[card]`). Ni la carta jugada ni las capturadas pueden ser `J/Q/K`, y están prohibidas sumas de 3 o más cartas. Pares equivalentes en valores se deduplican ([`rules40.js#L100-L118`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L100-L118)).
- **Elección única:** Si existen simultáneamente opciones de igualdad y de suma (o varias sumas distintas), el jugador escoge una sola opción.
- **Escalera (opcional):** Tras cualquier captura válida (tanto por igualdad como por suma), se pueden recoger cartas de mesa con valores consecutivos estrictamente superiores a la carta jugada según el orden `A → 2 → 3 → 4 → 5 → 6 → 7 → J → Q → K` (con salto `7 → J` y sin retorno de `K` a `A`). Solo se toma una copia por valor, sin importar su posición física en la mesa, y la secuencia se corta en cuanto falte un valor ([`rules40.js#L128-L141`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L128-L141)). El jugador puede detenerse en `0..lad.length` pasos ([`rules40.js#L174-L178`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L174-L178)).

#### D. Caídas, limpias, rondas y castigo
- **Caída (`+2`):** Ocurre **exclusivamente** cuando se captura por **igualdad** la carta exacta (`lastThrown.uid`) recién botada por un jugador del equipo rival en la jugada inmediatamente anterior ([`game40.js#L231-L238`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L231-L238), [`rules40.js#L181`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L181)). No hay caída por suma, por capturar la carta recién botada dentro de una escalera, por igualdad con una carta vieja, sobre carta botada por el compañero ni entre repartos.
- **Limpia (`+2`):** Ocurre cuando tras capturar (y aplicar la escalera elegida por el jugador) quedan `0` cartas en la mesa (`after.length === 0`, [`rules40.js#L185`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L185)). Botar sobre mesa vacía no es limpia (`pts: 0`).
- **Caída + Limpia simultáneas:** Se aplica la **variante B** documentada en código: suman **`+2` en total**, nunca `+4` ([`rules40.js#L143-L149`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L143-L149), [`tests/game.test.js#L335-L340`](file:///home/chae/Proyectos/entrenador-de-40/tests/game.test.js#L335-L340)).
- **Ronda ("dos por guapo") y Castigo (`+10`):**
  - Se revisan todos los jugadores tras cada reparto en [`announceRondas()`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L132-L155).
  - **4 iguales:** Victoria automática instantánea (`reason: 'ronda4'`), sin alterar el marcador numérico ([`rules40.js#L264`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L264)).
  - **3 iguales:** Anuncio de ronda: `+2` puntos para su equipo (respetando la regla de 38) y se registra `forcedRank[pid] = rank`. En su primer turno del reparto, el jugador solo puede jugar una carta de ese valor (`legalUids`, [`game40.js#L240-L244`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L240-L244)). Si opta por **botarla**, se activa `castigoWatch` sobre ese `uid` para el turno inmediato siguiente; si el rival siguiente captura exactamente esa carta por igualdad, cobra **Castigo: `+10` puntos en total** (no suma caída ni limpia adicional, [`rules40.js#L145, #L184`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L145)). Si no la captura en esa ventana inmediata, el castigo expira.

#### E. Puntaje, Cartón, Perros y Victoria
- **Cartón de fin de mano:** Al concluir los repartos de la mano, se cuentan las cartas capturadas por cada equipo (`A` y `B`). Solo aplica a equipos con puntaje previo `< 30` (`CARTON_CUTOFF`, [`rules40.js#L30, #L253`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L30)).
  - Fórmula [`cartonPoints(cards)`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L245-L250): `< 20 → 0`; `≥ 20 → 6 + (n - 20)` redondeado al par superior si es impar (`20→6, 21–22→8, 23–24→10, 25–26→12, 27–28→14, 29→16`).
  - No se recorta en 30 (`26 + 8 = 34`) ni en 40 (`32 + 10 = 42`), y alcanzar `≥ 40` por cartón desde `< 30` otorga la victoria (`28 + 12 = 40`, [`tests/game.test.js#L392-L398`](file:///home/chae/Proyectos/entrenador-de-40/tests/game.test.js#L392-L398)).
- **Regla de 38 (`GUARD_38 = 38`):** Con 38 o más puntos, únicamente eventos `UNGUARDED` (`caida` y `castigo`, además de `ronda4`) puntúan o ganan; `limpia`, `ronda` ordinaria y `carton` quedan marcados como `ignored: true` y mantienen el puntaje en 38 ([`rules40.js#L31-L33, #L263-L271`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js#L31-L33)).
- **Perros del marcador:** Inventario de 14 cartas auxiliares (`8, 9, 10 × 4` y `2` jokers). Cada perro visible vale `2` puntos y al llegar a `10` se voltea uno (`10` puntos) devolviendo los visibles anteriores. Por encima de 40 muestra 4 volteados y el exceso numérico ([`perros40.js#L20-L43`](file:///home/chae/Proyectos/entrenador-de-40/perros40.js#L20-L43)).

#### F. Comportamiento de la Inteligencia Artificial (`ai40.js`)
- **Aislamiento verificado:** Solo recibe `view = game.buildView(pid)`; nunca accede al mazo ni a manos ajenas (verificado con pruebas de intercambio de cartas ocultas en [`tests/ai.test.js#L38-L87`](file:///home/chae/Proyectos/entrenador-de-40/tests/ai.test.js#L38-L87)).
- **Niveles implementados:**
  - `basic` ([`ai40.js#L158-L164`](file:///home/chae/Proyectos/entrenador-de-40/ai40.js#L158-L164)): prioriza capturas con `ladder === 0` (cuantas más cartas mejor); penaliza expresamente tomar escalera (`s = -1000` si `ladder > 0`); si no captura, bota la primera carta legal.
  - `medium` ([`ai40.js#L35, #L166-L203`](file:///home/chae/Proyectos/entrenador-de-40/ai40.js#L35)): solo recuerda mano + mesa (`full: false`), no usa rondas anunciadas (`ronda: false`), valora capturas por peso `0.35` (< 30 pts) o `0.08` (≥ 30 pts) y resta el valor esperado de captura del siguiente rival (`expectedBest` con probabilidad hipergeométrica bajo `E[max]` independiente).
  - `strong` ([`ai40.js#L36, #L166-L203`](file:///home/chae/Proyectos/entrenador-de-40/ai40.js#L36)): memoria completa de cartas capturadas (`full: true`), tiene en cuenta rondas anunciadas (`ronda: true`, asigna probabilidad `1` al dueño de la ronda y descuenta cartas fijas de las manos/pozo), evalúa también riesgo del 2.º rival en 2v2 (`0.35`), oportunidad del compañero (`0.2`), mejor jugada futura en mano (`0.15`), `cardW = 0.5` y victoria `WIN = 60` respetando `30/38/40`.
- **Resultados empíricos medidos** (`node tests/simulate.js 30`, 300 partidas completas):
  - `1v1`: `strong` vence `93.3 %` (28-2) a `basic` y `70.0 %` (21-9) a `medium`; `medium` vence `86.7 %` (26-4) a `basic`.
  - `2v2`: `strong` vence `86.7 %` (26-4) a `basic` y `56.7 %` (17-13) a `medium`; `medium` vence `90.0 %` (27-3) a `basic`.
  - `0` anomalías de integridad ni bloqueos en 300 partidas.

### 5.3. Reglas pendientes, supuestos documentados e inconsistencias internas

1. **Los 8 supuestos explícitos de [`README.md#L67-L79`](file:///home/chae/Proyectos/entrenador-de-40/README.md#L67-L79):** En el 40 ecuatoriano existen variantes locales por región o mesa familiar. El repositorio fija y documenta explícitamente 8 supuestos (entre ellos: en 38 no se suma limpia/ronda/cartón; ronda ordinaria suma de 30 a 36; ronda obligatoria permite botar aunque haya captura; ventana de castigo de 1 turno; castigo+limpia = 10 total; cartón puede ganar en 40 desde < 30; capturas vistas cuentan como memoria legítima; dos cartas iguales en mesa solo se separan si una es caída).
2. **Inconsistencia menor texto vs regla en ronda obligatoria:** Los mensajes de [`game40.js#L152`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L152) (`"Deberá botar un X en su primer turno"`), [`game40.js#L348`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L348) y [`coach40.js#L104`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js#L104) hablan de **"botar"** la carta de ronda, pero `legalUids()` ([`game40.js#L240-L244`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L240-L244)) y `play()` (`L347`) solo exigen `c.rank === forced`, permitiendo tanto botarla como **capturar** con ella en mesa ([`tests/game.test.js#L237-L244`](file:///home/chae/Proyectos/entrenador-de-40/tests/game.test.js#L237-L244)). Conviene unificar el texto a *"jugar (botar o capturar con)"*.
3. **Empate teórico de dos rondas de 4 en un mismo reparto:** En `announceRondas()` ([`game40.js#L140-L146`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L140-L146)), si dos jugadores recibieran 4 cartas iguales simultáneamente en el mismo reparto (posible en 1v1 o 2v2, aunque muy improbable), gana el primero según orden de mano a partir de `(dealer + 1) % n`. Es una regla implementada válida, pero no documentada al usuario.
4. **Legado pendiente en la calculadora externa:** [`sim40-core.js#L143-L151`](file:///home/chae/Proyectos/entrenador-de-40/sim40-core.js#L143-L151) conserva `autoDetectPhase()` desactivada y [`contador_y_calculadora_de_probabilidades_40_ecuatoriano.html#L148-L275`](file:///home/chae/Proyectos/entrenador-de-40/contador_y_calculadora_de_probabilidades_40_ecuatoriano.html#L148-L275) conserva textos de `"regla pendiente de validación"` para el fin de reparto, orden `A..K` y escalera que ya quedaron resueltos en `rules40.js` / `game40.js`. Además, la calculadora sigue exponiendo solo botones de `"1ra Mano"` y `"2da Mano"`, sin contemplar los 4 repartos de `1 vs 1`.
5. **Variantes no implementadas (fuera de alcance, no bugs):** No están implementadas reglas alternativas como `caída + limpia = +4`, sumas de 3 cartas, adjudicación de sobrantes de mesa al último que capturó, zapatero/cuartos adicionales ni "dos por guapo" distinto de +2. El usuario pidió no cambiar reglas del juego; deben preservarse intactas.

### 5.4. Comportamientos que no se pudieron verificar

- **Representación visual en navegador:** No se verificaron en navegador real las transiciones de `Perros40.diff` (`flip-in`, `pop-in`), el solapamiento de tarjetas en pantallas móviles de distintos tamaños ni la legibilidad de fuentes/contraste en vivo.
- **Consenso regional de usuarios objetivo:** No es posible verificar desde el código si los principiantes del proyecto esperan exactamente la variante B (`caída + limpia = +2`) o si provienen de regiones con ligeras variantes, por lo que será clave explicitar las reglas del entrenador dentro del propio tutorial inicial.

---

## 6. Diagnóstico técnico y arquitectónico

### 6.1. Framework, stack y estructura del proyecto

- **Stack:** JavaScript clásico (ES5/ES6 mixto en UMD/IIFE compatible simultáneamente con `<script>` global por `file://` y `module.exports` en Node.js), HTML5 y CSS3 nativo en el entrenador. **Cero dependencias npm** (`"private": true`, [`package.json`](file:///home/chae/Proyectos/entrenador-de-40/package.json)).
- **Excepción:** La página secundaria [`contador_y_calculadora_de_probabilidades_40_ecuatoriano.html`](file:///home/chae/Proyectos/entrenador-de-40/contador_y_calculadora_de_probabilidades_40_ecuatoriano.html) carga Tailwind CSS (`cdn.tailwindcss.com`) y Google Fonts (`Inter`) por CDN, por lo que requiere conexión a internet para su estilo.

| Archivo | Líneas | Rol arquitectónico | Dependencias internas |
|---|---:|---|---|
| [`prob40.js`](file:///home/chae/Proyectos/entrenador-de-40/prob40.js) | 90 | Constantes de valores + nemotecnia + hipergeométrica | Ninguna |
| [`rules40.js`](file:///home/chae/Proyectos/entrenador-de-40/rules40.js) | 281 | Motor puro de reglas del 40 | Ninguna |
| [`perros40.js`](file:///home/chae/Proyectos/entrenador-de-40/perros40.js) | 65 | Modelo visual del marcador de perros | Ninguna |
| [`game40.js`](file:///home/chae/Proyectos/entrenador-de-40/game40.js) | 627 | Estado de partida, undo, timeline, `buildView`, `setup` | `Rules40`, `Prob40`, `AI40` (lazy) |
| [`ai40.js`](file:///home/chae/Proyectos/entrenador-de-40/ai40.js) | 218 | IA `basic`, `medium`, `strong` sobre vistas | `Rules40`, `Prob40` |
| [`coach40.js`](file:///home/chae/Proyectos/entrenador-de-40/coach40.js) | 576 | Memoria, amenazas, reflexión, pistas, lecciones y evaluación | `Rules40`, `AI40`, `Prob40` |
| [`flow40.js`](file:///home/chae/Proyectos/entrenador-de-40/flow40.js) | 222 | Máquina de turno humano y ritmo de IA con reloj inyectable | Recibe instancia `game` |
| [`entrenador.js`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.js) | 697 | Controlador UI del entrenador y renderizado DOM completo | `Rules40`, `Game40`, `Coach40`, `Perros40`, `Flow40` |
| [`entrenador_40_ecuatoriano.html`](file:///home/chae/Proyectos/entrenador-de-40/entrenador_40_ecuatoriano.html) | 189 | Esqueleto DOM del entrenador | Carga los 8 scripts en orden exacto |
| [`entrenador.css`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css) | 412 | Estilos y responsive del entrenador | — |
| [`sim40-core.js`](file:///home/chae/Proyectos/entrenador-de-40/sim40-core.js) | 829 | UI de la calculadora + adaptador legado `Sim40` | Globales `Prob40`, `Game40`, `Rules40`, `AI40` |
| [`contador_y_calculadora_de_probabilidades_40_ecuatoriano.html`](file:///home/chae/Proyectos/entrenador-de-40/contador_y_calculadora_de_probabilidades_40_ecuatoriano.html) | 342 | Página de calculadora + mini-simulador legado | Tailwind CDN + 5 scripts |
| [`tests/*`](file:///home/chae/Proyectos/entrenador-de-40/tests/run.js) | 1.677 | Arnés sin dependencias, 5 suites (`111` tests) y simulador | Node.js puro |

### 6.2. Arquitectura del juego, estado, turnos, memoria y UI

1. **Flujo de datos en el entrenador:**
   - `entrenador.js` captura eventos de usuario (selección de carta, elección de captura, paso de escalera, confirmar, avanzar, deshacer) y los reenvía únicamente a `flow` (`Flow40`).
   - `Flow40` gestiona un **borrador no mutante** `draft = { uid, captureId, ladder }` (`select → choose → setLadder`), expone `preview()` delegando a `game.preview()`, y solo altera `Game40` dentro de `confirm()` (`game.play(...)`).
   - Tras cualquier cambio en `Flow40` (`draft`, `move`, `undo`, `reveal`, `speed`, `new`), dispara `onChange` → `render()`, que **reconstruye todo el DOM** (`scoreA`, `scoreB`, `seat*`, `tableCards`, `handCards`, `actionPanel`, `coachNow`, `coachFeedback`, `memoryGrid`, `logList`) mediante `innerHTML`.
2. **Estado y `undo()`:** Todo el estado `S` de [`game40.js`](file:///home/chae/Proyectos/entrenador-de-40/game40.js) es serializable a JSON. `pushUndo()` guarda hasta `300` instantáneas antes de cada jugada (excluyendo `log`, `timeline` y `handResults` de la serialización repetida y recortándolos por longitud). `game.undo()` rebobina automáticamente todas las jugadas de IA intermedias hasta devolver el turno al inicio del último turno humano (`actorHuman === true`, [`game40.js#L271-L279`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L271-L279)).
3. **Sistema de memoria y probabilidades:**
   - `Prob40.calcAtLeastOneProb(unseenPool, remainingCopies, handSize)` usa combinatoria exacta $1 - \binom{N-K}{n}/\binom{N}{n}$ (verificada frente a `BigInt` en [`tests/compat.test.js#L49-L86`](file:///home/chae/Proyectos/entrenador-de-40/tests/compat.test.js#L49-L86)).
   - `AI.knowledge(view, full)` cuenta cartas en mano, en mesa y (si `full`) en `captured` (todo lo ya jugado públicamente).
   - `Coach40.memory(view)` reutiliza la misma información pública para construir la tabla de 10 valores × 4 copias (`inHand`, `onTable`, `captured`, `unseen`).
4. **Deuda técnica local en `entrenador.js` y `entrenador.css`:**
   - **Re-render destructivo total:** Volver a escribir `innerHTML` en cada clic dentro de `#actionPanel` o `#handCards` destruye el foco del teclado, reinicia scroll interno si no se preserva y acopla vista + estado efímero de UI (`ui.*`).
   - **Estilos muertos y sobrescritos en `entrenador.css`:** Existen clases de una v1 ya eliminada del HTML (`.explain` [`L168-L171`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L168), `.opt` [`L183-L187`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L183), `.summary-grid` / `.summary-cell` [`L236-L238`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L236)) junto con una segunda sección `"v2"` al final del archivo ([`L293-L412`](file:///home/chae/Proyectos/entrenador-de-40/entrenador.css#L293)) que sobrescribe reglas declaradas más arriba (`.team-score`, `.dog`, `.board`, `.banner`, `.coach`).

### 6.3. Cobertura actual de pruebas y brechas detectadas

Ejecución verificada con `node tests/run.js`: **`111` pasaron, `0` fallaron**.

| Archivo de test | Pruebas | Qué protege con fuerza | Brechas relevantes |
|---|---:|---|---|
| [`rules.test.js`](file:///home/chae/Proyectos/entrenador-de-40/tests/rules.test.js) | 25 | Baraja, valores, igualdad, sumas, escaleras, cartón, regla 38, castigo, ronda, perros | Cobertura excelente. |
| [`game.test.js`](file:///home/chae/Proyectos/entrenador-de-40/tests/game.test.js) | 47 | Modalidades, rotación de repartos/manos, rondas, castigo, caída, limpia, cartón, regla 38, undo | No prueba fin de mano con pausa previa (hoy es inmediato). |
| [`ai.test.js`](file:///home/chae/Proyectos/entrenador-de-40/tests/ai.test.js) | 14 | Cero fugas de mano ajena, determinismo, jerarquía de fuerza IA, smoke de `Coach` | No prueba `Coach` con puntaje `>= 30` ni `>= 38` ni en alternativas ganadoras. |
| [`experience.test.js`](file:///home/chae/Proyectos/entrenador-de-40/tests/experience.test.js) | 17 | Garantías de `Flow40` (sin timers en turno humano), `handoff`, privacidad del coach, regex sobre `entrenador.js`/`html` | **No ejecuta `entrenador.js` en DOM simulado**; solo revisa textos con regex. |
| [`compat.test.js`](file:///home/chae/Proyectos/entrenador-de-40/tests/compat.test.js) | 8 | Carga real en `vm` de la calculadora + `Sim40`; chequeo estático de IDs y scripts del entrenador | Verifica existencia de IDs, pero no interacción real ni rendering de `entrenador.js`. |
| [`simulate.js`](file:///home/chae/Proyectos/entrenador-de-40/tests/simulate.js) | Script | Partidas completas IA vs IA validando invariantes en cada jugada | Cubierto en `ai.test.js` y CLI. |

### 6.4. Desacoplamiento vs dependencias protegidas

| Categoría | Módulos / Interfaces | Grado de acoplamiento y cuidado requerido |
|---|---|---|
| **Núcleo desacoplado (no tocar en rediseño UX)** | `prob40.js`, `rules40.js`, `perros40.js`, `game40.js`, `ai40.js`, `flow40.js` | **Totalmente desacoplados del DOM.** Pueden extenderse con metadatos (p. ej., resumen de `endHand` o detalle en `AI.evaluate`), sin alterar reglas ni firmas existentes. |
| **Capa pedagógica semi-desacoplada** | `coach40.js` | Sin DOM; solo depende de `Rules40`, `AI40`, `Prob40` y de la estructura `view`. **Proteger:** `tests/experience.test.js#L271-L383` exige que funciones como `hint(v, 1)`, `analyzeSelection(v, uid)` y `describeOptions(v, uid)` sigan cumpliendo sus contratos actuales. |
| **Capa altamente acoplada a IDs/regex de tests** | `entrenador.js`, `entrenador_40_ecuatoriano.html` | **Cuidado crítico:** [`compat.test.js#L174-L188`](file:///home/chae/Proyectos/entrenador-de-40/tests/compat.test.js#L174-L188) comprueba un listado exacto de `$(...)` y el orden exacto de `<script>`. [`experience.test.js#L425-L435`](file:///home/chae/Proyectos/entrenador-de-40/tests/experience.test.js#L425-L435) exige ausencia de `game.play`/`setTimeout` arbitrario y presencia literal de `'Aprender'`, `'Practicar'`, `'Partida real'`, `'Avanzar'`. |
| **Superficie de compatibilidad externa** | `sim40-core.js`, `contador_y_calculadora...html` | [`compat.test.js#L58-L160`](file:///home/chae/Proyectos/entrenador-de-40/tests/compat.test.js#L58-L160) prueba todas las globales de la calculadora y `Sim40`. No romper `prob40.js` ni las firmas de `Game40`. |

---

## 7. Propuesta de nueva experiencia

### 7.1. Principios de diseño

1. **Mesa y mano juntas:** Ninguna barra administrativa debe cortar el vínculo visual entre tus cartas y el tapete.
2. **Progresión por capas (*Progressive Disclosure*):** Mostrar primero qué carta jugar y qué pasa al jugarla; mostrar después por qué, las amenazas y la memoria cuando el perfil o la situación lo ameriten.
3. **Un solo lugar para decidir:** El usuario no debe buscar entre panel izquierdo, pie y columna derecha para entender una jugada. La explicación del turno debe vivir pegada a la acción que el usuario está evaluando.
4. **Control humano cómodo:** Seguir respetando al 100 % que la persona decide sin reloj, pero evitar la fatiga de pulsar `Avanzar` 3 veces seguidas por turno de IA cuando no está aprendiendo paso a paso.

### 7.2. Rediseño de la pantalla de juego

#### Jerarquía propuesta en 3 zonas claras

```text
+----------------------------------------------------------------------------------+
| TOPBAR: [Logo/Título]   Perfil: [Principiante | Intermedio | Avanzado]  [Tutorial] [Reglas] |
+----------------------------------------------------------------------------------+
| MARCADOR COMPACTO:                                                               |
|  Tú: 14 / 40  [====|----|--]   | Mano 2 · Reparto 1/2 |   Rival: 10 / 40        |
|  Cartón mano: 11/20 cartas     | Reparte: RIVAL 1     |   [Ver perros / Detalle] |
+---------------------------------------------+------------------------------------+
| MESA + ACCIÓN (Zona principal)              | PANEL LATERAL (según perfil)       |
|                                             |                                    |
|           [Asiento Rival / Compa]           |  [Resumen del Coach / Qué pasa]    |
|  +---------------------------------------+  |   - ¿Qué puedo jugar?              |
|  | Tapete: Cartas en mesa                |  |   - Riesgo / Oportunidad           |
|  | (Resaltado en vivo: qué capturas,     |  |                                    |
|  |  badge claro "CAÍDA +2" en carta      |  |  [Resultado de tu última jugada]   |
|  |  recién botada)                       |  |   (Visible siempre en móvil y PC)  |
|  +---------------------------------------+  |                                    |
|                                             |  [Pestañas colapsables por perfil] |
|  [TU MANO: 5 cartas grandes y legibles]     |   - Principiante: oculto/opcional  |
|   (Etiquetas claras: "As=1", "Captura")     |   - Intermedio: Memoria simple     |
|                                             |   - Avanzado: Memoria + Prob + Log |
|  +---------------------------------------+  |                                    |
|  | ZONA DE DECISIÓN Y COACH INLINE       |  +------------------------------------+
|  | 1. Opciones de la carta elegida       |
|  | 2. Escalera visual interactiva        |
|  | 3. Coach inline: Qué logras / Riesgo  |
|  | 4. [Deshacer] [Pista] [Confirmar]     |
|  +---------------------------------------+
+---------------------------------------------+
```

#### Cambios concretos de pantalla

1. **Unión física de Mesa + Mano + Acción:** Mover el control de ritmo/avance de la IA fuera del espacio entre el tapete y la mano: integrarlo como un botón contextual elegante en el borde superior del tapete o dentro de la misma zona de acción cuando no es turno humano (p. ej., *"Juega RIVAL 1 → [Siguiente turno] / [Reproducir mano automática]"*). En `Principiante`, mostrar **un botón claro en el área de acción** cuando el turno arranque con la IA para eliminar el punto muerto inicial.
2. **Marcador comprensible de un vistazo:**
   - Mostrar claramente `Tú: 14 / 40` y `Rival: 10 / 40` con una barra limpia donde `30` (Fin de cartón) y `38` (Solo caída gana) tengan tooltips táctiles/expandibles al tocar o pasar el ratón.
   - Incorporar una **barra o contador de Cartón de la mano actual por equipo** (`Cartas capturadas: 11 / 20 para +6 pts`) visible únicamente mientras el equipo tenga `< 30` puntos. Esto hace tangible la regla más opaca para el novato.
   - Mostrar los **perros** con etiqueta clara (`Marcador tradicional: 1 perro visible = 2 pts, volteado = 10 pts`) en formato compacto o colapsable en Principiante para que no se confundan con cartas del mazo.
3. **Previsualización visual bidireccional:**
   - Al seleccionar una carta de tu mano, resaltar suavemente en el tapete todas las cartas con las que interactúa.
   - Al pasar o seleccionar una posibilidad (`Igualdad`, `Suma 3 + 4`, `No capturar`), marcar en verde las cartas que te llevas, atenuar o proyectar cómo queda la mesa resultante y mostrar un botón secuencial claro para la escalera (`[Seguir a 5] → [Seguir a 6]`) en lugar de botones sueltos aislados.
4. **Feedback post-jugada ineludible en móvil:** En pantallas `<= 1050px`, la evaluación breve de la última jugada (y los avisos de caída/limpia/ronda) no debe quedar enterrada en un drawer cerrado a 46 px; debe mostrarse en una **tarjeta contextual visible encima o dentro del dock de acción** antes del siguiente turno, dejando en el drawer inferior únicamente las herramientas secundarias (Memoria completa e Historial).
5. **Pausa de Fin de Mano (`endHandSummary`):** Al concluir una mano, mostrar una tarjeta de resumen clara antes de repartir visualmente la siguiente:
   - Cartas capturadas por cada equipo (`Tú: 22 · Rival: 15 · Sobraron en mesa: 3`).
   - Puntos de cartón obtenidos y motivo (o aviso explícito si se omitió por tener `≥ 30` o `38`).
   - Botón `Repartir siguiente mano` para que el usuario asimile cómo cerró el marcador.
6. **Cambio de perfil y ajustes en caliente:** Permitir cambiar entre `Principiante / Intermedio / Avanzado` y el ritmo de la IA **sin reiniciar la partida en curso**; reservar el reinicio únicamente para cambio de modalidad (`1v1` vs `2v2`) o botón `Nueva partida`.

### 7.3. Coach inteligente centrado en las 5 preguntas clave

Sustituir las 5 cajas pasivas actuales por un **diálogo estructurado alrededor de las 5 preguntas reales de cada turno**, generado en `coach40.js` y adaptado al perfil del jugador:

| Pregunta del jugador | Cuándo aparece | Qué responde el Coach |
|---|---|---|
| **1. ¿Qué puedo jugar?** | Al abrir tu turno (antes de elegir carta) | Resumen humano de tu mano en 2–3 líneas: cuántas cartas pueden capturar hoy, si alguna logra **Caída (+2)**, **Limpia (+2)** o **Castigo (+10)**, o si tienes ronda obligatoria (`"Tienes 2 capturas disponibles: tu 7 suma 3+4 y tu 5 iguala al 5 recién botado (¡caída!)."`). |
| **2. ¿Qué me recomiendas?** | Bajo demanda (`Pista 1: Dónde mirar` → `Pista 2: Recomendación`) o visible en Principiante asistido | Nunca juega ni impone. En Nivel 1 orienta (*"Mira la carta recién botada en mesa: puedes cobrar caída"*). En Nivel 2 recomienda una jugada concreta y legible (**`"Juega el 7 capturando 3 + 4 (suma) y sigue la escalera hasta la J"`**), resaltando visualmente esa carta en mano y las afectadas en mesa. |
| **3. ¿Por qué?** | Junto a la recomendación y tras seleccionar una opción | Razones reales basadas en la partida actual y sin errores de reglas: p. ej. `"Cobras caída (+2), sumas 4 cartas para acercarte al cartón (llevas 16/20) y dejas mesa limpia para el rival"` (en 30+ omite mención al cartón; en 38 explica por qué solo la caída vale). |
| **4. ¿Qué puedo conseguir?** | En vivo al previsualizar cada posibilidad | Resultado exacto antes de confirmar: cartas capturadas, puntos ganados (`+2`, `+10`, o `0 puntos`), avance hacia las `20` cartas de cartón y estado exacto en que queda el tapete (`"Quedaría solo el K en mesa"`). |
| **5. ¿Qué riesgo tiene esta decisión?** *(y por qué otras alternativas son menos convenientes)* | Integrado junto a la vista previa y en revisión post-jugada | Traduce el riesgo del turno al lenguaje del perfil: en Principiante cualitativo (*"Si botas ese 4 y nadie lo ha visto aún, hay riesgo alto de que el rival te haga caída"*); en Intermedio/Avanzado con conteo y % hipergeométrico + comparación directa con la mejor alternativa (*"Capturar el 3+4 evitaba dejar el 7 expuesto y te acercaba al cartón"*). |

#### Enseñanza situacional de reglas (*just-in-time*) y corrección activa de errores

- **Micro-lecciones situacionales (una sola vez por concepto):** En lugar de repetir siempre las mismas 5 frases de `LESSONS`, el coach detecta eventos reales del turno (`primera igualdad`, `primera suma`, `salto 7 → J en escalera`, `primera caída disponible`, `oportunidad de limpia`, `caída + limpia juntas`, `primera ronda anunciada`, `ventana de castigo`, `primer cartón`, `llegar a 30`, `llegar a 38`, `primer As=1`) y despliega una **tarjeta breve "Regla nueva en esta jugada"** la primera vez que ocurre (con un botón `Entendido` para no repetirla en futuros turnos y un `Glosario` para reabrir cualquiera).
- **Revisión post-jugada constructiva:**
  - Mantiene el principio de evaluar contra `entry.viewBefore` (justicia frente al azar posterior).
  - Diagnostica la causa táctica real del error en lenguaje claro (*"Dejaste pasar una caída segura de +2"*, *"Botaste tu carta de ronda cuando había riesgo alto de castigo (+10)"*, *"En 38 hiciste una limpia que ya no suma; era mejor conservar tu carta"*).
  - Incorpora un botón directo **"Probar otra jugada"** conectado a `flow.undo()` cuando la jugada sea claramente mejorable, convirtiendo el error en práctica inmediata.

---

## 8. Propuesta de tutorial inicial interactivo

### Diseño pedagógico y técnico

- **Puerta de entrada (primera visita):** Modal o pantalla inicial limpia con 3 botones claros:
  1. **"Nunca he jugado 40 — Tutorial guiado (5 min)"**
  2. **"Ya conozco lo básico — Practicar"**
  3. **"Soy jugador habitual — Modo Avanzado"**
  (Siempre saltable y accesible luego desde el botón `Tutorial` en `.topbar`).
- **Construcción sin código paralelo ni duplicación de reglas:** Cada lección del tutorial es un escenario declarativo ejecutado sobre el motor real mediante [`Game40.setup(spec)`](file:///home/chae/Proyectos/entrenador-de-40/game40.js#L512-L566) + `Flow40` en un nuevo módulo ligero `tutorial40.js`. Así las animaciones, cartas y validaciones son exactamente las mismas de una partida real.

### Currículo progresivo en 7 mini-lecciones prácticas

| Lección | Qué enseña (sin abrumar) | Escenario concreto en `Game40.setup()` | Acción práctica guiada y logro |
|---|---|---|---|
| **1. Tu primera jugada y objetivo (40 pts)** | Objetivo: ganar al llegar a `40`. Cómo se selecciona una carta y se confirma. Los palos no importan. | Mesa vacía. Mano: `[5, K, Q]`. | Selecciona cualquier carta, observa que los botones confirman que "no se juega hasta confirmar", bótala a la mesa. |
| **2. Capturar: Igualdad y Suma (`As = 1`, figuras no suman)** | Capturar no es obligatorio. Igualdad (1 carta del mismo valor) vs Suma (exactamente 2 cartas numéricas; `As=1`; `J/Q/K` no suman). | Mesa: `[3, 4, J, Q]`. Mano: `[7, A, K]`. | Selecciona el `7`, explora por qué `3+4` funciona y por qué `J/Q` no suman ni capturan el `7`; captura `3+4`. Luego verifica que el `As` vale `1`. |
| **3. La Escalera (`7 → J → Q → K`)** | Tras capturar, puedes seguir recogiendo valores consecutivos superiores, saltando de `7` a `J`, y detenerte donde quieras. | Mesa: `[6, 7, J, Q]`. Mano: `[6, 2]`. | Captura el `6` y toca los escalones `7 → J → Q` viendo cómo la vista previa añade esas cartas; confirma para llevarte las 5 cartas. |
| **4. La Caída (`+2`)** | Qué significa `"recién botada"` por el rival y por qué igualarla al instante vale `+2` (mientras que capturar por suma o una carta vieja vale `0`). | Mesa: `[5, 5]` (una marcada como `lastThrown` del rival y otra vieja). Mano: `[5, K]`. | Nota que aparecen dos opciones de igualdad de `5`; elige la marcada como `CAÍDA +2` y mira cómo sube el marcador a `2`. |
| **5. La Limpia (`+2`) y Caída + Limpia (`+2` total)** | Dejar la mesa vacía tras capturar da `+2`. Si además fue caída sobre la única carta, el total sigue siendo `+2` (no `+4`). | Escenario A: Mesa `[3, 4]`, Mano `[7]`. Escenario B: Mesa `[5]` (`lastThrown`), Mano `[5]`. | Limpia la mesa sumando `3+4`, y luego comprueba en la jugada siguiente que caída + limpia da `+2` total en este reglamento. |
| **6. Cartón (`20+` cartas), Perros y Ronda/Castigo** | Al fin de la mano, quien tenga `20` o más cartas capturadas suma puntos de cartón. Ronda (`3` iguales = `+2` y carta obligada; cuidado con el castigo de `+10`). Qué representan los perros. | Escenario corto al final del último reparto (`captured: { yo: 19, rival: 5 }`, mesa `[3]`, mano `[3]`) + micro-escena de `forcedRank`. | Captura para pasar de 19 a 21 cartas y observa la pantalla de **Fin de Mano** sumando `+8` de cartón; identifica los perros de `2` y `10`. |
| **7. Umbral de 30, Regla de 38 y Victoria a 40** | Desde `30` ya no hay cartón. En `38`, una limpia no suma: **solo una caída** (o castigo / 4 iguales) te hace ganar en `40`. | Marcador `38 - 36`. Mesa: `[3, 4, 6]` (`6` como `lastThrown`). Mano: `[7, 6]`. | Prueba o previsualiza cómo la suma `3+4` limpiando mesa (si fuera posible) no ganaría en `38`, mientras que igualar el `6` (`CAÍDA +2`) te lleva a `40` y gana la partida. |

Al finalizar la Lección 7, un botón lleva directamente a **tu primera partida completa en perfil Principiante** (arrancando de preferencia con el turno humano activo para que el usuario empiece jugando).

---

## 9. Propuesta de adaptación por niveles (sin duplicar lógica ni componentes)

La adaptación entre **Principiante**, **Intermedio** y **Avanzado** se debe resolver mediante un **único objeto declarativo de perfil** (`PROFILES[profileId]`) que parametriza:
1. Qué bloques/columnas de los mismos componentes se renderizan o colapsan.
2. Qué plantilla de lenguaje usa `Coach40` (cualitativa vs cuantitativa).
3. Qué IA de referencia usa `evaluatePlay()` para juzgar al usuario (no es justo juzgar a un Principiante contra memoria perfecta de 40 cartas).

### Matriz comparativa de perfiles

| Dimensión | Principiante | Intermedio | Avanzado |
|---|---|---|---|
| **Foco en mesa** | Máximo: mesa, mano y acciones guiadas inline. Perros ocultos por defecto (toggle "ver perros"). | Equilibrado: mesa, mano, barra de cartón (`X/20`) y perros compactos. | Completo: todos los indicadores, ritmo rápido/normal configurable. |
| **Indicadores en cartas** | Etiquetas claras en lenguaje natural (`"Puede capturar"`, `"As=1"`, `"¡Caída +2!"`, `"Ronda obligatoria"`). | Etiquetas compactas (`✦`, badge `Caída +2`, marca de ronda). | Mínimos o limpios (sin ruido visual, salvo aviso de ronda legal). |
| **Coach antes de confirmar** | Preguntas 1–5 activas y legibles inline; micro-lecciones *just-in-time* la 1.ª vez que sale cada regla. | Pista progresiva bajo demanda (`Nivel 1` dirección, `Nivel 2` jugada + razones); chips de análisis disponibles. | Oculto por defecto durante la jugada; consultable en 1 clic si quiere auditar su cálculo. |
| **Memoria y probabilidades** | **Oculto por defecto** (evita saturación). Solo avisos cualitativos (*"ya salieron 3 sietes"*). | **Memoria visual simple**: qué valores se agotaron (`4/4`) y cuántas quedan de la carta que vas a botar. | **Panel completo**: matriz de 40 cartas, probabilidades hipergeométricas (`rival sig.` y `2.º rival`), inferencias y suposiciones explícitas. |
| **Criterio del Coach post-jugada** | Evalúa errores tácticos claros contra heurística nivel **`medium`** (no exige contar las 40 cartas). Ofrece `"Probar otra jugada"`. | Evalúa contra nivel **`strong`** con explicación táctica de alternativas y riesgo dejado en mesa. | Desglose analítico posjugada o resumen al final de la mano: comparativa por componentes (`puntos`, `cartón`, `riesgo`, `pareja`, `futuro`). |
| **IA rival sugerida** | `basic` (o `medium` opcional). | `medium` o `strong`. | `strong`. |
| **Mapeo con nomenclatura actual** | Evolución de `Aprender` (con tutorial disponible). | Evolución de `Practicar`. | Evolución de `Partida real` + herramientas analíticas de la calculadora integradas. |

---

## 10. Plan de implementación dividido en fases

Cada fase es desplegable de forma independiente, manteniendo el juego funcional y las `111+` pruebas pasando en todo momento.

| Fase | Objetivo principal | Archivos afectados | Entregables clave | Verificación mínima |
|---|---|---|---|---|
| **Fase 0: Corrección de bugs y red de pruebas UI** | Corregir bugs verificados en coach/UI y blindar `entrenador.js` con tests en `vm`. | `ai40.js`, `coach40.js`, `entrenador.js`, `tests/compat.test.js` (o nuevo `tests/ui.test.js`) | - Separar `rawPts` y `wins` en `AI.evaluate().parts` para corregir `"+60 punto(s) más"` en `whyDiff`.<br>- Corregir `reasonsOf` en `>=30` y `>=38`.<br>- Fix de `describeOptions` (`LIMPIA +2` con escalera), `threats()` (rondas), `ui.evalCache` en `undo()`, leyenda de Memoria, texto ronda `"jugar"`, y `cfg.skip` solo visual.<br>- Tests DOM en Node sobre `entrenador.js`. | `npm test` (`111` originales + nuevos tests de regresiones de `whyDiff`, `reasonsOf`, `undo`, `describeOptions` y `entrenador.js`). |
| **Fase 1: Evolución semántica del Coach** | Hacer que `coach40.js` responda a las 5 preguntas reales y enseñe reglas *just-in-time*. | `ai40.js`, `coach40.js` | - Enriquecer `AI.describe()` con detalle exacto de suma y escalera.<br>- Activar `analyzeHand` en formato narrativo (*"¿Qué puedo jugar?"*).<br>- Reescribir `whyDiff` / `evaluatePlay` parametrizados por perfil (`level: 'beginner'|'intermediate'|'advanced'`).<br>- Catálogo completo de micro-lecciones (12 conceptos) + seguimiento de conceptos vistos. | Tests unitarios para las 5 preguntas del coach, ausencia de fugas ocultas y calibración por perfil. |
| **Fase 2: Rediseño de pantalla de juego y Fin de Mano** | Simplificar el layout, unir mesa+mano+acción, arreglar móvil y pausar el fin de mano. | `entrenador_40_ecuatoriano.html`, `entrenador.css`, `entrenador.js`, `game40.js` (flag opcional o pausa UI) | - Eliminar `.flowbar` de entre tapete y mano; unificar control de turno.<br>- Coach inline en `#actionPanel` + visibilidad permanente del último feedback en móvil (`<= 1050px`).<br>- Contador de Cartón (`X/20`) y tarjeta de resumen de fin de mano.<br>- Botón `"Probar otra jugada"` (`undo`), limpieza de CSS muerto v1 y mejoras de accesibilidad (foco, `Escape`). | Tests DOM de flujo completo en `1v1`, `2v2`, `handoff`, móvil/escritorio y checklist de `tests/experience.test.js`. |
| **Fase 3: Sistema unificado de perfiles** | Adaptar la misma UI a Principiante, Intermedio y Avanzado en caliente. | `entrenador.js`, `entrenador_40_ecuatoriano.html`, `coach40.js` | - Configuración declarativa `PROFILES`.<br>- Cambio de perfil/ritmo en caliente sin reiniciar partida.<br>- Resumen pospartida ampliado para Avanzado y vista progresiva de Memoria/Probabilidades. | Pruebas de cambio de perfil en mitad de turno y validación de que el nivel Avanzado mantiene todas las métricas de `Prob40`. |
| **Fase 4: Tutorial interactivo de 7 módulos** | Permitir que alguien que nunca jugó aprenda en 5–7 min jugando situaciones reales. | `tutorial40.js` (nuevo), `entrenador.js`, `entrenador_40_ecuatoriano.html` | - Pantalla de bienvenida opcional (con `localStorage` defensivo/seguro en `file://`).<br>- 7 lecciones guiadas usando `Game40.setup()` + `Flow40`.<br>- Acceso directo desde `.topbar` en cualquier momento. | Pruebas automatizadas recorriendo las 7 lecciones de punta a punta validando estado `40/40`. |
| **Fase 5: Limpieza de Calculadora y validación en vivo** | Alinear textos obsoletos en calculadora y validar en navegadores reales + pruebas con novatos. | `contador_y_calculadora_de_probabilidades_40_ecuatoriano.html`, `sim40-core.js` | - Retirar avisos falsos de `"regla pendiente de validación"` preservando el 100 % de IDs y API `Sim40`.<br>- Pruebas manuales en Chrome/Firefox escritorio + móvil real y sesiones observadas con 3–5 personas sin experiencia en 40. | `npm test` + `node tests/simulate.js 200` + verificación manual de `file://`. |

---

## 11. Riesgos técnicos y funcionalidades que no deben romperse

### 11.1. Invariantes del producto que deben protegerse siempre

1. **Funcionamiento 100 % offline por `file://` y cero dependencias:** No usar `import`/`export` ES modules que fallen por CORS al abrir el HTML local ni `fetch()` hacia archivos JSON locales; mantener scripts IIFE/UMD clásicos cargados en orden.
2. **Reglas únicamente en `rules40.js` y `game40.js`:** Ningún componente de interfaz o tutorial puede calcular sumas, escaleras, caídas, cartón ni puntos por su cuenta.
3. **Soberanía absoluta del turno humano (`Flow40`):** Jamás introducir temporizadores en el turno humano, confirmaciones implícitas ni doble clic que juegue por la persona. `Flow40.confirm()` debe seguir siendo el único camino de ejecución humana.
4. **Cero fuga de información oculta:** Todo análisis de `AI40`, `Coach40` y futuros resúmenes debe seguir consumiendo exclusivamente `game.buildView(pid)`.
5. **Honestidad epistémica del coach:** Mantener la distinción explícita entre dato conocido, inferencia, estimación probabilística y suposición, sin presentar probabilidades como certezas.
6. **Evaluación justa basada en `viewBefore`:** Nunca recalcular la calidad de una decisión con las cartas que el rival mostró en turnos posteriores.
7. **Modo `2 vs 2` con compañero humano en un mismo dispositivo (`handoff`):** Preservar el bloqueo de visibilidad de mano entre turnos de `yo` y `compa` hasta pulsar `Mostrar mi mano`, y asegurar que `undo()` respete ese estado.
8. **Compatibilidad intacta de la Calculadora y `Sim40`:** Conservar las globales de [`prob40.js`](file:///home/chae/Proyectos/entrenador-de-40/prob40.js) y la API completa de `window.Sim40` en [`sim40-core.js`](file:///home/chae/Proyectos/entrenador-de-40/sim40-core.js).
9. **Integridad de baraja (`40/40`) y determinismo por semilla.**

### 11.2. Contratos exactos de pruebas existentes que pueden romperse al editar

Si en las fases siguientes se reestructuran IDs HTML, textos de botones o métodos de `Coach40`/`Flow40`, hay **cinco contratos exactos en la suite actual** que deben respetarse o actualizarse conscientemente de forma coordinada:

1. [`tests/compat.test.js#L174-L188`](file:///home/chae/Proyectos/entrenador-de-40/tests/compat.test.js#L174-L188):
   - Extrae todos los `$('id')` usados en `entrenador.js` y verifica que existan en `entrenador_40_ecuatoriano.html` (incluidos `expSeg`, `modeSeg`, `partnerSeg`, `levelSeg`, `speedSeg`, `scoreA`, `scoreB`).
   - Exige que el orden de `<script>` en `entrenador_40_ecuatoriano.html` sea exactamente `['prob40.js', 'rules40.js', 'perros40.js', 'game40.js', 'ai40.js', 'coach40.js', 'flow40.js', 'entrenador.js']` (añadir `tutorial40.js` exigirá actualizar esta aserción explícita).
   - Prohíbe la aparición de las cadenas `YO vs 3 PC` o `3 PC`.
2. [`tests/compat.test.js#L190-L194`](file:///home/chae/Proyectos/entrenador-de-40/tests/compat.test.js#L190-L194):
   - Escanea `entrenador.js` verificando que **no** mencione `findCaptureOptions|ladderCandidates|addPoints|cartonPoints|planPlay` (ni siquiera en nombres de variables o comentarios de línea) y que sí llame a `game.preview|game.options|game.play` (nota: `game.play` hoy aparece indirectamente o en comentarios; si se elimina o cambia, cuidar este regex).
3. [`tests/experience.test.js#L83-L84`](file:///home/chae/Proyectos/entrenador-de-40/tests/experience.test.js#L83-L84):
   - Comprueba que `Object.keys(flow)` que cumplan `/play|auto|confirm/i` sea exactamente `['confirm']`. Ningún método nuevo de `Flow40` debe contener las palabras `play`, `auto` o `confirm` en su nombre.
4. [`tests/experience.test.js#L305-L319`](file:///home/chae/Proyectos/entrenador-de-40/tests/experience.test.js#L305-L319):
   - Exige que `Coach.hint(v, 1).action === null`, que `Coach.analyzeSelection(v, uid)` no devuelva `"Lo mejor"` sin `reveal: true`, y valida textos literales de `Coach.describeOptions()` (`'No capturar: dejar el 7 en la mesa'`, `'Capturar 3 + 4 (suma)'`).
5. [`tests/experience.test.js#L425-L435`](file:///home/chae/Proyectos/entrenador-de-40/tests/experience.test.js#L425-L435):
   - Escanea `entrenador.js` prohibiendo `/autopilot|setAutopilot|autoHuman|dblclick/i`, `game.play(`, `game.aiMove(` y cualquier `setTimeout(` distinto del regex exacto del banner de `1250` ms (si se cambia el timeout de los banners o se añaden temporizadores visuales en `entrenador.js`, este test fallará si no se actualiza).
   - Exige que `entrenador_40_ecuatoriano.html` contenga literalmente las palabras `'Aprender'`, `'Practicar'`, `'Partida real'` y `'Avanzar'`.
