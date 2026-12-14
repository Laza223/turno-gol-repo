# Fuentes de la placa para historias

Las lee `../render.tsx` con `fs` y `process.cwd()` y se las pasa a `ImageResponse` (satori).
Satori solo entiende `.ttf`, `.otf` y `.woff` (v1); **no lee `.woff2`**. Por eso no se reusan
las de `.design-sync/fonts/`, que son woff2 variables. Estas son instancias estáticas.

| Archivo                                  | Familia y peso       | Uso                                                                                      | Origen                                                                               | sha256                                                             |
| ---------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `archivo-latin-900-italic.woff`          | Archivo 900 itálica  | día, horas, nombre, wordmark                                                             | `@fontsource/archivo@5.3.0`, `files/archivo-latin-900-italic.woff`                   | `fccac3c1ed14f7a01ca7cbf29fe0361d5b653029ab6f48aaf9cadf26633367d5` |
| `inter-latin-600-normal.woff`            | Inter 600            | todo lo demás                                                                            | `@fontsource/inter@5.3.0`, `files/inter-latin-600-normal.woff`                       | `6a9cb3a509b4eeaf12b7dda6c4aacac3e85d07f4201bf4dd716e332e692b87bd` |
| `barlow-condensed-latin-800-normal.woff` | Barlow Condensed 800 | tarjeta 9:16 de RIVAL (`src/lib/rival-result-image/`): marcador, píldora, sellos y firma | `@fontsource/barlow-condensed@5.3.1`, `files/barlow-condensed-latin-800-normal.woff` | `8ac1acb3ce8849a2fb0160f778099fc48a440d4f50b6121cd66e628816c2fb2b` |

- Licencia: SIL Open Font License 1.1 (© The Archivo Project Authors, © The Inter Project Authors, © The Barlow Project Authors).
- Solo el subset `latin` (Basic Latin + Latin-1 + puntuación general): cubre tildes, ñ, ¿ y ¡. Cualquier
  otro glifo hace que satori salga a la red a buscar una fuente, por eso `buildStoryModel` sanea el
  nombre del complejo antes de dibujarlo.
- Descargadas el 2026-09-29 con `npm pack` y aprobadas por el dueño. No están en `package.json`.
- Barlow Condensed 800: bajada el 2026-12-14 del tarball del registry de npm (solo ese `.woff`), para la tarjeta del resultado de RIVAL (decisión 2026-12-12-rival-fase1-sprint2, entrega 3).
- Para cambiarlas: mismo paquete, otro archivo `.woff`, y actualizar esta tabla.
