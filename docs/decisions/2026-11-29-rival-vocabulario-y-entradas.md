# Decisión: el vocabulario de RIVAL y sus entradas

**Fecha:** 2026-11-29. **Decide:** Lazar (founder), contestando las preguntas abiertas de la crítica de diseño de los flujos del jugador (2026-11-28).

**Por qué:** la pantalla ya hablaba distinto que los documentos (PR #629, 27/11) y algunas entradas decían dos cosas para lo mismo. Se fija lo que dice la pantalla y los documentos pasan a seguirla.

## Decisiones

1. **Vocabulario de pantalla.** Manda el del código; deja sin efecto la lista de la decisión del 2026-11-03 ("tablón", "Pedir sumarme", "Publicar en el tablón").

   | Antes (documentos) | Ahora (pantalla) |
   |---|---|
   | el tablón | **Partidos** / **partidos abiertos** (la lista de `/rival`) |
   | — | **Mis partidos** |
   | Pedir sumarme | **Quiero sumarme** (y **Anotar a mi equipo** si busca rival) |
   | Publicar en el tablón / Sacar del tablón | **Publicar en RIVAL** / **Dejar de publicar** |
   | Estoy adentro | **Voy** / **Voy al banco** |

   Siguen igual: "Faltan 3" / "Falta 1" (nunca "Falta Uno"), "Se busca arquero", "Busca rival", "El banco", "Me faltan jugadores", "Busco rival", "Solo para mi grupo".

2. **Un solo botón en la lista: "Armar un partido".** Reemplaza los dos de la decisión del 2026-11-03 ("Me faltan jugadores" y "Busco rival"). La intención se elige adentro de Armar, con las mismas tres opciones.

3. **La tarjeta de bienvenida al sumarse dice lo mismo que el botón que la abrió**: "Voy", o "Voy al banco" si el partido está lleno. Deja sin efecto el "Estoy adentro" de la decisión 13 del 2026-10-28; el resto de esa decisión (sin foto, reglas y consentimiento completos y sin plegar) no cambia.

4. **La entrada a RIVAL desde una reserva queda como extra**, debajo de las acciones de la reserva, con una línea que dice qué hace: "Mandás un link y cada uno confirma con un toque. Ves quién viene y cuántos faltan." Vale en Mis reservas y en la reserva confirmada.

5. **Avisos de partidos en Cuenta.** `/configuracion` lista los avisos por mail de RIVAL del jugador (uno por complejo) con "Dejar de avisarme". Se siguen activando desde partidos abiertos; antes solo se apagaban desde el link del mail.

6. **El aviso por mail sin sesión sigue yendo al ingreso común** (`/ingresar`), como fija la decisión 7 del 2026-10-28. No se le arma un ingreso propio.
