# TurnoGol Cam: direcciones de estilo (2026-12-15)

Maquetas para elegir, no código de la app. Misma pantalla y mismos textos en las tres: el primer pantallazo de `/cam` y el bloque de la jugada.

| Dirección                 | Celular      | Computadora   |
| ------------------------- | ------------ | ------------- |
| A. Noche de cancha        | `a-celu.jpg` | `a-compu.jpg` |
| B. Transmisión            | `b-celu.jpg` | `b-compu.jpg` |
| C. La cámara protagonista | `c-celu.jpg` | `c-compu.jpg` |

Las tres juntas en el celular: `comparar-celu.jpg`. Se regeneran con `node .impeccable/mocks/2026-12-15-cam/shot.mjs a b c` (salen en PNG).

- El logo es provisorio: se elige después del estilo.
- La cámara es un modelo 3D propio y sin marca (`render/`). El modelo usa three.js desde internet solo para sacar la imagen: no es una dependencia de la app.
- Fotos: las que ya tiene el repo en `public/` y `src/components/world/fotos/`.

## Decisiones de Lazar

- 2026-12-15, estilo: **A. Noche de cancha**. Es el más parecido al TurnoGol de hoy. B y C quedan como registro.
- 2026-12-15, logo: **la palabra grande (CAM o REPLAY) con TURNOGOL chico arriba y la O de GOL viva**. La O es un lente en Cam y un play en Replay, y sola funciona como ícono. Archivos: `logo/final-cam.svg` y `logo/final-replay.svg`.

## Páginas completas

| Página           | Para quién             | Celular                  | Computadora               |
| ---------------- | ---------------------- | ------------------------ | ------------------------- |
| `/cam`           | Dueño del complejo     | `cam-celu.jpg`           | `cam-compu.jpg`           |
| `/replay`        | Jugador                | `replay-celu.jpg`        | `replay-compu.jpg`        |
| `/organizadores` | Organizador de torneos | `organizadores-celu.jpg` | `organizadores-compu.jpg` |

Aprobadas por Lazar el 2026-12-15, sin la pregunta de si hace falta usar TurnoGol. `/replay` nunca dice "Cam". Las páginas reales están en `src/app/(lanzamientos)/`: ahí el fondo es un video y las imágenes de la jugada salen de ese video.

Las vistas previas para compartir (`public/cam/og-*.jpg`) salen de `og.html` con `og.mjs`.

## Logo

`logos.html` (foto: `logos.jpg`) muestra las tres propuestas en uso. Los SVG de `logo/` salen de `render/logos.py`, con los trazos de Archivo 900 itálica. En "La O viva" se probó una flecha de repetición para Replay y se descartó: en chico la O parecía una C al revés.
