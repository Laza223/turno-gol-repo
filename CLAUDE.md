# CLAUDE.md

Guía para Claude Code en este repositorio. Acá va solo dominio: qué es, invariantes, vetos y advertencias. Los gotchas de cada zona viven en `.claude/rules/` y se cargan solos al tocar esos archivos. **Si algo aplica solo cuando tocás X, va a la rule de X, no acá.**

# TurnoGol

SaaS B2B de gestión para complejos de fútbol en Argentina (solo fútbol, nada multi-deporte). Monolito Next.js multi-tenant con aislamiento por RLS. **El repo es público**: commits y PRs sin nombres de clientes, precios especiales ni números de un cliente.

## Lo que un modelo suele errar acá

- **Pasarela de pago: solo MercadoPago. No hay Stripe** ni otra pasarela.
- **MercadoPago son DOS aplicaciones, una por circuito de plata.** **Suscripciones** cobra el plan SaaS con el token master del env (`MP_TURNOGOL_ACCESS_TOKEN`). **Checkout Pro** es el OAuth por complejo para las señas (`MP_CLIENT_ID` / `MP_CLIENT_SECRET`). Las dos notifican al mismo buzón y MP genera una clave de firma por aplicación: `webhook-auth.ts` valida contra `MP_WEBHOOK_SECRET` **y** `MP_WEBHOOK_SECRET_CHECKOUT`.
- **`canceled` (una L) en todo lo propio** (enums, columnas, estados): `booking_status` tiene `canceled_refunded` / `canceled_no_refund`; igual `abonado_status` y `payment_status`; columnas `canceled_reason`, `canceled_by`, `canceled_at`. **Excepción: los strings de la API de MercadoPago son `cancelled` (dos L)**: `mp-gateway.implementation.ts`, `mp-webhook.handler.ts`, `payment.service.ts`, `payment.types.ts`, `subscription-reconcile.service.ts`, `billing.service.ts`. No "corregirlos".
- **Montos en centavos de ARS, `integer`.** Nunca decimal ni float.
- **Migraciones: SQL a mano** en `src/shared/db/migrations/NNN_nombre.sql` (incluyen RLS, triggers y grants que drizzle-kit no genera), **copiado a mano e idéntico** a `supabase/migrations/20260424<NNN en 6 dígitos>_nombre.sql`; `pnpm supabase:reset` lo aplica en local. Nunca modificar una existente. `db:push`, `db:sync-supabase` y `db:migrate` están **DENEGADOS** (`.claude/settings.json`); ojo con el nombre: **`pnpm db:migrate` ejecuta `drizzle-kit push`**. Al mergear a `main`, un cambio en `supabase/migrations/` se aplica solo a producción.
- **TurnoGol NO reembolsa por API.** El scope `payments:refunds` solo funcionó con la cuenta dueña de las dos apps; con la cuenta de cualquier cliente real devuelve 403. La devolución la hace el complejo y el sistema solo la registra y la lista en `/caja/cuentas`. No perseguir el token con permiso. Detalle: `docs/producto/sena-y-pagos-online.md`.

## Invariantes globales

- **Timestamps UTC en DB**, conversión a ART solo en el frontend. **UUIDs como PK**. TypeScript strict, nunca `any` (`unknown` + type guard).
- **El día nunca se deriva en UTC**: `new Date().toISOString().slice(0,10)` devuelve mañana entre las 21:00 y medianoche ART. Usar `artTodayStr()` (`@/shared/dates/art`), `artDateOf` (`@/shared/time/art-date`) u `operatingDateOf` (`@/shared/time/operating-day`). Lo bloquea ESLint.
- **Día operativo** (`tenants.closes_next_day`): en complejos que cierran pasada la medianoche, `bookings.date` es el día operativo, no el calendario; el slot 23:00→00:00 se guarda con `time_end='24:00'`. Usar los helpers de `src/shared/time/operating-day.ts`, nunca reimplementar esa aritmética: un `close <= open` calculado a mano da una ventana vacía y **descarta el día entero sin ningún error** (antes de escribir una ventana horaria, `effectiveCloseMins`). Las franjas de precio también se etiquetan por día operativo.
- **Instantes físicos**: `bookings.starts_at` / `ends_at` (TIMESTAMPTZ) son la única fuente para lógica ("ya pasó / falta X"); `date` + `time_start` / `time_end` son día operativo y display.
- **Turno de 60 min fijo** (`SLOT_DURATION_MINUTES`, `src/shared/constants.ts`) para la reserva online y la reprogramación (`assertSlotDuration`). Excepción del staff: desde la grilla se agenda un evento de N horas enteras (`type='spontaneous'`, `assertWholeHours`) con precio = suma de cada hora, editable o 0; un `block` nunca carga plata. Precios por cancha: JSONB con puntos de corte horarios, un precio por franja (no hay precio por duración).
- Mutaciones de UI = **Server Actions**. Route Handlers: webhooks (MP y WhatsApp), `/api/public/*`, auth callbacks y unos pocos de lectura o integración que ya existen (`/api/billing/*`, OAuth de MP, `/api/player/*`, `/api/admin/*`, health/status); no sumar mutaciones de UI nuevas por ahí. Excepciones decididas: `/api/mobile/v1`, la API con token de la app nativa (2026-12-15, en construcción), y `/api/integrations/setter`, la puerta con secreto propio de un servicio nuestro que arma borradores (2026-12-26). Queries a DB desde Server Components, Server Actions o esos handlers, siempre bajo contexto de tenant.
- Contexto de tenant con **`SET LOCAL`, nunca `SET` sin `LOCAL`**. Nunca hardcodear credenciales, tokens ni URLs de producción.

## Comandos y Definition of Done

**Antes de dar por terminado un cambio**, los cuatro del required check *Lint & Types*:

```bash
pnpm format:check   # NO `pnpm format`: ese reescribe, este falla
pnpm lint           # Oxlint + ESLint recortado sobre src/, tests/ y scripts/ (completo: `pnpm lint:eslint`)
pnpm typecheck
pnpm knip           # un export usado solo en su propio archivo voltea el job
```

- Solo pnpm (nunca npm ni npx).
- `pnpm dev` (localhost:3000) · `pnpm test` / `test:integration` / `test:isolation` / `test:e2e` — entorno y gotchas: skill `protocolo-testing`. Integración sin las variables de entorno **trunca la base local**.
- `pnpm supabase:start|stop|reset` (DB `:54322`, API `:54331`, Inbucket `:54324`) · `pnpm jobs:start` (workers) · `pnpm db:studio`
- `pnpm sentry:issues [24h|14d|todo]` — errores de prod. Necesita `SENTRY_READ_TOKEN` con scope `event:read` (el `SENTRY_AUTH_TOKEN` del build devuelve 403).
- CI: `e2e-tests` (solo `@critical` en chromium) y `visual-regression` corren en cada PR y en `main`. Si un cambio de pantalla es a propósito, la regresión visual se pone roja: regenerar las fotos sobre la rama y mirarlas ([`VISUAL_REGRESSION.md`](docs/testing/VISUAL_REGRESSION.md)). `main` exige seis checks para mergear ([`CONTRIBUTING.md`](CONTRIBUTING.md) §3): **nunca `--admin` ni saltearlos sin OK del dueño**. Es el único freno: producción (web, worker y migraciones) sale al mergear sin esperar al CI de `main`.

## Stack

- Next.js 16 (App Router, Turbopack) + React 19 + TypeScript strict
- PostgreSQL vía Supabase (Auth + Realtime) · Drizzle ORM · Zod 4 · pg-boss
- shadcn/ui + Tailwind CSS v4 · Vitest + Playwright + Storybook
- **Imágenes: Cloudflare R2** (`src/shared/storage/r2.ts`), no Supabase Storage
- Resend (email transaccional). **Sin push web** desde el 2026-12-01 (ver Vetos).
- **WhatsApp: el bot con IA del complejo** (extra pago, coexistencia vía Kapso, OpenAI `gpt-6.2-sol` en `whatsapp-bot.agent.ts`; flag `whatsapp_bot`) **y los avisos de TurnoGol al complejo** desde el número propio de TurnoGol (en construcción: `docs/producto/avisos.md`). Sin mensajes masivos ni recordatorios al jugador. El bot habla como una persona del complejo (nunca dice que es asistente virtual, bot o IA) y en `trial_expired` se calla. Detalle: `docs/producto/bot-whatsapp.md`

## Arquitectura

Feature-modules + shared por capas. **La lógica de negocio no vive en el App Router.**

- `src/modules/*` — slices de dominio, cada uno con `*.service.ts` / `*.schema.ts` (Zod) / `*.types.ts` / `*.errors.ts`.
- `src/app/*` — presentación y ruteo. Route groups: `(admin)` (rutas en español: `grilla`, `caja`, `jugadores`…), `(player)`, `(public)`, `(auth)`, `(business)`, `(experiencia)`, `(lanzamientos)`, `(seller)`, `(super-admin)`. Los route groups no van en la URL. Server Actions co-locadas en `actions.ts` con sufijo `Action`: guard → service.
- `src/shared/` — infraestructura (`db/`, `jobs/`, `time/`, `security/`, `observability/`, `rate-limit/`). `src/lib/` — adapters de terceros. `src/components/`, `src/hooks/` — UI.
- `mobile/` — app nativa del jugador (Expo), en construcción. Proyecto aparte con su propio lockfile: se trabaja parado ahí y no se importa desde `src/`. Detalle: `docs/producto/app-jugador.md`.
- `src/server/` — composition root del runtime web (`with-auth`, `with-player`, `with-role`, `with-tenant`). Importa dominio a propósito; está al lado de `app`. Por eso `@/shared` no puede importar `@/modules` (regla `turnogol/capas-shared`) pero `@/server` sí.

**Aislamiento: `src/shared/db/client.ts`.** `getDb()` = rol `turnogol_app`, con RLS; `getWorkerDb()` = BYPASSRLS (`turnogol_worker`) para barridos cross-tenant. Contexto: `withTenantContext` / `withPlayerContext` / `withSystemAdminContext`.
Request de staff: `withTenant()` → `extractAuthUser` → `getStaffRole()` relee el rol de `tenant_staff_members` (**el claim `role` del JWT nunca se confía**) → `withTenantContext` → queries bajo RLS.

**Guards.** `src/modules/staff/guards.ts`: `requireAdminStaff()` (pages), `requireOperatorStaff()` / `requireAdminStaffAction()` (Server Actions). `src/modules/auth/system-admin.guards.ts`: triple check (claim del JWT + fila en `system_admins` + `SYSTEM_ADMIN_EMAILS`). `middleware.ts` (edge): anti-CSRF, rate-limit y request-id.

**Jobs.** Proceso aparte: `src/shared/jobs/run-workers.ts` (`Dockerfile.worker` / `railway.toml`). Workers en `src/shared/jobs/workers/`; colas en `definitions.ts` / `queue-names.ts`; pg-boss 12 en el schema `pgboss_v12`, `retryLimit: 0` por defecto (el reintento es el próximo tick); las excepciones están en `definitions.ts`.

## Multi-tenancy

- Qué tabla vive bajo qué régimen: `.claude/rules/tablas-y-rls.md`. Cómo setear contexto y checklist de tabla nueva: `.claude/rules/rls-multi-tenant.md`.
- Players son cross-tenant. El JWT del admin tiene `tenant_id`; el del jugador, `player_id` sin `tenant_id`.
- `tenants.mp_access_token` / `mp_refresh_token` van cifrados y `tenants` es global y sin RLS: **el cifrado es la única barrera**. Jamás loguearlos ni devolverlos.
- Super Admin (`/super-admin/*`) ve todos los tenants y puede impersonar (cookie HMAC `tg_sa_impersonate`, TTL 1 h).

## Dominio

- `tenant_status` (11 valores): trialing, active, past_due, suspended, blocked, canceled, churned, deleted, free, trial_expired, draft. `free` es un residuo del enum: el plan gratis ya no existe y `isExpiredStatus` lo trata como `trial_expired`. `blocked`, `churned` y `deleted` son heredados: nada nuevo cae ahí solo. `draft` es el complejo armado por TurnoGol antes de entregarlo (sin dueño ni suscripción; invisible para todos). `subscription_status` tiene 9 (sin `deleted` ni `draft`). `player_status`: active, banned (ban global), anonymized (ARCO, Ley 25.326); los bans por complejo van en `tenant_player_bans`. `court_status`: `online` | `offline`.
- **`staff_role` tiene 2 roles**: `admin` (dueño) y `manager` (Encargado: Hoy, Grilla, Agenda, Caja y Clientes; no entra a Ajustes, Equipo, Canchas ni Reportes, `/analiticas`).
- **Ciclo de vida del complejo** (`src/modules/billing/lifecycle.service.ts`, `src/modules/tenants/tenant.lifecycle.ts`): la prueba de 30 días vence a `trial_expired`. Pago rechazado: `past_due` (7 días de gracia con acceso completo) → `suspended` (panel solo lectura) → a los 14 días `trial_expired`. Baja voluntaria: `canceled` con acceso hasta `current_period_end` y después `trial_expired` (la ficha queda sin horarios desde ese instante, sin esperar al barrido: `publicTenantStatus`). También se puede en la prueba, si ya autorizó el débito: sigue hasta que termina, y si vuelve antes sin haber pagado nunca, el primer cobro sale al terminarla. Sin acceso por delante (prueba vencida o mora) pasa directo a `trial_expired`. Nunca a `blocked`/`churned`/`deleted`. Detalle: `docs/producto/plan-y-suscripcion.md`.
- Auth: staff con email + password (el dueño también puede crear la cuenta con Google); jugador sin contraseña (Magic Link o Google); SuperAdmin por `seed:system-admin` + allowlist (MFA TOTP todavía no se exige).
- Seña: opcional por complejo (`settings.requires_deposit` + `settings.deposit_percentage`, default 30). Sin modo garantía. Anticipación: `settings.booking_advance_days`, default 6.
- **Cancelación tardía (solo sin seña)**: `settings.late_cancel_hours` (0 = apagado, default). En 60 días: 1ª aviso, 2ª 7 días y 3ª+ 30 días sin reservar online (`tenant_player_bans`). Es otro mecanismo que las ausencias (2 faltas en 90 días = 14 días).
- **Caja y cantina**: caja usa su propio cutoff de día operativo; son 2 destinos (Cuentas y Productos; vender es de Hoy). `DaySummary` tiene dos desgloses por método.

## Modelo comercial y precios (decisiones 2026-11-23 y 2026-11-27)

Detalle: `docs/producto/plan-y-suscripcion.md`. Fuente de los importes: `src/modules/billing/pricing.ts`. Precios especiales y estrategia comercial: repo privado `turnogol-negocio`.

- **Sin freemium: prueba de 30 días y después se paga.** `TRIAL_DAYS = 30` (`src/shared/constants.ts`); al vencer, el complejo pasa a **`trial_expired`**. `free` es solo un valor del enum y un alias en `isExpiredStatus`; sacarlo se decide aparte.
- **Fin de prueba (`trial_expired`, ya construido)**: ficha pública sin horarios y panel en solo lectura, salvo operar reservas ya confirmadas; bot mudo; al final del buscador. El soporte puede extender la prueba y eso lo vuelve a `trialing`.
- **Precio del plan: por cantidad exacta de canchas**, decreciente por cancha, 1 a 7, 20% anual prepago, 8+ cotización (catálogo `turnogol-por-cantidad`, activo según `/precios` al 2026-12-13; qué fila está activa en la base no se ve desde el repo). Las suscripciones viejas conservan su catálogo lineal (10% anual). El monto sale de `tenant_subscriptions.billed_courts`, nunca del conteo actual de canchas, y no se prorratea. No hay techo de canchas por plan.
- **Cambio de precio a clientes existentes: manual** (Superadmin, "Aplicar tarifa de lista"); no hay aviso automático de 30 días.
- **Bot de WhatsApp: $75.000 por mes fijo por complejo** (decisión 2026-12-18), sin importar las canchas (provisorio, se están evaluando costos). `PLUS_LIST_MONTHLY_CENTS` en `pricing.ts`. Un precio especial por complejo pisa la lista (`plus_price_per_court_cents`: el nombre de la columna quedó viejo, guarda el monto mensual). **Se ofrece a todos los complejos** (decisión 2026-12-26); lo prende TurnoGol desde Superadmin.
- **Copy** (decisión 2026-12-19): la prueba se comunica directa, "Probalo 30 días gratis" o "30 días gratis", sin aclarar tarjetas ni métodos de pago ni cómo salirse. Prohibidas en textos de venta y sin reemplazo: "sin tarjeta", "no te pedimos tarjeta", "no te pedimos ningún dato de pago", "sin permanencia", "sin compromiso", "sin contratos", "cancelás cuando querés" y "lo dejás cuando quieras". Nunca "fútbol 5, 7 y 11": sirve de fútbol 4 a fútbol 11. Contra ATC no se usa "más barato" ni "sale menos" como argumento general.
- Cualquier cambio de precio, seña por defecto o lifecycle necesita decisión escrita del dueño.

## Vetos de producto (no reproponer)

Decisiones tomadas que un modelo tendería a re-proponer. Se cambian solo con decisión escrita del dueño. Sin feature freeze desde el 2026-10-22.

- **RIVAL** es el lado jugador de TurnoGol, no solo "buscar rival" (decisión del 2026-10-29; detalle en `docs/producto/rival.md`; flag global `rival`: hoy existen v1 y Fase 1 parcial, todavía no hay tablas públicas, media, perfil público, push ni texto de IA). Contacto por link `wa.me` solo tras aceptar (única excepción: los avisos que publica el complejo desde un turno, `docs/producto/reservas-y-grilla.md`). Se pueden diseñar tablas, media, figura, perfil público y push, cada uno con su condición (solo partido oficial verificado, opt-in, lo negativo nunca público). Vetados: texto libre sobre personas, notas entre personas, escrache, karma canjeable, plata entre jugadores, feed, chat y geolocalización. Las tablas viejas de partidos abiertos no se resucitan.
- **Nunca texto libre sobre personas** (Ley 25.326). Etiquetas: enum cerrado de 5 (`src/modules/relationships/player-tags.ts`); `abonados.notes` se eliminó por esto. Una sexta etiqueta es aditiva; texto libre se reabre con el dueño. Únicas excepciones, todas de RIVAL: nombre de club (moderado), nombre propio de un Fijo (privado y filtrado), apodo propio y nombre de invitado de la Fase 1 (con CHECK y retención).
- **Abonados: sin saldo a favor ni deuda.** Desde la decisión del 2026-11-27 (migr. 121) existen acuerdos mensuales y packs para escuelitas y grupos (`abonados.billing_mode` = `per_session|monthly|pack`, `agreed_amount`, tabla `booking_settlements`). Lo que sigue vetado es un saldo a favor del abonado y cualquier deuda.
- **No-show no es deuda**: `player_tenant_relationships.balance` no existe. Es softban por reincidencia vía `tenant_player_bans` (`handleNoShow` → `applyNoShowStrike`); no inventar otro gate.
- **`/jugadores` no tiene tabla de contactos, a propósito**: el contacto se deriva de abonados con `player_id NULL`. Sin cuenta no hay etiquetas. Vinculación siempre manual, sin softbans retroactivos. Fuera: invitados de `guest_name` y deudores de `canteen_tabs`.
- **Caja/Cantina**: catálogo en tablas, no volver a `tenants.settings`. Cierres legacy con `expected_cash NULL`: nunca reinterpretarlos.
- **Torneos**: detrás del flag `tournaments` (global `false`), chequeado en páginas y en cada Server Action. Todo lo que ocupa cancha es una fila en `bookings`.
- **No hay billetera virtual del jugador**: los reembolsos se resuelven entre jugador y complejo.
- **Recordatorio de turno al jugador: no es una función de la web a promover ni ampliar** (2026-11-27). Va en la app oficial (`docs/producto/app-jugador.md`, en construcción). No hay worker de recordatorios.
- **Push solo con app nativa** (2026-12-01, `docs/producto/avisos.md`): el push web (PWA) se eliminó entero, para staff y jugador, porque nunca anduvo de forma confiable. No reintroducir service worker, VAPID ni carteles de permiso; no prometer notificaciones push en textos. Los avisos al complejo van por mail y por WhatsApp desde el número de TurnoGol. Quedan tablas de push sin escritores (`push_subscriptions`, `player_push_subscriptions`, `push_send_log`, `player_reminder_sends`): residuo a retirar con expand & contract, no "revivirlas".
- **El jugador no tiene Realtime** (polling/refresh): Realtime es solo para la grilla admin.
- **Horario silencioso de los avisos al staff: decidido, no construido** (2026-12-13, "según el aviso"): lo que es plata (pago tardío, MP desconectado) sale al instante; lo que puede esperar (reserva nueva) va con `startAfter` a las 08:00 (`src/modules/notifications/quiet-hours.ts`). Hoy todos los mails al staff salen en el momento y ese módulo solo lo usa RIVAL. No afirmar que ya se cumple.
- **Facturación AFIP fuera de scope v1**. Consentimiento = `players.agreed_to_terms_at` + `audit_logs`; **no existe `consent_records`**. Solo mayores de 18. Detalle: `docs/legal/privacidad.md`.

## Producción

- Hay complejos reales usando la app. **Lo que llega a prod: avisar el efecto sobre ellos y esperar el OK del dueño.**
- Migraciones se aplican solas al mergear a `main` (ver arriba). Un `DROP COLUMN` en el mismo release que el código rompe la ventana de deploy: expand & contract (`docs/guias/migraciones.md`).
- **Sin PITR**: Supabase hace un backup diario y se puede perder hasta 24 h de datos; no asumir restauración al minuto.
- Operación y credenciales: `docs/guias/`.

## UX y texto

Tan simple que un niño lo entienda (regla del dueño). Portal jugador: cero fricción, tipo ecommerce, **mobile primero (390px)**. Admin: denso pero obvio. [`DESIGN.md`](DESIGN.md) es la única autoridad de diseño; [`PRODUCT.md`](PRODUCT.md) el contexto de producto. El panel se refina, no se rediseña; un "mejor diseño" acá es menos pasos y menos cosas en pantalla. Portal de vidrio en claro y oscuro (`docs/producto/diseno-y-textos.md`). Nada de configurabilidad "por las dudas".

**Texto visible**: usar la skill `turnogol-copy` si está disponible. Antes de redactar, verificar quién lo lee, en qué estado aparece y qué hace el botón; leer título, descripción y botón juntos. Voz de empresa ("Escribinos"), rioplatense, sin jerga interna. Marketing agresivo sí; datos inflados o cupos falsos, nunca.

## Documentación (fuente de verdad)

- **Orden de autoridad**: el código manda sobre cómo funciona hoy; las decisiones vigentes están en el doc de cada tema. Si un doc contradice al código, el doc está mal: corregilo en el mismo PR.
- Mapa: `docs/README.md`. Un doc por tema en `docs/producto/` y `docs/tecnico/`, más `docs/legal/privacidad.md` y `docs/guias/` (runbook, migraciones, manual del dueño). Registro de decisiones: `docs/decisiones.md`.
- **Negocio va aparte**: modelo comercial, precios especiales, clientes, ventas, marketing y competencia viven en el repo privado `turnogol-negocio` (clonado al lado de este, en `../turnogol-negocio`; copia en GitHub: `Laza223/turnogol-negocio`). Ahí también: decisión y pantallas de TurnoGol Cam (`cam/`), audios y videos de la experiencia de venta (`experiencia/`) y guiones (`guias/`). Un doc con precios o clientes va ahí, no en este repo.
- **Al cambiar comportamiento o tomar una decisión**, actualizá en el mismo PR el doc del tema (su frontmatter `codigo:` dice qué carpetas cubre) y agregá una línea a `docs/decisiones.md`. Lo que deja de valer pasa a "Lo que ya no es así" del mismo doc; no se crean docs paralelos. `pnpm docs:check` falla si un doc de tema cita un archivo que no existe (job `Docs` del CI, no obligatorio).
- `DESIGN.md` es la única autoridad de diseño; `PRODUCT.md`, el contexto de producto.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
