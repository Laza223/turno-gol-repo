# 02 — Estructura del sitio

**Fecha:** 2026-12-11. Qué páginas públicas van a existir, cómo se llaman y cómo se enlazan. Las fechas están en [`03`](03-calendario-de-contenido.md).

## 1. Árbol

✅ existe hoy · 🔧 existe y se corrige · 🆕 nueva

```
/                              🔧 Home: el jugador arriba, el dueño abajo
├─ /explorar                   🔧 Buscador de complejos
├─ /{complejo}                 🔧 Ficha de cada complejo
├─ /rival                      ✅ Tablón de RIVAL (lo nuevo se suma cuando se prenda)
│
├─ /para-complejos             🔧 La página del sistema, para el dueño
├─ /precios                    🔧
├─ /nosotros                   🆕 Quiénes somos, como empresa
│
├─ /funciones                  🆕 Índice
│   ├─ /reservas-online        🆕
│   ├─ /turnos-fijos           🆕
│   ├─ /cobro-por-equipo       🆕
│   ├─ /caja-y-buffet          🆕
│   ├─ /faltazos               🆕
│   ├─ /sena-opcional          🆕
│   └─ /asistente-whatsapp     🆕
├─ /integraciones/mercado-pago 🆕
│
├─ /comparar                   🆕 Índice
│   ├─ /turnogol-vs-reservocancha 🆕
│   ├─ /turnogol-vs-canchafija 🆕
│   ├─ /turnogol-vs-canchaya   🆕
│   └─ /turnogol-vs-atc-sports 🆕 (reemplaza a /vs/alquila-tu-cancha)
├─ /alternativas/atc-sports    🆕 (reemplaza a /alternativas-alquila-tu-cancha)
├─ /guias                      🆕 Índice (reemplaza a /blog)
│   └─ /como-elegir-sistema-para-complejo-de-futbol   🆕 (reemplaza a la nota "mejores sistemas")
├─ /casos/{complejo}           🆕 Solo con permiso escrito del complejo
│
├─ /herramientas/calculadora-de-faltazos   🆕 Fase 3 (hoy vive adentro de /precios)
├─ /ayuda                      🆕 Fase 3: tutoriales en video
└─ /cambios                    🆕 Fase 3: mejoras del producto, con fecha
```

`/funciones/rival` se suma cuando RIVAL nuevo esté prendido para todos.

## 2. Redirecciones permanentes

Van en `next.config.ts`, en `redirects()`, donde ya están las de `/privacy` y `/terms`.

| Desde | Hacia |
|---|---|
| `/vs/alquila-tu-cancha` | `/comparar/turnogol-vs-atc-sports` |
| `/alternativas-alquila-tu-cancha` | `/alternativas/atc-sports` |
| `/blog/mejores-sistemas-gestion-canchas-futbol-argentina-2026` | `/guias/como-elegir-sistema-para-complejo-de-futbol` |
| `/blog` | `/guias` |

Cada redirección entra en el mismo cambio que la página nueva, nunca antes.

## 3. Reglas

1. **Primero se reserva el nombre.** Las fichas de los complejos viven en la raíz (`/{complejo}`), así que toda ruta nueva (`funciones`, `comparar`, `alternativas`, `guias`, `casos`, `integraciones`, `herramientas`, `ayuda`, `cambios`, `nosotros`) entra en `RESERVED_SLUGS` (`src/modules/tenants/tenant.utils.ts`) antes de crearse. Antes hay que verificar que ningún complejo ya use ese nombre.
2. **`robots.ts` no puede tapar fichas.** Hoy bloquea por prefijo sin barra final (`/canchas`, `/perfil`, `/login`, `/register`, `/ingresar`, `/select-tenant`): un complejo que se llame "canchas-el-potrero" queda invisible. Se arregla en la Fase 1.
3. **Una página, una búsqueda.** Cada página nueva responde una pregunta de la tabla de `03`. Si dos páginas responden lo mismo, sobra una.
4. **Nada de páginas por ciudad** hasta tener 3 o más complejos activos en esa ciudad, con datos reales.
5. **Lo que no es para buscadores lleva `noindex`**: ingreso, registro, mis reservas, la pantalla de éxito de la reserva, la experiencia de venta (`/para-complejos/armar`) y los links de referidos.
6. **El contenido tiene que estar en el HTML que llega primero.** Hoy `/explorar` y la ficha muestran un esqueleto de carga a quien lee sin ejecutar JavaScript, que es como leen casi todos los bots de IA.

## 4. Con qué se construye (ya existe, se reusa)

| Necesidad | Lo que ya hay |
|---|---|
| Páginas de texto largo (comparativas, guías, funciones, caso) | Archivos `.mdx` en `content/pages/` y `content/blog/`, leídos por `src/lib/content/posts.ts` (`getContentPage`, `listBlogPosts`, `lastModified`) y dibujados con `src/components/site/ArticleShell.tsx` |
| Título, descripción y dirección canónica | `buildMetadata` y `absoluteUrl` en `src/lib/seo/metadata.ts` |
| Datos estructurados | `src/lib/seo/structured-data.ts` (`buildWebSite`, `buildOrganization`) y `src/components/seo/JsonLd.tsx` |
| Sitemap | `src/app/sitemap.ts`: la lista `CONTENT_PAGES` y `listBlogPosts()` |
| Calculadora | `CalculadoraClavo.tsx`, hoy dentro de `/precios` |
| Medición de visitas | `src/components/analytics/SiteAnalytics.tsx` (Vercel Analytics, ya montado) |

No hace falta ninguna dependencia nueva.

## 5. Datos estructurados por tipo de página

| Página | Qué lleva | Estado |
|---|---|---|
| `/` y `/nosotros` | `Organization` con identificador fijo, nombre "TurnoGol", nombre alternativo "Turno Gol", logo que exista, la frase media, `sameAs` hacia Instagram, G2, Capterra, LinkedIn y YouTube a medida que existan, contacto, `areaServed: AR`. Sin fundador | Existe a medias: faltan identificador y `sameAs` |
| `/` | `WebSite` con idioma `es-AR` | Existe; falta el idioma |
| `/`, `/para-complejos`, `/precios` | `SoftwareApplication`: categoría "BusinessApplication", sistema "Web", la frase media, y la oferta como rango: mínimo 45000, máximo 135000, moneda ARS, 7 ofertas, por mes; más la prueba de 30 días a precio 0. **Sin puntaje de reseñas** hasta que haya reseñas reales visibles en esa página | No existe |
| Comparativas, guías, caso | `Article` firmado por la organización, con fecha de publicación y de modificación iguales a las que se ven | Existe para el blog; se extiende |
| Páginas internas | `BreadcrumbList` | Existe |
| `/precios` y comparativas | `FAQPage` solo si las preguntas están visibles. Ya no da resultado destacado en Google; se deja por Bing y por claridad | Existe en `/precios` |
| `/ayuda`, funciones con video | `VideoObject` con "TurnoGol" en el nombre | Fase 3 |
| `/{complejo}` | `SportsActivityLocation`. Nunca se mezcla con la entidad TurnoGol | Existe |

Los precios de los datos estructurados se leen de `pricing.ts`, no se escriben a mano: si cambia el precio, cambia solo.

## 6. Cómo se enlazan

- **Home →** `/para-complejos` (ya está, arriba y en el cierre) y `/precios` (falta).
- **`/para-complejos` →** las 7 funciones, `/precios`, la guía, el caso.
- **Cada función →** `/para-complejos`, `/precios`, dos funciones hermanas y la comparativa donde esa función hace la diferencia.
- **Cada comparativa →** `/precios`, las funciones que el otro no tiene, las otras comparativas y la guía.
- **La guía →** las 4 comparativas y `/para-complejos`.
- **El caso →** las funciones que usa ese complejo y su ficha pública.
- **Cada ficha de complejo →** un pie "Reservas con TurnoGol" hacia `/para-complejos` (se hizo en el PR #579; hay que volver a verificar que siga).
- **Pie del sitio →** `/nosotros`, `/precios`, `/funciones`, `/comparar`, `/guias`, `/ayuda`.

Regla: ninguna página nueva queda sin al menos 3 enlaces que lleguen a ella desde otras páginas.

## 7. Títulos

Hasta 60 caracteres, con la búsqueda adelante y la marca atrás. Propuestas, a aprobar por Lazar con la skill `turnogol-copy`:

| Página | Hoy | Propuesta |
|---|---|---|
| `/para-complejos` | TurnoGol para complejos \| La grilla, el cobro y la caja de tu cancha | Sistema de gestión para complejos de fútbol \| TurnoGol |
| `/precios` | Precios para complejos de fútbol · TurnoGol | Se queda |
| `/` | TurnoGol \| Reservá cancha de fútbol online en tu zona | Se queda (es la del jugador) |

El título grande que ve la persona en `/para-complejos` ("Chau cuaderno, chau WhatsApp.") no se toca: lo que cambia es el título de la pestaña y la frase larga de `00` §3 en el primer párrafo.
