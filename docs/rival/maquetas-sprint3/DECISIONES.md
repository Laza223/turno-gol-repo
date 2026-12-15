# RIVAL Fase 1 · Sprint 3 — decisiones de pantalla

Maquetas sueltas (no son código de la app). Mismo formato que [`../maquetas-sprint2/`](../maquetas-sprint2/DECISIONES.md): cada PNG es una pantalla a 390 px (2x). Acá el HTML lo arman scripts cortos: `sh all.sh` regenera todo y `sh all.sh 3` solo la tanda 3 (Python y Chrome). Inter sale con la fuente del sistema; los títulos usan la Archivo real. Personas, clubes, complejos y teléfonos son inventados.

## Estilo nuevo: "Marino eléctrico" — [0-estilo.html](0-estilo.html)

Lazar frenó la primera versión (2026-12-15): no usaba el logo de RIVAL y los colores no eran lo que buscaba. Pidió algo más moderno y premium, con verde neón eléctrico, sin perder facilidad. Vio tres direcciones:

| Lámina | Dirección | Estado |
| --- | --- | --- |
| [estilo-a.png](estilo-a.png) | **A · Marino eléctrico** | **Elegida 2026-12-15.** Fondo marino del logo, verde neón del tono del ícono |
| [estilo-b.png](estilo-b.png) | B · Negro neón | Descartada |
| [estilo-c.png](estilo-c.png) | C · Noche de cancha (foto del complejo) | Descartada |

- **Reemplaza a Dark Stadium** en todas las pantallas completas de RIVAL. Lo ya hecho en los Sprints 1 y 2 y la tarjeta 9:16 se pasan al estilo nuevo **antes de que Lazar pruebe** (decidido 2026-12-15): es la primera entrega.
- Logo: `public/brand-assets/rival/rival-logo.svg` y `rival-icon.svg`.
- Títulos y números: Archivo 900 itálica (la letra del logo). Texto: Inter.
- Firma visual: los cortes en diagonal del ícono (medidor de lugares, marca de pestaña activa, fondo del próximo partido).
- Dorado solo para la Figura y lo oficial. Ámbar para lo pendiente. Celeste para "con pechera".
- Tokens: `rival.css` de esta carpeta. Contraste calculado sobre los cuatro fondos: el texto más bajo da 5,5:1 (el mínimo es 4,5:1).

## Tanda 1 · Mis Fijos — [1-mis-fijos.html](1-mis-fijos.html)

Aprobada 2026-12-15 con dos cambios: **nombre propio** para el grupo y pasar los textos por `turnogol-copy`.

| # | Pantalla | Decisión |
| --- | --- | --- |
| 1A | Mis Fijos | Con un solo Fijo se saltea y abre el grupo |
| 1B | Tabla | Puntos (3 y 1), PJ, Vic y Racha. Sin derrotas ni faltas. Últimos 12 meses |
| 1C | Goles | Aparece solo si se cargó algún goleador |
| 1D | Tabla en cero | Dice qué falta y lleva a vincular el turno |
| 1E | Historial | Las fechas canceladas no aparecen |
| 1F | Plantel | Se entra con "Voy". No hay link aparte del Fijo |
| 1G | Menú de un integrante | Hacer admin y sacar. El sacado vuelve si toca "Voy" |
| 1H | Ajustes del Fijo | Nombre propio (hasta 24, con filtro), día y hora |
| 1I | Cambiar día y hora | No borra la tabla |
| 1J | Salir del grupo | Si era el único admin, hereda el más antiguo |
| 1K | Desde el partido | El nombre del Fijo se toca, y "Ver tabla del grupo" con el resultado cargado |

## Tanda 2 · Hoy y Canchas — [2-hoy-canchas.html](2-hoy-canchas.html)

Aprobada 2026-12-15.

| # | Pantalla | Decisión |
| --- | --- | --- |
| 2A–2E | Hoy | Próximo partido sin confirmar, ya confirmado, turno sin partido, fecha del Fijo sin armar, vacío |
| 2F–2G | Canchas | El buscador y Mis reservas de hoy, sin tocar, con un selector arriba y la barra de 4 |
| 2H–2I | El complejo movió o canceló el turno | Se ve al abrir. "Avisar al grupo" por WhatsApp. **Sin mails** (decidido 2026-12-15) |
| 2J–2K | Pedí tu cancha | No promete que les vamos a escribir: dice para qué sirve el pedido |

La barra de 4 la ve **solo quien está en la lista**. El resto sigue igual que hoy.

## Tanda 3 · Mi Club — [3-mi-club.html](3-mi-club.html)

Aprobada 2026-12-15. Se programa **en este sprint**, seguido de Hoy y Canchas.

| # | Pantalla | Decisión |
| --- | --- | --- |
| 3A–3D | Fundar | Nombre y siglas, escudo (6 formas, 12 colores), camiseta (8 diseños) y número. Sin año de fundación |
| 3E–3F | En formación y fichar | 14 días para llegar a 5. El que ficha elige número |
| 3G–3K | El club | Plantel, historial oficial, ajustes, menú de jugador, salir |
| 3L | Partido sin rival | El capitán pasa un link al otro capitán |
| 3M–3O | Resultado oficial | Lo carga uno y lo confirma el otro |
| 3P | No se ponen de acuerdo | **Nadie define y no cuenta** (decidido 2026-12-15). No se toca el panel |

## Tanda 4 · Búsquedas — [4-busquedas.html](4-busquedas.html)

Aprobada 2026-12-15. Se programa en este sprint, al final.

| # | Pantalla | Decisión |
| --- | --- | --- |
| 4A–4C | Buscar, publicado y postulados | Solo con turno reservado. El aviso se puede pasar por WhatsApp a otro grupo |
| 4D–4E | Dónde aparece | Sin avisos, el bloque no existe. Junta los nuevos con los del tablón de v1 |
| 4F–4I | El que se postula | Sin nombres del partido. El WhatsApp aparece recién al aceptar |
| 4J | Buscan rival | Se postula el capitán o el subcapitán |

## Pasada de textos (`turnogol-copy`, 2026-12-15)

Pedida por Lazar, hecha al final sobre las cuatro tandas. Cambiaron: 1D (dice qué hacer), 1H ("Poné un nombre de equipo, no de una persona."), 1J, 2I ("Ya no tienen esa cancha"), 2J y 2K (sin prometer que escribimos), 4A ("Deja de verse", no "se borra"), 4G (avisa por mail) y 4I (el mismo texto, cierto para el descartado y para el que llegó tarde).

**Lazar no volvió a ver las pantallas después de esta pasada.**
