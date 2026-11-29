# Entrenador de Cuarenta Ecuatoriano

<p align="center">
  <img src="./assets/logo.png" alt="Logo del Entrenador 40 Ecuatoriano" width="420" />
</p>

Simulador y entrenador del tradicional juego de cartas **Cuarenta (40) ecuatoriano**: partidas completas contra la IA en **1 vs 1** y **2 vs 2** (con tu compañero controlado por IA o por una persona en el mismo dispositivo), con un coach que explica capturas, riesgos y memoria de cartas, y una calculadora de probabilidades independiente.

No requiere backend, base de datos ni instalación: son scripts clásicos que funcionan abriendo los HTML directamente (`file://`).

## Cómo ejecutarlo

1. Abre `entrenador_40_ecuatoriano.html` en un navegador moderno. Allí eliges modalidad, compañero, nivel de la IA y ritmo.
2. La calculadora y memoria de cartas está en `contador_y_calculadora_de_probabilidades_40_ecuatoriano.html` (usa Tailwind y Google Fonts por CDN, así que necesita internet para su estilo).
3. Pruebas (solo Node.js, sin dependencias):

```bash
node tests/run.js          # todas las pruebas
node tests/simulate.js 200 # simulaciones IA contra IA (200 partidas por enfrentamiento)
```

Opcional para servir la carpeta: `python -m http.server 8765` (ver `.claude/launch.json`).

## Cómo se aprende aquí

El propósito no es simular partidas: es enseñarte a pensar como una buena jugadora o jugador de 40. **El turno humano nunca se ejecuta solo**: no hay temporizador ni autojugada. Piensas sin límite de tiempo y nada ocurre hasta que pulsas «Confirmar jugada». La IA espera tu clic en «Avanzar» (ritmo **pausado**, por defecto) o avanza al ritmo elegido (lento, normal, rápido), pero jamás mientras decides; el ritmo no cambia ni las reglas ni tus turnos.

**Tres experiencias** (selector «Partida»):

| Experiencia | Qué hace |
|---|---|
| **Aprender** | Cinco pasos: *Observar → Analizar → Pensar → Jugar → Aprender*. IA básica o media. Tras confirmar, la IA espera a «Continuar» para que leas el resultado de tu jugada. |
| **Practicar** | Juegas libre. El coach solo responde si lo pides: pista en dos niveles (primero dónde mirar, luego una sugerencia), preguntas de reflexión y análisis de tu última jugada. |
| **Partida real** | Casi sin explicaciones; historial y memoria a mano. Ritmo normal. Tus turnos siguen siendo manuales. |

**En tu turno:** eliges una carta y ves sus posibilidades reales (por ejemplo, con un 7 y 3, 4, J en la mesa: *No capturar* o *Capturar 3 + 4*), eliges si capturas, qué suma usas y hasta dónde sigues la escalera. El entrenador no elige por ti. Antes de confirmar puedes (opcional) preguntarte: ¿qué dejo al rival?, ¿y a mi compañero?, ¿qué capturas conservo?, ¿hay riesgo de caída?, ¿me conviene guardarla?

**Después de jugar:** una explicación corta con qué ocurrió, el beneficio, el riesgo asumido y alternativas con sus pros y contras. No te penaliza por diferir de la IA y se evalúa con la información que tenías en ese turno, no por lo que pasó después.

El coach etiqueta cada línea: **Conocido** (mesa, cartas vistas, marcador), **Inferencia** (p. ej. «botó sin capturar teniendo 5 en la mesa: quizá no tenía otro 5»), **Probabilidad** (siempre «Estimación»), **Suposición** (lo que sostiene una inferencia o estimación) e **Idea** de estrategia. Nunca usa cartas ocultas ni presenta una probabilidad como certeza. En móvil el coach es un cajón inferior desplegable.

## Reglas implementadas

**Baraja y reparto.** 40 cartas (A, 2–7, J, Q, K; 4 de cada valor). A vale 1; J, Q y K son figuras y no suman. Cada jugador recibe 5 cartas por reparto: 4 repartos por mano en 1 vs 1 y 2 en 2 vs 2. Al terminar la mano se cuenta el cartón y, si nadie ganó, se barajan de nuevo las 40 cartas; las cartas que quedan en la mesa no se adjudican a nadie. Empieza el jugador a la derecha de quien reparte, el juego avanza hacia la derecha y el reparto rota cada mano.

**Capturas** (nunca obligatorias):
- *Igualdad*: una carta del mismo valor (si hay dos iguales, solo una).
- *Suma*: exactamente dos cartas numéricas que sumen el valor de la carta jugada (A = 1).
- *Escalera* (opcional, también tras una suma): valores consecutivos superiores a la carta jugada, una copia por valor, sin importar el orden en la mesa, A→2→…→7→J→Q→K (K es el último).

**Puntos.**

| Evento | Puntos |
|---|---:|
| Caída: igualdad sobre la carta recién botada por el rival anterior (por UID) | +2 |
| Limpia: la mesa queda vacía tras capturar (y tras la escalera elegida) | +2 |
| Caída y limpia a la vez | +2 en total |
| Ronda: tres cartas iguales tras el reparto | +2 |
| Cuatro cartas iguales tras el reparto | victoria automática |
| Castigo: el rival captura por igualdad la carta de la ronda anunciada | +10 en total |
| Cartón (fin de mano, equipos con menos de 30): 20→6, 21–22→8, 23–24→10, 25–26→12, 27–28→14, 29→16 | ver tabla |

Victoria a 40. Desde 30 ya no hay cartón. En 38 solo una caída (o un castigo / cuatro iguales) puede ganar. El puntaje real nunca se recorta (32 + castigo = 42).

**Perros.** Solo representan el marcador (no son cartas jugables): 14 perros (8, 9 y 10 ×4 y dos jokers). Perro visible = 2 puntos; volteado = 10.

## Supuestos que conviene confirmar

La especificación deja estos puntos sin decir; están implementados así y concentrados en `rules40.js` / `game40.js`:

1. **Regla de 38.** Con 38 puntos, limpia, ronda ordinaria y cartón *no suman* (en vez de dar 40 «sin ganar»). Caída y castigo sí.
2. **Ronda ordinaria** suma +2 mientras el equipo tenga menos de 38 (incluido de 30 a 36).
3. **Ronda obligatoria.** Quien anuncia ronda debe usar una carta de ese valor en su primer turno del reparto; puede *botarla* aunque pudiera capturar.
4. **Ventana del castigo.** Solo cuenta la jugada inmediata del rival siguiente.
5. **Castigo con limpia.** Sigue siendo 10 en total (igual que caída + limpia = 2).
6. **Cartón al llegar a 40.** Un equipo que alcanza 40 por cartón (siempre desde menos de 30) gana.
7. **Información pública.** Las cartas capturadas (ya vistas al jugarse) cuentan como memoria legítima; las manos ajenas, nunca.
8. **Dos cartas iguales en la mesa.** Solo se ofrecen como opciones distintas cuando una es la carta de la caída.

## Arquitectura

| Archivo | Función |
|---|---|
| `prob40.js` | Valores, `CARD_RANKS` y matemática hipergeométrica (`calcAtLeastOneProb`, `combinations`, `formatProb`) |
| `rules40.js` | Reglas **puras**: capturas, suma, escalera, caída, limpia, ronda, cartón, puntaje y victoria |
| `game40.js` | Estado de partida: repartos, turnos, rondas, timeline, undo, vistas sin información oculta |
| `ai40.js` | IA de tres niveles; solo recibe una **vista** (nunca el estado de la partida) |
| `coach40.js` | Coach pedagógico: posibilidades, reflexión, pistas, inferencias, memoria y evaluación de jugadas |
| `flow40.js` | Controlador de turnos: garantiza que el turno humano no se ejecuta solo y gobierna el ritmo de la IA |
| `perros40.js` | Representación del marcador |
| `entrenador.js` / `.html` / `.css` | Interfaz; no contiene reglas y solo juega a través de `Flow40` |
| `sim40-core.js` | Calculadora (sin cambios de comportamiento) + adaptador `Sim40` compatible con la API anterior |
| `tests/` | Pruebas, compatibilidad con la calculadora y simulaciones |

Se mantienen scripts clásicos (sin módulos ES ni `fetch`) para poder abrir todo con `file://`; cada archivo cuelga de un espacio de nombres global (`Rules40`, `Game40`, …) y además exporta con `module.exports` para las pruebas en Node.

**IA.** *Básico*: captura cuando puede, si no bota. *Medio*: evalúa puntos, escalera y el riesgo de lo que deja en mesa. *Fuerte*: añade memoria completa, rondas anunciadas, segundo rival, compañero y umbrales 30/38/40.

## Limitaciones conocidas

- El navegador integrado de algunas herramientas muestra los HTML como imagen estática; para probar la interfaz hay que abrirla en un navegador normal o servirla por HTTP.
- La interfaz de la calculadora aún necesita internet por el CDN de Tailwind.
- El «Entrenador» juzga las decisiones con la información disponible en ese turno, nunca por el resultado posterior.

## Contribuciones

Las contribuciones son bienvenidas: mejoras, correcciones, nuevas funcionalidades y documentación. Ejecuta `node tests/run.js` antes de proponer cambios.
