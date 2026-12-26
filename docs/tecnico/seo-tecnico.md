---
tema: SEO técnico del sitio
verificado: 2026-12-26
codigo:
  - src/app/robots.ts
  - src/app/sitemap.ts
  - src/lib/seo
  - src/lib/content/posts.ts
  - src/lib/contact.ts
  - src/modules/tenants/sitemap.service.ts
  - src/modules/tenants/tenant.utils.ts
  - src/components/analytics/SiteAnalytics.tsx
  - src/components/site
  - public/llms.txt
  - public/BingSiteAuth.xml
  - scripts/seo/indexnow.mjs
  - .github/workflows/indexnow.yml
  - content
  - next.config.ts
  - tests/unit/public-pages-no-loading.test.ts
  - tests/unit/robots-route.test.ts
---
# SEO técnico del sitio

> Fuente de verdad sobre cómo está hecho el SEO técnico de turnogol.app. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Es todo lo que hace que Google, Bing y los asistentes de IA puedan encontrar y leer el sitio: qué páginas se les muestran, cuáles se les esconden, cómo se les avisa de los cambios y qué datos estructurados se les da. La estrategia y los textos de marketing no están acá: son del repo privado `turnogol-negocio`.

## Cómo funciona hoy

### Rutas públicas y reservadas
- Las fichas de complejos viven en la raíz (`/{slug}`). Por eso **toda ruta pública nueva en la raíz se suma a `RESERVED_SLUGS` antes de crearse**; si un slug colisiona, se le agrega el sufijo `-futbol` (src/modules/tenants/tenant.utils.ts, src/modules/tenants/tenant.service.ts).
- Hoy la lista cubre, entre otras, `blog`, `para-complejos`, `precios`, `vs`, `alternativas-alquila-tu-cancha`, `cam`, `replay`, `organizadores`, `jugador-del-dia`, `explorar`, `rival`, `r`, `c`, `privacidad`, `terminos`. Las rutas planeadas (`funciones`, `comparar`, `alternativas`, `guias`, `nosotros`, `ayuda`, `cambios`) todavía no están porque las páginas no existen.
- Las legales reales son `/privacidad` y `/terminos`; `/privacy` y `/terms` redirigen con redirección permanente (también `/:slug/disponibilidad` → `/:slug`) (next.config.ts).
- Un solo idioma: `es-AR` (`<html lang="es-AR">` en src/app/layout.tsx y `SITE_LOCALE` en src/lib/seo/metadata.ts). No hace falta hreflang ni versiones por país o idioma.

### robots.txt (src/app/robots.ts)
- Un solo grupo `User-agent: *`. Permite `/`, `/explorar`, `/privacidad`, `/terminos`.
- Cada ruta privada sin barra final se emite como **tres reglas**: `/ruta$` (exacta), `/ruta?` (con parámetros) y `/ruta/` (lo que cuelga). Motivo: robots compara por prefijo y, sin esto, `Disallow: /caja` taparía una ficha con slug `canchas-el-potrero` o `cajamarca-futbol`. Las rutas que ya terminan en `/` (`/api/`, `/reserva/`, `/rival/`, `/entrega/`, `/r/`) se emiten tal cual. El test tests/unit/robots-route.test.ts lo cubre, y tests/unit/admin-routes-reachable.test.ts obliga a que una página admin nueva quede cubierta.
- `/rival` pelado (el tablón) es **indexable**; solo se bloquea lo de adentro (`/rival/`).
- No hay reglas por bot: los bots de IA (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended, Applebot-Extended, CCBot…) no están bloqueados y entran por el grupo `*`.
- Las rutas privadas se cierran con `Disallow`, no solo con `noindex`. Llevan además `noindex` las páginas `/[slug]/reservar`, `/para-complejos/armar`, `/r/[code]`, `/register/finalizar`, `/sin-acceso`, `/entrega`, `/reactivar`, `/suspended`, `/configuracion`, `/eliminar-cuenta`, `/replay`, `/organizadores`, `/select-tenant`, las pantallas de onboarding, super-admin y vendedor, y varias de `/rival`. `/login`, `/register`, `/mis-reservas` y `/reserva/*` se cierran por `Disallow` (solo `/reserva/*/whatsapp` lleva además `noindex`).
- `/{slug}/reservar` es `noindex,nofollow` y **no** está en robots a propósito: si estuviera bloqueada, el buscador no podría leer el `noindex`.
- La ficha pública (`/{slug}`) y sus torneos marcan `noindex` si el complejo está `suspended`, `blocked`, `churned`, `deleted`, `draft` o `canceled` con el período todavía pago (con el período ya terminado se trata como `trial_expired` y vuelve a ser indexable), o si tiene `marketplace_visible = false` (src/modules/tenants/tenant.lifecycle.ts, src/app/(public)/[slug]/(perfil)/page.tsx).

### sitemap.xml (src/app/sitemap.ts)
- Se regenera cada hora (`revalidate = 3600`).
- Lista: `/`, `/explorar`, `/para-complejos`, `/precios`, `/cam`, `/blog`, `/jugador-del-dia`, `/privacidad`, `/terminos`, `/rival` (solo con el flag `rival` prendido), los posts del blog, las dos páginas editoriales (`/vs/alquila-tu-cancha`, `/alternativas-alquila-tu-cancha`), las fichas de complejos visibles y las rutas de torneos públicos (solo de complejos con el flag de torneos prendido y torneos públicos).
- Quedan afuera `/<slug>/reservar`, `/replay`, `/organizadores`, `/suspended`, `/reactivar`, `/r/<code>` y los torneos con flag apagado.
- Una ficha entra si el complejo está `active`, `trialing`, `trial_expired` o `free` (la de prueba vencida sigue indexada, sin horarios), con `onboarding_completed` y `marketplace_visible` (src/modules/tenants/sitemap.service.ts). Nunca se definió un contenido mínimo (descripción, fotos, reseñas) para ser listada. La cantidad de URLs cambia con los complejos visibles.
- Si la base falla al listar complejos, el sitemap sale igual, sin fichas.
- `lastmod` solo cuando se sabe de verdad: la home y `/explorar` toman la fecha del último cambio de un complejo; las páginas fijas (`/para-complejos`, `/precios`, `/cam`, `/blog`, `/jugador-del-dia`, `/rival`, legales) no llevan; los posts y páginas editoriales usan la fecha de su contenido; las fichas usan `tenants.updated_at`. Nunca `new Date()`: una fecha que miente hace que los buscadores la ignoren para todo el sitio.
- Sacar un complejo (por ejemplo uno de prueba) de `/explorar`, del sitemap y del índice: ponerle `tenants.marketplace_visible = false` (hay un toggle en super-admin). Sitemap y búsqueda pública filtran por esa columna.

### Páginas sin carga diferida
- `/explorar` y la ficha pública no tienen `loading.tsx` ni `Suspense` envolviendo el contenido. Así los bots que no ejecutan JavaScript leen nombre, dirección y horarios, y un `notFound()` devuelve 404 real y no un soft-404 indexable. Un `loading.tsx` cubre su segmento y todo lo de abajo.
- tests/unit/public-pages-no-loading.test.ts frena que se agregue uno. Solo la disponibilidad (client-side) va en `Suspense` dentro de la ficha.

### Datos estructurados (JSON-LD) (src/lib/seo/structured-data.ts)
- Salen en el HTML del servidor. Builders: `buildOrganization`, `buildWebSite` (con `SearchAction` sobre `/explorar?q=` e `inLanguage` es-AR), `buildLocalBusiness` (SportsActivityLocation, `@id` igual a la URL de la ficha; un cierre 00:00 se convierte a 23:59), `buildBreadcrumbList` y `buildSoftwareApplication`.
- Organization: `@id` fijo `<sitio>/#org`, nombre "TurnoGol", alternateName "Turno Gol", **sin `founder`**, logo `/logo.png` (PNG cuadrado de 1024 px), descripción = la frase media de posicionamiento (`ENTITY_DESCRIPTION`), `sameAs` solo con Instagram y la ficha de G2. LinkedIn, YouTube y Capterra se suman recién cuando existan: un `sameAs` a una página caída resta.
- No hay `aggregateRating`: no hay reseñas reales visibles.
- SoftwareApplication: los precios los pasa la página desde el catálogo de `src/modules/billing/pricing.ts` (`courtCountListPricesCents`; la home y `/para-complejos` lo emiten sin precios), sin oferta de $0 por la prueba. `FAQPage` solo en `/precios`.
- Google retiró el rich result de FAQ (7/5/2026) y el cuadro de búsqueda de sitelinks (nov 2024). El `FAQPage` y el `SearchAction` se mantienen por claridad y por Bing/LLMs, no por un resultado destacado (depende del proveedor, no se verifica desde el código).

### Metadatos
- `buildMetadata` (src/lib/seo/metadata.ts) arma título, canonical y OG para la home, `/para-complejos`, `/precios`, `/explorar`, la ficha, `/[slug]/reservar`, torneos, `/cam`, `/replay`, `/organizadores`, `/jugador-del-dia`, `/para-complejos/armar` y algunas pantallas del jugador. El tablón `/rival`, las páginas editoriales (`/blog/[slug]`, `/vs/alquila-tu-cancha`, `/alternativas-alquila-tu-cancha`) y las legales arman su metadata a mano. En el blog el título agrega "| TurnoGol" aunque el template del layout ya agrega " · TurnoGol": la marca se duplica.
- URL base: `NEXT_PUBLIC_APP_URL`; si falta, `NEXT_PUBLIC_SITE_URL`; si faltan las dos o es inválida, `http://localhost:3000`. De ahí salen canonicals, OG y sitemap. Un valor mal pegado no tira el build: se recorta, se le antepone `https://` si falta y se valida.
- `/para-complejos`: title "Sistema de gestión para complejos de fútbol | TurnoGol" (absoluto) y description que abre con "Cargá tus turnos fijos una vez" y cierra con "Probalo 30 días gratis".
- Ficha de complejo: el title es solo el nombre. La description es la que cargó el complejo (`tenants.description`); si no tiene, una armada con la ciudad ("Reservá cancha de fútbol en {nombre} ({ciudad})…", o "Cancha de fútbol en…" sin ofrecer reserva si la prueba venció).

### Contenido editorial (src/lib/content/posts.ts)
- Texto largo en `.mdx`: `content/blog/` (un solo post, sobre sistemas de gestión para canchas en Argentina) y `content/pages/` (solo `vs-alquila-tu-cancha` y `alternativas-alquila-tu-cancha`).
- El frontmatter se valida con Zod (`title`, `description`, `date`, `author`); el slug se restringe a `[a-z0-9-]`.
- `ArticleShell` ignora la prop `addFaqSchema` (es un no-op), aunque `/vs` y `/alternativas` la pasan en `true`.

### llms.txt y bots de IA (public/llms.txt)
- Existe `public/llms.txt`; no existe `llms-full.txt`. Describe a TurnoGol con la frase larga, funciones en producción, precios por cantidad de canchas ($45.000 a $135.000 de 1 a 7 canchas, 20% menos pagando el año, 8 o más a cotizar), asistente de WhatsApp $75.000 por mes aparte, prueba de 30 días, "de fútbol 4 a fútbol 11" y TurnoGol Cam como "Próximamente". No nombra competidores. Los precios son los de `pricing.ts`: si cambian, se cambian en los dos.
- `llms.txt` es una convención de la comunidad sin respaldo declarado de los buscadores: es prolijidad, no se espera resultado (depende de terceros).

### Avisos a buscadores: IndexNow
- scripts/seo/indexnow.mjs avisa a `api.indexnow.org` con la clave publicada en `public/6a96bf2eaa981f352a63d7b3b87d0b3b.txt`. Existe también `public/BingSiteAuth.xml`. Comando: `pnpm seo:indexnow`.
- El workflow `.github/workflows/indexnow.yml` lo corre (a) tras cada deploy de producción exitoso, solo con lo que cambió (`--recent`), (b) cada lunes 09:00 ART con todo el sitemap, (c) a mano. Si un aviso falla no rompe nada: el próximo deploy vuelve a avisar.

### Analítica
- Vercel Web Analytics (`@vercel/analytics`), montada en el layout raíz vía `SiteAnalytics`, que no mide el panel del staff, el super-admin ni el del vendedor (para no gastar eventos del plan), ni `/api`, `/reset-password`, `/verify` y `/mock-mp`. A lo que sí mide le saca query y hash y cambia los UUID del path por `:id`; los tokens de `/entrega/{token}` y `/rival/fichar/{token}` no son UUID y hoy viajan en el path. Hay también `WebVitalsReporter`. Hay eventos `track()` en la calculadora de `/precios` y en la experiencia `/para-complejos/armar`. Decisión de usarla: 2026-11-08. Que no use cookies ni necesite banner lo afirma el proveedor; no se verificó.

### Contacto público (src/lib/contact.ts)
- WhatsApp comercial, Instagram (`@turnogol`) y mail de contacto (`hola@turnogol.app`) viven solo en ese archivo; tests/unit/contact-whatsapp.test.ts falla si aparece un número placeholder o un `wa.me`/`instagram.com` hardcodeado en otro lado.

### Enlazado interno
- Regla del plan SEO: ninguna página nueva queda con menos de 3 enlaces entrantes y ningún anchor se repite en más del 40% de los enlaces a una misma página. No se verificó contra todas las páginas.
- La ficha de complejo lleva el pie "Reservas con TurnoGol" (src/app/(public)/[slug]/components/ProfileRest.tsx). El pie de las páginas para complejos enlaza a `/para-complejos/armar`, `/login`, `/blog`, `/para-complejos`, `/precios`, `/cam`, `/organizadores`, términos y privacidad: `/vs`, `/alternativas` y `/rival` no tienen enlace desde ahí (src/components/site/SiteFooter.tsx).

## Por qué
- **Robots con tres reglas por ruta (2026-12-12):** una auditoría de noviembre encontró que el bloqueo por prefijo dejaba invisibles fichas reales sin ningún error. La propuesta de sufijar `-futbol` a todos los slugs no se usó.
- **`/rival` indexable (2026-11-03, decisión del dueño):** el tablón entra al sitemap con el flag prendido; las subrutas (`/rival/p/*`, `/rival/partido/*`, etc.) quedan fuera.
- **Sin páginas por ciudad ni por país (2026-12-11):** no se hacen hasta tener 3 o más complejos activos en esa ciudad con datos reales; tampoco `/para/*` sin contenido propio ni directorios de fichas solo por SEO.
- **No se nombran ni se hacen páginas de funciones que no están en producción (2026-12-11):** recordatorios al jugador, cobro automático de los fijos, torneos, reembolso automático y lo que falte de RIVAL.
- **Un solo idioma (2026-12-11):** el plan veta versiones por país o idioma.
- **Entidad única en JSON-LD:** una sola descripción, un solo `@id`, para que buscadores e IAs no confundan a TurnoGol con nombres parecidos.
- **Normalizar datos de un complejo real** (nombre, ciudad, dirección) se hace solo con su OK, preguntándole cómo quiere figurar.

## Lo que ya no es así
- El sitio ya no muestra un esqueleto de carga a quien lee sin JavaScript en `/explorar` y la ficha (resuelto en el código de hoy).
- `robots.txt` ya no bloquea por prefijo; el sitemap ya no usa `new Date()` como `lastmod`; el logo de Organization ya no apunta a un 404 (ahora `/logo.png`).
- El número de WhatsApp placeholder (`5491100000000`) ya no aparece en el código (solo citado en un comentario).
- IndexNow ya no es una propuesta: está implementado.
- Ya no es cierto que no haya analítica: hay Vercel Analytics.
- La home ya no emite el hero dos veces ni usa PNG pesados sin AVIF/WebP en las páginas (los `bg-hero-*.png` solo quedan en stories y fixtures).
- Las rutas `/privacy` y `/terms` no existen como páginas: solo redirigen.
- Los puntajes de las auditorías externas del 2/11 al 4/11 (SEO 60/100, Technical 64/100, etc.) son fotos viejas, anteriores a varios arreglos: no describen el sitio de hoy.
- La arquitectura de información del plan del 31/10 (`/funciones` con 8 páginas, hub `/alternativas`, 4 comparativas) quedó superada por el plan SEO v2 del 2026-12-11.
- La idea de un hub por ciudad (`/canchas/lujan`) quedó vetada (ver "Por qué").
- Los títulos de `/para-complejos` anteriores ("TurnoGol para complejos | La grilla, el cobro y la caja de tu cancha", "sistema de señas") ya no están.

## No decidido
- **Content-Signal en robots.txt:** el dueño decidió (2026-11-03) declararlo permitiendo todo (`search=yes, ai-input=yes, ai-train=yes`), pero **no está construido**: ningún archivo lo emite. `MetadataRoute.Robots` de Next no lo soporta de forma nativa; haría falta un route handler o un archivo estático. Es una propuesta de Cloudflare cuyo borrador IETF venció el 2026-04-04 y Google no declara respetarla.
- **Pantalla de elección "Soy complejo / Soy jugador"** (decisión 2026-11-08): la elección viviría en una URL propia con `noindex` (nombre provisorio `/empezar`) con memoria por cookie, y el middleware redirigiría `/` según la cookie; sin cookie (todo bot) `/` responde la home completa. **Está decidido pero no construido**: `middleware.ts` no tiene lógica de audiencia y no existe la ruta. Los anuncios para dueños van a `/para-complejos`, y eso sí es realidad.
- **Páginas nuevas del plan SEO v2:** no existen `/nosotros`, `/funciones/*`, `/comparar/*`, `/alternativas/*`, `/guias`, `/casos`, `/ayuda` ni `/cambios`. Las redirecciones propuestas (por ejemplo `/vs/alquila-tu-cancha` → una URL nueva) y una página de seña opcional siguen siendo propuesta (tampoco existe `/integraciones/mercado-pago`). Cuando se cree la página de la seña, tiene que dejar claro que la devolución la hace el complejo y no TurnoGol, y presentar la seña como opcional.
- **Que todo pase por `buildMetadata`:** la regla propuesta no se cumple (ver "Metadatos"); tampoco se verificó si faltan `rel=canonical` en las páginas que arman metadata a mano.
- **Ficha de complejo:** propuesta de title con ciudad y formatos ("{Nombre}: canchas de fútbol 5 y 7 en {Ciudad}"), listar todas las canchas como texto, teléfono normalizado a E.164 y omitir la imagen genérica sin portada. Hoy el title es solo el nombre.
- **Medidor automático semanal de visibilidad en IA** y paso "¿Cómo nos conociste?" en el alta: no existen (no se registra el origen de las altas). El único workflow de SEO es `indexnow.yml`.
- **Contenido mínimo para que una ficha se liste** en el sitemap: nunca se definió.
- No se verificó el `no-store` de `/explorar` ni el `trim` del nombre del complejo.
