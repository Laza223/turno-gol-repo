---
tema: Jugadores y portal del jugador
verificado: 2026-12-26
codigo:
  - src/modules/favorites
  - src/modules/auth/player-provision.service.ts
  - src/modules/bookings/booking.player-list.ts
  - src/modules/bookings/booking.player-card.ts
  - src/app/(admin)/jugadores
  - src/modules/relationships
  - src/modules/players
  - src/app/(player)
  - src/app/(public)
  - src/app/reserva
  - src/app/home
  - src/app/page.tsx
  - src/app/api/player
  - src/app/api/public
  - src/app/api/auth/callback/route.ts
  - src/app/(auth)
  - src/modules/tenants/search.service.ts
  - src/modules/tenants/tenant.lifecycle.ts
  - src/modules/tenants/sitemap.service.ts
  - src/modules/reviews
  - src/components/site
  - src/lib/in-app-browser.ts
  - next.config.ts
---
# Jugadores y portal del jugador

> Fuente de verdad sobre jugadores (el módulo /jugadores del panel) y el portal público del jugador (home, explorar, ficha del complejo, reserva, cuenta, Mis reservas). Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

El portal es lo que ve el jugador: busca cancha, entra a la ficha del complejo, reserva y después gestiona sus turnos. El jugador entra sin contraseña. Del lado del complejo, `/jugadores` es la lista de clientes del dueño o encargado, con etiquetas, bans y los que dejaron de venir.

El usuario principal del portal es el jugador amateur que quiere jugar: reserva cancha y con RIVAL busca a los que le faltan o se suma al partido de otro. No es técnico y en un grupo casi siempre reserva uno solo. Principios: reservar sin escribirle a nadie, el que llega por el link no conoce TurnoGol, volver cuesta menos que la primera vez, cada complejo manda en su página y RIVAL junta gente real con cupos reales.

## Cómo funciona hoy

### Módulo /jugadores (panel)

- No hay tabla de contactos: la lista es un UNION ALL de dos orígenes, los jugadores vinculados al complejo (`player_tenant_relationships`) y los contactos derivados de abonados con `player_id` NULL. Quedan afuera los invitados de `bookings.guest_name` y los deudores de `canteen_tabs`. Un contacto sin cuenta no puede tener etiquetas hasta vincularlo (src/app/(admin)/jugadores/queries.ts).
- Acceso: `requireOperatorStaff`, o sea admin y manager (src/app/(admin)/jugadores/page.tsx).
- El listado ordena por última reserva (la más reciente primero, después nombre).
- Los contactos sin cuenta se agrupan por los últimos 10 dígitos del teléfono (estricto, porque fusiona sin confirmar). Se sugiere vínculo por los últimos 8 (laxo, lo confirma una persona). `players.phone_hint8` es una columna generada (migración 075), de solo lectura, para que el JOIN use índice.
- La vinculación contacto-cuenta es siempre manual (`linkContactToPlayer` / `unlinkContactFromPlayer`, con botón Desvincular). Nunca hay merge automático de identidades (src/modules/relationships/contact-link.service.ts).
- **Dejaron de venir**: se calcula al leer, no se guarda. Cuenta quien tiene 3 o más reservas que no se cayeron (cualquier estado menos `canceled_refunded`, `canceled_no_refund` y `expired`; el `no_show` cuenta), la última empezó hace más de 28 días, no tiene turno fijo vigente y, si tiene cuenta, no está anonimizada, ni baneada globalmente, ni bloqueada en el complejo. Los umbrales (28 días, 3 reservas) son fijos, no configurables. "Dormido" no es etiqueta ni texto libre (src/modules/relationships/dormant.ts).
- Pastillas "Todas" y "Dejaron de venir · N" (`?filtro=dejaron-de-venir`, combinable con `q` y `pagina`), ordenadas del que se fue hace menos al que se fue hace más. Cada fila dice "Última vez hace N semanas" con acción de WhatsApp (`wa.me`, sin botón si no hay teléfono marcable). El mensaje precargado es un saludo con la primera palabra del nombre y el link a la ficha pública. Lo manda el dueño o encargado uno por uno, editable: sin envíos masivos ni automáticos.
- **Ficha del jugador** (`/jugadores/[playerId]`): contacto, stats, bans (crear y levantar), etiquetas, turnos fijos con Desvincular y últimas reservas (src/app/(admin)/jugadores/[playerId]).
- **Etiquetas**: `player_tenant_relationships.tags` es un array `player_tag[]` con enum cerrado de 5 valores (`gets_credit`, `no_credit`, `group_organizer`, `agreed_price`, `difficult`), sin texto libre (Ley 25.326, migración 074), nunca NULL. `data_consent_at` registra el consentimiento por complejo. Una sexta etiqueta es aditiva; el texto libre no se concede (src/modules/relationships/player-tags.ts).
- `/jugadores/deudas` solo redirige a `/caja/cuentas`. El saldo de la relación jugador-complejo no existe.
- Placa de turnos libres para historias y estados (`src/app/api/public/story`, imagen 9:16 con hasta 4 horarios, evento `story.exported`): se arma desde una tarjeta de Hoy (no se dibuja si no queda ningún turno libre) y desde la Grilla. No se ofrece si la ficha no muestra horarios, y los días disponibles son los mismos que acepta la ficha.
- Pantalla Hoy del panel: alertas `needsAttention` de tipo `mp_disconnected`, `failed_deposit` (seña rechazada) y `pending_refunds`, "Turnos de hoy" (una fila por cancha, para cobrar), los turnos no cobrados de días anteriores, "Mientras no estabas" (lo que pasó sin el dueño: reserva online, cancelación, seña pagada) y, solo para el dueño mientras no lo cierre ni lo complete, el checklist inicial debajo de los turnos. No muestra la ocupación. El turno jugado sin cobrar dejó de ser alerta el 2026-09-19 (src/app/(admin)/dashboard/page.tsx).

### Cuenta e ingreso del jugador

- El jugador no tiene contraseña ni registro tradicional: entra con magic link por email o con Google (sin Apple ni SMS), con sesión persistente. El alta ocurre al reservar (LoginGate), al entrar con Google o, con `rival`, desde el ingreso de RIVAL; `/register` es solo para dueños. Las cuentas de jugador no conservan contraseña (2026-12-23, [seguridad](../tecnico/seguridad.md)). MercadoPago maneja el pago, TurnoGol nunca ve tarjetas. El `Player` es cross-tenant con email único (src/modules/players/player.service.ts).
- `/ingresar` por email y por Google crea la cuenta si el email es nuevo (mismo clickwrap +18 y Términos que `/reservar` y RIVAL, sin casilla, validado en servidor). Un email existente se vincula sin duplicar ni pisar el perfil.
- `/para-jugadores` es la puerta breve para tráfico de Instagram (`?o=ig`, `noIndex`, medición propia en Vercel Analytics): foto de cancha (noche en oscuro, tarde en claro), acceso directo a crear cuenta, `/explorar`, `/jugador-del-dia`, RIVAL (con flag) y un modal sin cuenta para pedir complejos favoritos (`rival_venue_requests`, visible agrupado en `/super-admin/pedidos`).
- Para reservar online hace falta cuenta (Google o mail, sin DNI) y aceptar los términos. Nadie pide teléfono ni completar el perfil: el teléfono es opcional en la confirmación.
- **Términos y +18**: la frase bajo el botón del ingreso ("Al continuar declarás que sos mayor de 18 años y aceptás los Términos y condiciones") vale como declaración, sin casilla (clickwrap, ADR-012). El form manda `terms=on` oculto y el servidor lo exige y registra. En `/aceptar-terminos` (quien ya tiene sesión y no aceptó) es un botón "Acepto", también sin casilla: tocarlo es la aceptación. `getOrCreatePlayer` inserta con email en minúsculas y `ON CONFLICT (email)` solo actualiza `last_login_at`; el consentimiento (`agreed_to_terms_at`, `terms_version`) se graba aparte con `acceptPlayerTerms`, que deja rastro en `audit_logs`.
- Sin consentimiento: ver y cancelar reservas es libre. Hace falta aceptar para reservar, reintentar la seña, usar RIVAL y escribir datos (perfil, foto, favoritos, reseñas). Siguen libres cerrar sesión, términos, privacidad, baja de cuenta y exportación. Quien tiene sesión sin consentimiento va a `/aceptar-terminos` y vuelve a donde estaba; en `/api/player` toda escritura sin consentimiento se corta en `withPlayer` (src/modules/players/terms-gate.ts, src/server/middleware/with-player.ts).
- **Nombre**: un jugador sin apellido carga en la pantalla de confirmar "Nombre o apodo" y "Apellido" (obligatorios) y "Teléfono" (opcional), una sola vez, desde 2026-12-04. Solo letras con tildes y ñ, espacios, apóstrofo, guion y punto; mínimo 2 letras, máximo 40; el servidor lo exige y el nombre no viaja por URL. Ese jugador no se auto-confirma: confirma deslizando "Reservar". El que ya tiene apellido no ve campos (src/modules/players/player-name.ts).
- En el ingreso solo con email no hay campo Nombre: el servidor deriva un nombre provisorio de la parte local del email (`nameFromEmail`), que es solo relleno hasta que la confirmación pida el nombre real (src/shared/forms/name-from-email.ts).
- **Confirmar reserva** (`/[slug]/reservar`): sin sesión, el ingreso (Google o email) va dentro de la misma pantalla, debajo del resumen; con sesión hay un botón que se desliza en el celular (en la compu, un clic), "Reservar" o "Pagar seña" (con el monto si el complejo muestra precios). No hay selector "Cómo pagás" y la regla de cancelación va debajo. Sin seña la reserva queda `confirmed`; con seña queda `pending_payment` hasta el webhook de MercadoPago.
- El magic link vuelve a `/api/auth/callback`, que verifica el OTP, crea el jugador si no existe y, si `next` es una reserva o una vuelta de RIVAL, redirige directo sin pasar por `/verify`. El vínculo `booking_intent` firmado valida firma, mismo email y mismo turno (vence a los 60 minutos por email; la cookie de Google dura 10). El OTP de Supabase vive 3600 s. Un jugador existente solo actualiza `last_login_at` y va por defecto a `/mis-reservas` (src/app/api/auth/callback/route.ts, src/shared/security/booking-intent.ts).
- `/verify` tiene dos pantallas de vencimiento: sin `via` (links de staff) manda a `/login`; con `via=email` o `via=google` muestra "Pedir un link nuevo" hacia `/ingresar`. `/verify?status=success&intent=login` muestra "¡Listo!" y redirige a un `next` saneado (`sanitizeNext`).
- El link "Ingresar" del header lleva `next` (path + query), así que no se pierde el turno elegido.
- **Navegadores embebidos**: Google no deja iniciar sesión ahí (`disallowed_useragent`). `/ingresar` y el ingreso de reservar ponen primero Google y después email, salvo que el User-Agent sea de Instagram, Facebook, TikTok, LinkedIn, LINE, Snapchat, Pinterest o WebView de Android: ahí va primero el email y "Continuar con Google" pide abrir la página en el navegador del teléfono. Ese salto depende de esquemas de cada app y no está probado en un teléfono; depende de afuera (src/lib/in-app-browser.ts).
- **Cuentas separadas**: una cuenta de complejo o de super admin no puede ser jugador con el mismo mail ni la misma cuenta de Google. El callback detecta los claims de staff/admin, cierra la sesión de ese intento y manda a `/verify` con `account_conflict`, que ofrece otro email u otra cuenta de Google (decisión 2026-08-19).
- **JWT del jugador**: sin `tenant_id`, con `app_metadata.is_player=true` y `player_id`; `sub` (auth.users.id) es distinto de `players.id`; las policies usan `current_setting(app.current_player_id)`, no `auth.uid()`. Un jugador ve la ficha y disponibilidad de cualquier complejo, sus propias reservas en todos los complejos y su perfil; no ve otros jugadores, caja, abonados, staff ni audit logs. Los endpoints de jugador no setean `app.current_tenant_id` y filtran por `player_id` (`withPlayerContext`); el riesgo residual se cubre con tests de aislamiento.
- Preferencias: `players.notify_email` y `players.notify_push` (default true) siguen como columnas (migración 024) pero sin toggles en la UI. Los emails transaccionales se envían siempre. `notify_push` no tiene pipeline.
- **Cuenta** (`/configuracion`, "Mi cuenta", pestañas Resumen, Favoritos y Ajustes; el Resumen abre con "Próxima reserva" y sigue con "Tu actividad": partidos jugados, complejos visitados y racha de semanas; Ajustes tiene "Editar perfil", "Privacidad y cuenta", "Salir" y, con `rival`, "Foto de Rival" (si además hay R2) y "Avisos de partidos"; el tema se cambia con el botón "Apariencia" de arriba): `/perfil` redirige ahí (`?tab=datos` a `#tus-datos`, favoritos a `#favoritos`, actividad a `#actividad`). Campos: nombre y apellido obligatorios, teléfono y zona preferida; el email no se cambia. Sin sesión manda a `/ingresar?next=/configuracion`.
- Avatar subible solo con el flag `rival` prendido y R2 configurado (bloque de foto de RIVAL, límite 2 MB, prefijo R2 `rival/avatars/`). Sin RIVAL la cuenta es texto puro (src/modules/players/player-photo.service.ts).
- **Favoritos**: tabla `player_favorites` (migración 017), UNIQUE (`player_id`, `tenant_id`), cross-tenant, RLS por `app.current_player_id`, sin lectura pública. Se alternan con `POST /api/player/favorites/toggle`. Se listan en `/configuracion#favoritos` con tope de 50; un complejo que ya no es visible públicamente no se lista.
- **Mis reservas** (`/mis-reservas`, `?tab=`): Próximos (default) = `confirmed` o `pending_payment` con `date >= hoy` o `ends_at > now()` (un turno en juego pasada la medianoche sigue en Próximos), la más cercana primero; Historial = el resto, la más nueva primero. Turnos fijos con etiqueta "Turno fijo"; de a 20 por página. Según el estado, cada tarjeta ofrece cancelar con política, "Pagar la seña", reseña si `completed`, "Reservar de nuevo" y escribir o llamar al complejo; la próxima confirmada suma "Cómo llegar", "Avisarle al grupo" y, con `rival`, "Armar el partido". No hay historial de pagos.
- Endpoints del jugador (el resto es Server Action o RSC): `GET /api/player/bookings/:id/status` (poll del checkout de MP), `POST /api/player/favorites/toggle`, `POST /api/player/reviews`, `GET /api/player/data-export` (ARCO, Ley 25.326), `GET /api/player/session` y las imágenes para compartir de RIVAL (`/api/player/rival/*`). La app nativa usa otra API, `/api/mobile/v1` ([app-jugador](app-jugador.md)).
- **Reseñas**: tabla `reviews` (migración 016), una por booking (UNIQUE `booking_id`), rating 1 a 5, comentario de hasta 500 caracteres. INSERT solo del jugador dueño de un booking `completed`; lectura pública, pero desde la migración 084 el rol de la app no puede leer `player_id` (permiso por columna; una columna nueva en `reviews` necesita grant explícito). Se reseña solo desde Mis reservas, reservas `completed` sin reseña; 409 si ya hay una. La reserva pasa a `completed` con el worker `auto-complete` (cron cada 30 min), así que se puede reseñar unos 30 minutos después del turno. En la ficha no se monta la sección con total 0 y "Dejar una reseña" lleva a `/mis-reservas?tab=historial` sin pedido proactivo.
- **Pantalla de éxito**: ofrece "Avisarle al grupo" (link de WhatsApp con el turno escrito, sin montos) y "Cómo llegar". Sin agregar al calendario (sacado 2026-12-11), sin código de reserva ni comprobante descargable ni QR (decisión 2026-11-19: el comprobante es el turno mismo). El código sigue en mensajes de WhatsApp (incluido el de "Escribir al complejo" de Mis reservas), mails de cancelación, panel de devolución de Mis reservas, lista de devoluciones de Caja y export de datos (src/lib/booking-code.ts).
- **Precios ocultos**: cada complejo decide con `settings.hide_public_prices` (por defecto false, los precios se ven). Con precios ocultos no hay montos en el portal (perfil, explorar, mapa, checkout, confirmación, Mis reservas, mails, APIs públicas), salvo la plata propia del jugador (devolución de seña y export de sus datos). El cálculo del precio y de la seña no cambia y, si hay seña, MercadoPago muestra el monto.
- El jugador no tiene Realtime (polling o refresh): Realtime es solo para la grilla del panel. No hay billetera virtual: los reembolsos se resuelven entre jugador y complejo.
- La baja de cuenta (ARCO, anonimización) no chequea deudas en ningún complejo: solo toma un candado contra la carga de turnos fijos (src/modules/players/player.anonymization.ts).

### Ficha pública del complejo (`/[slug]`)

- Link público: `<APP_URL>/<slug>`, sin parámetros de día, hora ni cancha (`buildPublicLinkUrl`). El complejo lo comparte desde el cierre del alta con un mensaje de WhatsApp o lo copia del panel. El slug no cambia al editar (`generateSlug` solo se usa al crear); el nombre no se edita desde `/settings/perfil`.
- Reserva en una sola pantalla: fila de días con estado, chips de tamaño, grilla de horas y, al elegir hora, la barra "Tu turno" con las canchas libres a esa hora y el botón "Reservar". Estado en la URL (`?date=&formato=&hora=`); Atrás cierra la barra antes de salir; con precios ocultos la barra no muestra precio; sin reserva online consulta por WhatsApp o llama. "Reservar" va a `/[slug]/reservar` con `court`, `date`, `time` y `dur`. Hay estados de día: error de carga con Reintentar, "Cerrado el <día>" y "No quedan horarios el <día>" con salida al próximo día (src/app/(public)/[slug]/components/ReserveSection.tsx).
- En pantallas de menos de 1024 px la ficha tiene dos solapas, "Reservar" e "Info"; la cabecera suma volver, compartir y el corazón, y en Info aparecen las canchas agrupadas por tamaño (tocar una vuelve a la reserva filtrada). El resto de la ficha (en pantallas grandes a la izquierda, bajo la cabecera; en las chicas, en "Info") trae, si hay datos: partidos abiertos de RIVAL, canchas, fotos, descripción, horarios, servicios, torneos y reseñas; el pie dice "Reservas con TurnoGol" y lleva a `/para-complejos`.
- `/[slug]/disponibilidad` redirige permanente (308) a `/[slug]` conservando la query. La ficha es ISR (`revalidate` 300) y las horas se piden en el cliente a `/api/public/availability`. La ficha no tiene `loading.tsx` a propósito (entrega nombre, dirección, canchas y horarios en el primer HTML); `loading.tsx` solo vive en `reservar/`. El 404 de un slug inexistente lo garantiza el gate de existencia en `[slug]/layout.tsx`.
- **Visibilidad según estado del complejo**: `suspended`, `blocked`, `churned`, `deleted` y `draft` muestran "Este complejo no está tomando reservas en este momento" (la página igual responde); `canceled` se sirve mientras dure el período pagado pero no se indexa, y al terminar se ve igual que `trial_expired`; `trial_expired` y `free` se ven pero sin horarios ni reserva online. En una baja con el período vigente, los días reservables no pasan del último día pagado. Un complejo que el super admin oculta del buscador (`marketplace_visible = false`) se sigue viendo por su link, sin indexar. La página es anónima (busca el tenant por slug, tabla global sin RLS) y un slug inexistente da 404 (src/modules/tenants/tenant.lifecycle.ts).
- API pública: `GET /api/public/availability?slug&date` (más `/week`); las canchas vienen en `GET /api/public/complex/:slug`; los slots no llevan datos del jugador. 404 `not_found` si el complejo no toma reservas online y 400 `date_out_of_range` si la fecha está fuera de [hoy, hoy + días de anticipación].
- Todas las canchas salen como fichas de texto, con o sin foto; las fotos se juntan en una galería. La `description` es null salvo que el dueño la cargue. El evento de embudo `profile.viewed` guarda solo `tenantId` y `withDate` (sin origen ni UTM). "Cómo llegar" abre Google Maps por coordenadas; la CSP solo permite `frame-src *.mercadopago.com`, por eso no hay embed de Maps. La falta de portada, logo o ubicación se avisa donde se arregla (`getProfileGaps`, sin estado de descarte); nombre y dirección se completan con latitud y longitud desde los formularios (buscador Georef y `/settings/perfil`).
- Precios en las fichas: las tarjetas de `/explorar` y las canchas de la ficha dicen "Desde" con el precio del turno. El precio por jugador (turno ÷ formato×2, redondeado a $100) se ve solo en el mapa (pin y globo). La columna `tenants.from_price_per_player_cents` (migración 087) la calcula el trigger `courts_recalc_from_price` con `CEIL(MIN(price/(format*2)))`; el redondeo vive en `src/lib/format.ts`. `tenants.from_price_cents`, `court_surfaces` y `court_formats` son facets denormalizados mantenidos por ese trigger, para no tocar `courts` (aislada por RLS) desde la interfaz pública. El filtro y orden "precio" de `/explorar` siguen usando el precio del turno.

### Búsqueda, /explorar y home

- `GET /api/public/search` (y `/api/public/cities`): `q`, `city`, `province`, `online`, `surfaces`, `formats`, `amenities`, `minPrice`, `maxPrice`, `sort` (name, price, rating, distance), `lat`/`lng` opcionales y `date`+`time` juntos para disponibilidad real; `limit` default 20 (acepta hasta 100 y devuelve como mucho 50), `offset` máx 10000; responde `{results,total}`. Un `?lat=` o `?maxPrice=` vacío cuenta como "no vino", no como 0 (src/app/api/public/search/route.ts).
- Todo campo nuevo de la búsqueda pública tiene que estar también en el schema Zod `publicTenantCardSchema`: Zod quita las claves desconocidas y olvidarlo borra el campo de la respuesta en silencio.
- `/explorar` pide solo Zona y Cancha (Fútbol 4 a 11, de a varias). El nombre del complejo se busca desde la hoja de Zona. Un link viejo con otros parámetros abre igual, ignorándolos (conocidos: `city`, `province`, `formats`, `q`, `lat`, `lng`, `view`, `offset`, y `day` para ver los horarios de uno de los 6 días siguientes). Vista Lista y Mapa (`view=map`, conserva filtros; fondo de OpenFreeMap con OpenStreetMap de respaldo); cada tamaño muestra cuántos complejos lo tienen y los que no tienen ninguno se apagan; las tarjetas con reserva online muestran los horarios libres de hoy y, si a esa hora hay más de un tamaño, preguntan "¿Cuántos juegan?".
- En la home, la zona por defecto es la guardada en el dispositivo o, si no hay, la de la IP (geolocalización de Vercel, vía `/api/public/zona`, sin pedir permiso y sin guardarse). `/explorar` sin parámetros usa solo la guardada. Se cambia en la hoja "Elegí tu zona": buscador de cualquier localidad del país, "Usar mi ubicación actual" (único que pide permiso, solo al tocar; en CABA devuelve el barrio) y localidades con cantidad de complejos. Las coordenadas de la IP no se devuelven ni se loguean.
- La localidad se filtra por igualdad exacta de `city` (editar la ciudad de un complejo cambia el catálogo de localidades). Si no tiene complejos, `/explorar` muestra los más cercanos (`findNearby`). Que no ignore acentos viene de una auditoría y no se probó con datos.
- `/explorar` es dinámica; la carga inicial sin filtros usa `getDefaultSearchCached()` cacheada 5 minutos. La home (`/`) es ISR con `revalidate` 300.
- Una baja con el período terminado cuenta como vencida en `/explorar` aunque el barrido diario no haya corrido: al final y sin horarios. Con el período vigente, no sale en la búsqueda por fecha para días posteriores a lo que pagó.
- El sitemap lista los estados de `VISIBLE_TENANT_STATUSES` (`active`, `trialing`, `trial_expired`, `free`); `/explorar` suma `canceled` (`SEARCHABLE_TENANT_STATUSES`). En los dos hace falta `marketplace_visible` y `onboarding_completed`, y los vencidos (`trial_expired` y `free`) van al final del listado (src/modules/tenants/search.service.ts, src/modules/tenants/sitemap.service.ts).
- **Home**: h1 "¿Dónde jugamos?" con "Mirá los horarios libres y reservá sin comisión."; hero con buscador (Zona opcional + Cancha, sin Fecha ni Hora, que hace `router.push` a `/explorar`), la fila de [Adiviná el jugador del día](jugador-del-dia.md), ventana "Canchas de hoy" con complejos de la zona, "Reservás en una pantalla", sección Rival (solo con el flag `rival`) y cierre para dueños (`ClosingCta` hacia `/para-complejos`). Desde el 2026-12-18, los tres bloques de abajo del hero son el mismo complejo dibujado desde arriba y el mismo partido de ejemplo (hoy a las 21): la cancha que se reserva, el lugar que falta en Rival y la cancha apagada del que todavía no está. Jugador primero, banda para dueños. No hay switch "Jugadores | Complejos": el header tiene "Para complejos" (en la home, o sin sesión en el resto) y el footer tiene las dos puertas. Reserva la altura de la barra inferior (`--portal-tabbar-space`) y la geolocalización exacta solo se pide al tocar.
- Barra inferior del celular: "Canchas · Rival · Reservas · Cuenta" (Rival solo con el flag, que llega de `/api/player/session`), visible también sin sesión; sin sesión Reservas y Cuenta redirigen a `/ingresar?next=…`. La barra se compacta al bajar y no aparece con sesión de complejo ni en `/suspended` o `/reactivar`. Quien es de un club sin estar en la lista suma "Mi Club". Quien está en la lista de RIVAL (`RIVAL_V2_ALLOWLIST`) ve en cambio "Hoy · Canchas · Equipos · Perfil" y, en `/explorar` y `/mis-reservas`, el selector "Reservar cancha / Mis reservas" (`docs/producto/rival.md`).
- El portal sigue el tema claro/oscuro del sistema (`defaultTheme` system) y una elección manual persistida tiene prioridad.
- Pantallas del portal: home, `/explorar` (Zona, Cancha y Mapa), `/jugador-del-dia`, ficha, partidos abiertos de RIVAL, reserva confirmada, pago pendiente y error, Mis reservas, cuenta, eliminar cuenta, favoritos y compartir.

## Por qué

- **Sin recordatorio de turno al jugador** (2026-11-27, deja sin efecto la del 2026-11-16): no es una función de la web a promover ni ampliar. Va en la app oficial, en construcción: 24 y 2 horas antes, con horario silencioso ([app-jugador](app-jugador.md)). El worker `player-reminders` se retiró con el push web (2026-12-01).
- **Push solo con app nativa** (2026-12-01): el push web se eliminó entero, sin service worker ni VAPID. No reintroducir ni prometer notificaciones push en textos (decisión del 2026-12-01).
- **El jugador no tiene Realtime ni billetera virtual** (CLAUDE.md, vetos de producto).
- **Sin QR ni código ni comprobante en la pantalla de éxito** (2026-11-19): el comprobante es el turno. No reponer sin decisión del dueño.
- **Look del portal: vidrio en claro y oscuro** (2026-11-13, decisión del 2026-11-13), con la reserva en una pantalla. No reproponer rediseños sin que el dueño lo pida.
- **Mobile primero** (2026-10-20): el portal y toda superficie fuera del panel se diseña y verifica a 390 px, sin depender de hover ni de scroll pesado.
- **Texto libre sobre personas, nunca** (Ley 25.326): por eso las etiquetas son un enum cerrado. Vinculación contacto-cuenta siempre manual, sin softbans retroactivos.
- **Cuentas de staff y jugador separadas** (2026-08-19).
- **Login con magic link y Google, sin Apple** y **buscador por zona**: vigentes. El jugador ve los precios antes de reservar salvo que el complejo los oculte.
- **Moderación de reseñas** (reportar, ocultar, responder) fuera de v1, diferida a v1.5; la captura de reseñas sí es de v1.

## Lo que ya no es así

- El playbook que pedía `VAPID_*`, `push.worker` y migraciones `push_subscriptions` / `notify_push` como obligatorios: el push web se eliminó el 2026-12-01. Quedan residuos en la base (ver "No decidido").
- "v1 es PWA sin app nativa": quedó viejo; no hay push web y se anuncia una app nativa.
- La ficha copiada de ATC (grilla, modal con precio, resumen con cuenta regresiva, Google como acceso principal) ya no existe desde 2026-11-17: hoy es reserva en una pantalla y el ingreso va dentro de la pantalla de confirmar.
- Reserva en celular en tres pasos ("Paso N de 3", barra Volver; diseño del 2026-10-29): reemplazada por la reserva en una pantalla.
- Magic link de 15 minutos y de un solo uso: hoy el OTP vive 3600 s.
- Pantalla de éxito con código de reserva, QR y "Descargar comprobante" (y la ruta `/reserva/[id]/verificar` con la dependencia `uqr`): sacados.
- Login con email, nombre, apellido y términos juntos en LoginGate: hoy el ingreso pide solo email y el nombre real se pide en confirmar.
- Buscador `turnogol.app/buscar` con zona, fecha, hora y precio; filtros F5 a F11, fecha, hora, superficie, techada, precio, servicios y orden en `/explorar`: hoy solo Zona y Cancha (más mapa). Los bugs de `/explorar` del 2026-10-20 son historia.
- Mapa interactivo "fuera de v1": `/explorar` tiene vista Mapa.
- Vista semanal de disponibilidad (`/[slug]/disponibilidad`): redirige a la ficha.
- Home con "Tu cancha, a un toque" o "Tu partido empieza en TurnoGol", el switch "Jugadores | Complejos", dos pedidos de geolocalización sin gesto y dos árboles de hero: rehechos. La auditoría visual del 2026-11-04 está superada.
- `/perfil` y `/configuracion` separados: hoy la Cuenta es una sola página. No hay sección "Mis complejos" ni "Ya no disponible".
- Sección de deudas y saldo de abonados en `/jugadores`: `/jugadores/deudas` solo redirige a Caja; el saldo jugador-complejo no existe.
- "Badge rojo por ban activo" y "ordena con ban activo primero" en el listado: no coincide con el código.
- Plan SEO de la ficha (streaming sin skeleton para bots, noindex por onboarding, bloque "Cómo se reserva acá"): no está implementado así.
- Looks anteriores del portal: "La Reserva" (rechazado 2026-10-20), "La Previa" (fases R1 a R6; R3 cerrada sin mergear, #456), rediseño F3 del 2026-10-14 y portal plano de dos temas (2026-11-08). Hoy manda el vidrio.
- Línea base de fricción del 2026-10-14 (6 pantallas, 5 toques, 70 textos de error): medición histórica, el flujo cambió y no se volvió a medir.
- Regla "ocultar la reseña si la reserva pasa de `completed` a `no_show`": no está hecha (ver "No decidido").

## No decidido

- Reservar antes de identificarse (elegir horario, nombre y contacto, verificar el email después): propuesta de la visión v2, no se hizo. Hoy hay que ingresar antes de enviar.
- Ocultar una reseña cuando el booking pasa de `completed` a `no_show`: `reviews` no tiene columna de visibilidad.
- Baja de cuenta (ARCO) con deuda: hoy el código permite borrar la cuenta; nunca se decidió por escrito si bloquear o permitir.
- Ideas del documento de nuevas features (2026-07-06): estadísticas del jugador en 3 capas, radar de horas muertas, hitos compartibles, wrapped anual, grupo del organizador. Solo "clientes dormidos" está hecho; el grupo del organizador se cubre en parte con "Armar el partido" de RIVAL. Las estadísticas con perfil y figura se pueden diseñar bajo las condiciones de RIVAL (solo partido oficial verificado, opt-in, lo negativo nunca público).
- Campo opcional "Link de Google Maps de tu complejo" en `/settings/perfil` y si la `description` se pide en el onboarding o se genera un texto base: preguntas SEO abiertas, no existen en el código.
- Secciones del mockup del portal plano (tira de logos, "Los dueños lo cuentan" con videos, banda verde): propuesta sin hacer.
- Resultado de la medición con un cliente real de la placa de turnos libres: no está en el código.
- Moderación de reseñas (reportar, ocultar, responder): diferida a v1.5.
- Residuo del push web en la base: `push_subscriptions` / `push_send_log` y las columnas `notify_push` siguen, sin uso; tarea técnica aparte (expand & contract).
