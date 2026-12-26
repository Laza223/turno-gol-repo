---
tema: TurnoGol Cam y TurnoGol Replay
verificado: 2026-12-26
codigo:
  - src/app/(lanzamientos)
  - public/cam
  - public/brand-assets/cam
---
# TurnoGol Cam y TurnoGol Replay

> Fuente de verdad sobre TurnoGol Cam y TurnoGol Replay. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Una cámara fija en la cancha que graba los turnos del complejo. El jugador abre el link de su turno, mira el partido en el celular y se lleva la jugada. Es un producto de TurnoGol para complejos, no una función de RIVAL.

**Hoy existe solo la página que lo anuncia.** No hay cámara, video de partidos, sección en el panel ni nada en la app del jugador.

## Cómo funciona hoy

### Dos nombres, uno por público
- **TurnoGol Cam** es lo que compra el complejo. **TurnoGol Replay** es lo que ve el jugador.
- El jugador nunca lee "Cam". Lo cuida la story de `/replay` (textos, textos alternativos, título y mensaje de WhatsApp).

### Las páginas
Las tres dicen "Próximamente", son estáticas y siempre oscuras, y no guardan ningún dato: el único contacto es WhatsApp, y el aviso de salida se manda a mano a quien escribió (src/app/(lanzamientos)/).

| Página | Para quién | Botón | Google |
|---|---|---|---|
| `/cam` | Dueño del complejo | "Quiero TurnoGol Cam", al WhatsApp de TurnoGol | Se indexa |
| `/replay` | Jugador | "Pedilo en tu complejo", abre su WhatsApp con el mensaje escrito y sin destinatario | `noindex` |
| `/organizadores` | Organizador de torneos | "Contanos qué torneo armás", al WhatsApp de TurnoGol | `noindex` |

- **Entradas**: "TurnoGol Cam" en el menú y el pie de las páginas para complejos, una franja en `/para-complejos` y una línea "Próximamente" al final de la experiencia `/para-complejos/armar`. `/organizadores` va en el pie para complejos y en el de `/cam`. `/replay` se enlaza solo desde `/cam`: ponerlo a la vista del jugador antes de que haya un complejo grabando genera pedidos que nadie puede cumplir.
- `/replay` deja lista la dirección de los futuros links de partido (`/replay/<código>`). Las tres direcciones están en `RESERVED_SLUGS`.
- `/organizadores` es solo el anuncio: no nombra funciones. No tiene que ver con el módulo Torneos del panel, que sigue apagado ([torneos](torneos.md)).

### La demo del botón rojo
`ClipDemo.tsx`: el video corre de fondo, se toca el botón rojo, se vuelve a tocar y queda la jugada cortada (el mismo tramo, en vertical y con la marca). Todo pasa en el navegador. Con "reducir movimiento" o ahorro de datos el video no arranca solo, y si el navegador lo frena (ahorro de batería del iPhone) queda la foto con el botón de reproducir. Si el video no carga, queda la foto y la barra se va.

### El video de ejemplo
`public/cam/partido.mp4` es un video de archivo de Pexels (38236634, autor "just a hobby", licencia gratuita para uso comercial y sin atribución obligatoria), estabilizado para que se vea como una cámara fija, recortado y sin sonido. Las fotos `partido.webp`, `jugada.webp` y `jugada-vertical.webp` salen del mismo video. La página avisa "Imágenes de ejemplo". La cámara de `/cam` es un modelo 3D propio y sin marca. Se reemplaza por una filmación propia cuando la haya.

### Qué promete la página
Solo lo que entra en la primera versión: ver el partido con el link sin crear cuenta, cortar jugadas de hasta un minuto con sonido, entrar con Google una sola vez para descargar o compartir, el partido disponible 7 días, "No grabar este turno" (las escuelitas vienen así), borrar un video, pedir que lo bajen, cartel en la cancha, mandar el link por WhatsApp desde el turno, ver en el panel si una cámara se desconectó, cámara colgada en una esquina y conectada al wifi (una por cancha de 5; una de 7 puede necesitar dos), instalación por un electricista que cobra aparte (con un contacto si hace falta) y 2 Mbps de subida por cámara como mínimo (4 recomendado). También aclara los límites: si se corta internet ese rato no queda grabado, y el partido entero no se descarga (solo jugadas).

Nada de eso está construido: es el alcance decidido el 2026-12-14. Si la primera versión sale con menos, la página se corrige antes.

## Por qué
- 2026-12-14: dos nombres, porque el complejo compra una cámara y el jugador vuelve a ver su partido. Frases de TurnoGol Replay: "Hay goles que merecen verse más de una vez." y "Jugá. Reviví. Compartí."
- 2026-12-15: la página se publica antes que el producto, con "Próximamente". **No se dicen precios ni fecha**, ni nada que no entre en la primera versión.
- 2026-12-15: estilo "Noche de cancha" y logo con la palabra grande y la O viva (lente en Cam, play en Replay). Detalle en [`DESIGN.md`](../../DESIGN.md).
- 2026-12-15: organizadores en página propia, para quien organiza desde afuera del complejo, y solo como anuncio.
- 2026-12-15: nada en el panel ni en la app del jugador hasta que se pueda usar. En el panel sería un botón que no hace nada, delante del encargado todas las noches.

## Lo que ya no es así
- (nada todavía)

## No decidido
- Si TurnoGol Cam es solo para complejos que usan TurnoGol. La página no lo dice.
- Cuándo se publican los precios.
