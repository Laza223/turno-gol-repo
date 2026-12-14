# RIVAL Fase 1 · Sprint 2 — decisiones de pantalla

Maquetas sueltas (no son código de la app). Se decide tanda por tanda y recién después se programa. Mismo formato que [`../maquetas-fase1/`](../maquetas-fase1/DECISIONES.md): fuentes del sistema como reemplazo (en la app van Barlow Condensed e Inter). Cada PNG es una pantalla a 390 px (2x); se regeneran con `sh shoot.sh <archivo.html> <id>...` (Chrome headless, `?solo=<id>`).

Datos de campo que usa el diseño [FOUNDER, 2026-12-11]: en el complejo piloto el encargado anota el turno **a nombre del que pidió**; los grupos de todas las semanas están cargados como **turno fijo**; el teléfono lo carga **a veces**.

## Tanda 1 · Vincular el turno que anotó el encargado — [1-vincular-turno.html](1-vincular-turno.html)

| # | Pantalla | Estado | Decisión |
|---|---|---|---|
| 1A | Armar partido: "Encontramos tu turno" | Aprobada 2026-12-11 | Al elegir complejo, día y hora, el partido busca solo un turno de la grilla a esa hora a nombre de la cuenta. El formato sale de la cancha. "No es mi turno" lo deja sin turno. |
| 1B | No coincide el nombre | Aprobada 2026-12-11 | Pide "¿A nombre de quién lo anotó el encargado?". Si todavía no está anotado, se arma igual sin turno ("Crear partido sin turno") y se vincula después. |
| 1C | Dos turnos posibles | Aprobada 2026-12-11 | Elige la cancha. Se muestran cancha y formato, **nunca** el nombre con el que está anotado. "Ninguno de estos" = sin turno. |
| 1D | La cancha sin turno: "Vincular turno" | Aprobada 2026-12-11 | Botón para quien gestiona, al lado de "+ Invitado" y "Cancelar". |
| 1E | Hoja "Vincular turno" | Aprobada 2026-12-11 | Busca a la hora del partido; si encuentra, pide confirmar ("Es este, vincular"); si no, el campo de nombre de 1B. |
| 1F | Fecha nueva de un Fijo con turno fijo | Aprobada 2026-12-11 | Se vincula sola al mismo turno fijo de la fecha anterior, aunque la arme otro miembro. |
| 1G | Desvincular | Aprobada 2026-12-11 | Tocando el estado "Turno reservado ›": "No es nuestro turno, desvincular". La lista no cambia. |
| 1H | Qué vería el complejo | Decidido 2026-12-11: **nada** | El panel no se toca en este sprint. Las variantes A (línea de solo lectura) y B (con "No es de ellos") quedan dibujadas por si se retoma. |

El encargado no hace nada distinto y nada cambia en la grilla.

**Ajuste al programar (2026-12-12).** 1A busca cuando se elige la hora (o el Fijo), no al tocar complejo o día: cada búsqueda que no termina en vínculo cuenta para el tope de 5 por día. Se vincula solo el turno que se vio en la tarjeta; si se crea el partido mientras todavía busca, queda sin turno y se vincula desde La cancha (1D, 1E). Con el tope alcanzado, la hoja 1E dice "Ya buscaste muchas veces hoy. Mañana podés volver a buscarlo acá." y cierra con "Listo". Los avisos de La cancha ("Listo. El partido quedó con el turno de…") salen arriba del dock y se van solos.

## Tanda 2 · Cuestionario y Armar equipos — [2-armar-equipos.html](2-armar-equipos.html)

| # | Pantalla | Estado | Decisión |
|---|---|---|---|
| 2A–2B | Cuestionario (puesto + 3 preguntas) | Aprobada 2026-12-11 | Textos exactos del Blueprint 2B-2. Se abre **solo, una vez, después del primer "Voy"**, con "Saltar". Un toque por pregunta. |
| 2C | Al terminar | Decidido 2026-12-11: **variante 1** | Solo "¡Listo! Con esto armamos equipos parejos." (se sacó "lo ajustás después": en este sprint no hay dónde). La división **no se muestra** hasta Tu Carta (Sprint 4). La variante 2 queda dibujada. |
| 2D | "Armar equipos" en la barra de gestión | Aprobada 2026-12-11 | Quien gestiona, desde 4 titulares. Destacado en verde con la cancha completa. |
| 2E–2F | Editor | Aprobada 2026-12-11 | Pantalla entera. "Equipos parejos" / "Editado a mano" + "Volver a equilibrar"; tocar dos para cruzar; "Mezclar de nuevo"; "⇅ Pecheras". Nunca números ni barras. |
| 2G | Equipos guardados | Aprobada 2026-12-11 | Mensaje con los dos equipos, 🧤 en arqueros, el banco y el link. Sin precios. |
| 2H | La cancha con equipos | Aprobada 2026-12-11 | Anillo blanco (sin pechera) o celeste (con pechera); píldora "Jugás con / sin pechera" para cada titular con cuenta. El que sube del banco hereda el equipo del que se bajó. |
| 2I | Cambió la lista | Aprobada 2026-12-11 | Al guardar, si cambiaron los titulares, avisa quién se bajó y quién subió y recarga. |

**Ajuste al programar (2026-12-13).** El aviso de 2I dice "Cambió la lista mientras editabas. Se bajó X y entró Y. Ya actualizamos los equipos." (sin dos puntos, y "entró" porque no se sabe si subió del banco). Los equipos acomodados se ven antes de guardar: el guardado no es automático. Cerrar el cuestionario equivale a "Saltar".

En la pantalla, los equipos se marcan con anillos de color, no con emojis; los emojis ⚪ 🎽 🧤 ⏳ quedan solo en el mensaje de WhatsApp.

## Tanda 3 · Post-partido y tarjeta 9:16 — [3-post-partido.html](3-post-partido.html), [3-tarjeta.html](3-tarjeta.html)

| # | Pantalla | Estado | Decisión |
|---|---|---|---|
| 3A | La cancha pasada la hora | Aprobada 2026-12-12 | Quien gestiona ve "Cargar resultado" hasta 7 días después; el resto, "Este partido ya se jugó". |
| 3B | Post-partido | Aprobada 2026-12-12 | Marcador con − y +, "¿Jugaron así?" con los equipos guardados (tocar dos para cruzar, "Ajustar quiénes vinieron"), acordeón cerrado, sello de origen. Con el marcador solo ya se guarda. |
| 3C | Goleadores y Figura | Aprobada 2026-12-12 | Opcional. Goles por lado hasta el marcador, con "Gol en contra". Una sola Figura, en dorado. Sin votación. |
| 3D | Sin equipos armados | Aprobada 2026-12-12 | "Tocá los que jugaron con pechera" + "Guardar solo el marcador" (partido jugado, sin ganador). |
| 3E | La cancha con el resultado | Aprobada 2026-12-12 | Marcador para todos; goles y Figura solo con sesión. "Corregir resultado" hasta 24 h después de cargarlo. "Compartir en WhatsApp/IG". |
| 3F | Hoja de compartir | Aprobada 2026-12-12 | Vista previa de la tarjeta, cambio "Solo marcador / Con destacados", "Compartir en WhatsApp/IG" y "Descargar imagen". **Arranca en "Solo marcador"** (decidido 2026-12-12). |
| T1–T2 | Tarjeta 1080×1920 | Aprobada 2026-12-12 | La hace el servidor. Zonas seguras de 180 px arriba y 220 px abajo. Punto verde solo con turno reservado; gris y "Sin cancha verificada" sin turno. Firma "RIVAL powered by TurnoGol · turnogol.app". Sin precios. |

**Invitados en la tarjeta con destacados:** aparecen con su nombre como cualquiera (decidido 2026-12-12). Pendiente: el texto de las reglas tiene que decir que el apodo de los goleadores y la Figura (y el nombre de un invitado) puede salir en la tarjeta que comparte el grupo; va a la revisión legal antes de cargar la lista.
