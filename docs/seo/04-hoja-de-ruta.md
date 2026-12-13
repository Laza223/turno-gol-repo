# 04 — Hoja de ruta

**Fecha:** 2026-12-11. Las 4 fases, tarea por tarea. **C** = Claude en una sesión propia, con plan, tests y OK de Lazar antes de producción. **L** = Lazar (necesita su cuenta o su palabra).

Cada tarea técnica se cierra con evidencia: el comando y su salida, o la medición antes y después. "Hecho" sin evidencia no cuenta.

## Fase 1 — Base (14/12/2026 → 10/01/2027)

**Objetivo:** saber dónde estamos y dejar el sitio sin errores ni promesas flojas. No se abre la Fase 2 sin la medición guardada.

| # | Tarea | Quién | Hecho cuando |
|---|---|---|---|
| 1.1 | **Medición inicial, antes de tocar nada.** Las 8 preguntas núcleo en 4 motores y la corrida mensual completa de [`06`](../visibilidad-ia/06-medicion.md), guardadas en `docs/seo/medicion/` | C | Planilla con las respuestas y la fecha |
| 1.2 | Leer Search Console y Bing: páginas indexadas, búsquedas que ya nos muestran, dónde sale turnogol.app para "TurnoGol" | L da acceso, C lee | Números en la columna "Hoy" de `00` §5 |
| 1.3 | Velocidad real de home, `/para-complejos` y `/precios` (PageSpeed, gratis) y foto "antes" de 6 páginas con `/seo-drift baseline` | C | Guardado en `docs/seo/medicion/` |
| 1.4 | Confirmar que el firewall de Vercel deja pasar a los bots de IA | L | Captura |
| 1.5 | `src/app/robots.ts`: barra final en los prefijos que hoy tapan fichas. Rutas nuevas en `RESERVED_SLUGS` | C | Test que prueba que `/canchas-ejemplo` no queda bloqueado |
| 1.6 | `lang="es-AR"` en `src/app/layout.tsx`. Fecha real de modificación en `src/app/sitemap.ts` (hoy pone la fecha del día en todas) | C | Sitemap en vivo con fechas distintas |
| 1.7 | IndexNow: avisar a Bing cada vez que se publica o cambia una página | C | Bing recibe el aviso (respuesta 200 o 202) |
| 1.8 | `noindex` en ingreso, registro, mis reservas, éxito de reserva y `/para-complejos/armar` | C | Cabeceras medidas en vivo |
| 1.9 | `/explorar` y la ficha con el contenido en el HTML que llega primero | C | Lectura sin JavaScript que muestra complejos y horarios. Status 404 medido para un complejo inexistente (regla de `.claude/rules/server-actions.md`) |
| 1.10 | Datos estructurados: `SoftwareApplication` con el precio leído de `pricing.ts`, `Organization` con identificador y `sameAs`, `WebSite` con idioma | C | Validador sin errores en las 3 páginas |
| 1.11 | Corregir promesas sin respaldo y `public/llms.txt` (lista en `03`, Fase 1) | C, texto con OK de L | `grep` de cada frase sin resultados |
| 1.12 | Título de pestaña y primer párrafo de `/para-complejos`; enlace a `/precios` desde la home | C, texto con OK de L | En vivo; foto de regresión visual regenerada y mirada |
| 1.13 | `/nosotros` | C, datos de L | En vivo y en el sitemap |
| 1.14 | **Corregir la ficha de G2** (precio por cantidad de canchas y 20% anual, "cancelás cuando querés", "de fútbol 4 a fútbol 11") y completarla; crear LinkedIn de empresa y canal de YouTube. ChatGPT repite hoy lo viejo de G2 | L, o C con su OK, con textos de C | Links agregados a `sameAs` |
| 1.15 | Control: `/seo-drift compare` de las 6 páginas | C | Los cambios son los esperados y no hay nada roto |
| 1.16 | Velocidad de la home en el celular: averiguar qué bloquea la pantalla 11 s (laboratorio, 12/12) y bajarlo sin cambiar el diseño | C | Lighthouse en el celular de 75 o más en las 3 páginas, medido antes y después |

**Orden:** 1.1 a 1.4 primero y juntas. Después 1.5 a 1.8 (un cambio chico), 1.9 (solo), 1.10 a 1.13.

**Estado al 12/12:**
- Hechas: 1.1 (con huecos: Copilot y parte de Perplexity piden sesión), 1.2, y 1.3 con Lighthouse local porque la cuota gratis de PageSpeed estaba agotada. Resultado en [`medicion/`](medicion/).
- En un PR esperando el OK de Lazar: 1.5, 1.6, 1.7, 1.10, 1.11 y el título de 1.12.
- Ya estaba resuelta: 1.8. Lo privado ya estaba bloqueado en robots.txt y `/para-complejos/armar` ya tenía `noindex`; un `noindex` detrás de un bloqueo de robots no lo lee nadie.
- Pendientes: 1.4, 1.9, el enlace a `/precios` desde la home (1.12), 1.13, 1.14 y 1.15.
- 1.16 cumplida sin cambios en la web: la medición de Google da 100 en las tres páginas. Los 11 s eran de la PC donde se midió ([detalle](medicion/2026-12-12-velocidad-celular.md)).

## Fase 2 — Expansión (11/01 → 07/03/2027)

**Objetivo:** que exista una página para cada pregunta que hace un dueño.

| # | Tarea | Quién | Hecho cuando |
|---|---|---|---|
| 2.1 | Armazón de las secciones nuevas: rutas, índices, plantilla, sitemap, redirecciones, enlaces del pie | C | Una página de prueba por sección en una rama, sin publicar |
| 2.2 | 4 comparativas + `/alternativas/atc-sports` + redirecciones | C, OK de L | En vivo; las direcciones viejas devuelven 308 hacia las nuevas (medido) |
| 2.3 | Guía de cómo elegir + redirección de la nota vieja | C, OK de L | Ídem |
| 2.4 | **Control de marca, 01/02/2027**: las 4 preguntas de marca, 3 veces, en 3 motores (36 respuestas) | C mide, L decide | Resultado escrito. Si la mitad o más nos confunde, decisión de Lazar sobre el nombre |
| 2.5 | 7 páginas de `/funciones` + `/integraciones/mercado-pago` | C, OK de L | En vivo, cada una con 3 enlaces entrantes o más |
| 2.6 | Pedido de permiso al complejo del caso (texto listo para mandar) | C lo redacta, L lo manda | Permiso por escrito guardado fuera del repo |
| 2.7 | `/casos/{complejo}` | C, OK de L y del complejo | En vivo. El complejo leyó el texto final antes |
| 2.8 | Medición mensual (primer lunes de febrero y de marzo) | C | Planilla al día |
| 2.9 | Cierre de fase: `/seo-audit` completo, una sola vez | C | Informe guardado; lo que encuentre entra en la Fase 3 |

**Dependencias:** 2.1 antes que todo. 2.2 antes que 2.3 (la guía enlaza las comparativas). 2.6 se manda en la semana del 11/01 para que el permiso llegue antes de marzo.

## Fase 3 — Escala (08/03 → 30/05/2027)

**Objetivo:** que otros nos nombren y que lo publicado no envejezca.

| # | Tarea | Quién | Hecho cuando |
|---|---|---|---|
| 3.1 | Calculadora en página propia, `/ayuda` con videos, `/cambios` | C; los videos los graba L | En vivo |
| 3.2 | Relectura de comparativas y de `01` cada 60 días | C | Fecha nueva en cada una |
| 3.3 | Pedido de reseñas en G2 | L | 2 reseñas o más |
| 3.4 | Pedidos a listas de terceros | C redacta, L manda | 3 sitios que nos nombren |
| 3.5 | Dos guías nuevas, elegidas con lo que muestre Search Console | C, OK de L | En vivo |
| 3.6 | Medición mensual y ajuste de metas con datos reales | C | `00` §5 actualizado |

## Fase 4 — Autoridad (junio → diciembre de 2027)

**Objetivo:** tener algo que nadie más tiene. Se planifica en mayo; cada ítem tiene su condición en `03`.

| # | Tarea | Condición |
|---|---|---|
| 4.1 | Informe con datos propios y anónimos | 10 complejos activos y revisión legal |
| 4.2 | Más casos | Permiso escrito de cada uno |
| 4.3 | Prensa local y medios del rubro | Tener el informe o un caso que contar |
| 4.4 | Páginas por ciudad | 3 complejos activos en la ciudad |
| 4.5 | Ficha en las tiendas de apps | Que salga la app oficial |
| 4.6 | Revisión completa de este plan | Diciembre de 2027 |

## Efecto sobre producción

Hay complejos reales usando la app. De todo lo de arriba:

- **No toca nada del panel ni de las reservas.** Son páginas públicas de venta y configuración de buscadores.
- **Lo único que toca pantallas que usa un jugador** es 1.9 (`/explorar` y ficha). Va solo, con verificación de la reserva de punta a punta antes de mergear.
- **Ninguna tarea trae migraciones de base.**
- **1.12 y las páginas nuevas cambian fotos de regresión visual**: se regeneran sobre la rama y se miran.

## Para decidir (Lazar)

No frenan la Fase 1; cada una se necesita en la tarea que se indica.

1. **Texto de `/explorar` con un solo complejo** ("1 complejo"). ¿Se deja, o se cambia la forma de decirlo mientras sean pocos? Sin inflar. (1.9)
2. **Datos de `/nosotros`**: ciudad, desde cuándo, mail y WhatsApp de contacto que se publican. (1.13)
3. **Título de pestaña de `/para-complejos`** propuesto en `02` §7. (1.12)
4. **Qué complejo es el del caso** y si preferís pedírselo vos por WhatsApp o por mail. (2.6)

## Cómo se mide que el plan funciona

- Primer lunes de cada mes: medición mensual de `06` + lectura de Search Console y Bing.
- Al cerrar cada fase: se comparan las metas de `00` §5 con lo medido y se escribe una línea de qué se ajusta.
- Si a los 6 meses ninguna IA nombra a TurnoGol en ninguna pregunta núcleo, el plan se revisa entero antes de seguir publicando.
