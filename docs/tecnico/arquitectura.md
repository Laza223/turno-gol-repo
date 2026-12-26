---
tema: Arquitectura técnica
verificado: 2026-12-26
codigo:
  - package.json
  - pnpm-workspace.yaml
  - eslint.config.mjs
  - middleware.ts
  - vercel.json
  - railway.toml
  - Dockerfile.worker
  - src/app
  - src/modules
  - src/server
  - src/shared/db
  - src/shared/cache
  - src/shared/api-error.ts
  - src/shared/types/action-result.ts
  - src/shared/jobs/run-workers.ts
  - src/components/ui/submit-button.tsx
  - src/shared/mobile-api
  - mobile/
  - src/modules/tenants/tenant.utils.ts
---
# Arquitectura técnica

> Fuente de verdad sobre la arquitectura técnica de TurnoGol. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

TurnoGol es una sola aplicación web (un "monolito" ordenado en módulos) más un proceso aparte que corre las tareas en segundo plano. Cada complejo de fútbol es un "tenant": sus datos están aislados de los demás. Acá está el stack, cómo se organiza el código y las reglas de construcción que evitan errores que ya pasaron.

## Cómo funciona hoy

### Procesos y servicios
- Dos procesos: la **web** (Next.js en Vercel, efímera) y los **workers** de pg-boss (proceso Node standalone en Railway, `pnpm jobs:start`, arranca en `src/shared/jobs/run-workers.ts`; ver `Dockerfile.worker` y `railway.toml`).
- Servicios de apoyo: MercadoPago (única pasarela), Resend (mail), Cloudflare R2 (imágenes), Upstash (rate limit y caché de 30 s de la búsqueda de disponibilidad), Sentry (errores). Base en Supabase Pro.
- El cobro va detrás de una interfaz de gateway (src/modules/billing/billing.gateway.ts) con una única implementación, la de MercadoPago. Otra pasarela sería un segundo provider; hoy no existe.

### Stack vigente (2026-12-26)
- Next.js 16.5.3 (App Router, Turbopack), React 19.3.1, TypeScript strict.
- PostgreSQL 17 vía Supabase (Auth + Realtime), Drizzle ORM 0.45, Zod 4.6, pg-boss 12, shadcn/ui + Tailwind CSS v4, Vitest + Playwright + Storybook (package.json, supabase/config.toml).
- React y react-dom se fijan una sola vez por catálogo en `pnpm-workspace.yaml`; `package.json` y los overrides usan `catalog:`.
- Dos TypeScript a propósito: `typescript` es un alias a TS 6.0.2 (la API programática que usan Next, typescript-eslint y knip) y `@typescript/native` es TS 7.1.2 (el `tsc` nativo de `pnpm typecheck`). Se unifican cuando Next, typescript-eslint y knip soporten la API de TS 7. `next build` hace su propia fase de tipos con TS 6.
- No hay Zustand ni store global de cliente: la UI se actualiza con Server Components, Server Actions, `revalidatePath`, `router.refresh`, updates optimistas y `useActionState`/`useFormStatus`.

### Organización del código
- La lógica de negocio no vive en el App Router. `src/modules/*` son slices de dominio (hoy 33 carpetas) con `*.service.ts`, `*.schema.ts` (Zod), `*.types.ts` y `*.errors.ts`. No hay `.routes.ts`.
- `src/app/*` es presentación y ruteo; las Server Actions van co-locadas en `actions.ts` con sufijo `Action` (guard, después service). Hay más de 200 funciones `*Action`.
- `src/shared/` es infraestructura (db, jobs, time, security, observability, rate-limit); `src/lib/` son adapters de terceros; `src/server/` es el composition root del runtime web (`with-auth`, `with-player`, `with-role`, `with-tenant`) y puede importar dominio.
- Reglas de importación: un módulo importa de `shared` o del `.service.ts` de otro módulo; ningún módulo importa de `app`; `@/shared` no puede importar `@/modules` (regla ESLint `turnogol/capas-shared`, con `src/shared/jobs` exento a propósito) (eslint.config.mjs).
- Una única violación conocida: `src/shared/db/audit.ts` hace un import dinámico de `@/modules/auth/auth.middleware` (ESLint no lo ve, Oxlint sí; tapada con `oxlint-disable-next-line` y registrada acá; el comentario del código remite a `docs/tecnico/base-de-datos.md`). Se resuelve moviendo `resolveImpersonationOverride` a `@/server`; sin urgencia.
- Constantes y listas puras que usa un componente de presentación no viven en un módulo que importe `drizzle-orm` o el cliente de DB: arrastra Postgres al browser ("Buffer is not defined"). Por eso `TENANT_STATUSES` está en `billing.types.ts`.
- Route groups reales de `src/app`: `(admin)`, `(auth)`, `(business)`, `(experiencia)`, `(lanzamientos)`, `(player)`, `(public)`, `(seller)`, `(super-admin)`. No van en la URL: `/admin/...` da 404.
- La app nativa del jugador (`mobile/`, Expo, en construcción) es un proyecto aparte con su propio lockfile; no se importa desde `src/`. Le habla a la web por `/api/mobile/v1` (ver `docs/producto/app-jugador.md`).

### Tenant y URLs
- Un tenant es un complejo con su configuración, canchas, clientes y datos aislados. Su `slug` es único y forma la URL `turnogol.app/{slug}`. No hay subdominios: el portal público se sirve por `/[slug]` y el staff se identifica por el claim `tenant_id` del JWT.
- Las fichas viven en la raíz, así que **toda ruta nueva de marketing se suma a `RESERVED_SLUGS` antes de crearse** (src/modules/tenants/tenant.utils.ts), y antes de reservar un slug se confirma con un SELECT de solo lectura que ningún tenant lo use.
- El gate de existencia está en `src/app/(public)/[slug]/layout.tsx` (`notFound()` si `getPublicTenant` no encuentra el slug). Se conserva ahí porque un `loading.tsx` (propio o de un ancestro) convierte `notFound()` en soft-404; un slug inexistente tiene que dar 404 real.
- La ficha pública `/[slug]` se renderiza en el servidor para SEO. Todo es Server Component por defecto; `'use client'` solo en lo interactivo.

### Server Actions y Route Handlers
- Las mutaciones de UI son Server Actions; las queries a DB van desde Server Components, Server Actions o los Route Handlers de abajo, bajo contexto de tenant o de jugador (las excepciones usan el pool de servicio, sin RLS: por ejemplo los webhooks y `/api/status`).
- Los Route Handlers (56 `route.ts` bajo `src/app/api`) cubren webhooks (MercadoPago y WhatsApp), `/api/public/*`, callbacks de auth, la API con token de la app (`/api/mobile/v1/*`, guards en `src/server/middleware/with-player-app.ts` y `with-public-app.ts`; identidad por `Authorization: Bearer`, sin cookies; es la única excepción a "las mutaciones son Server Actions") y unos pocos endpoints de lectura o integración: `GET /api/bookings`, `/api/billing/*`, `/api/reports/revenue`, `/api/mp/oauth-start` y callback, `/api/player/*`, `/api/admin/*`, `/api/integrations/setter/*` (secreto propio), `/api/whatsapp/connect/callback`, `/api/health`, `/api/status`, `/api/csp-report` y `/api/e2e/create-booking` (solo tests). El `middleware.ts` de la raíz hace anti-CSRF, rate-limit y request-id.
- Contrato de los Route Handlers: JSON, montos en centavos, snake_case. Errores como `{ error: { code, message, details? }, meta: { request_id } }` con `VALIDATION_ERROR` 400, `UNAUTHORIZED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` 409, `BUSINESS_RULE_VIOLATION` 422, `SERVICE_UNAVAILABLE` 503, `INTERNAL_ERROR` 500; `RATE_LIMITED` 429 sale del rate-limit (src/shared/api-error.ts). El éxito no lleva `meta.request_id`. La lista paginada de `GET /api/bookings` devuelve `{ data, pagination: { cursor, has_more, total_count } }` sin `meta`, con cursor en base64.
- Las Server Actions devuelven `ActionResult<TExtra>` (`({ success: true } & TExtra) | { success: false; error: string }`), de `@/shared/types/action-result`; no `{ success: boolean; error?: string }`.
- Una Server Action llega a un componente cliente como prop tipada (`import type`), nunca por import de valor: importar un módulo `'use server'` arrastra drizzle y `node:async_hooks` al bundle del browser y rompe Storybook. No hay wrapper `ActionForm`: el patrón es `useActionState` + action por prop + `SubmitButton` (src/components/ui/submit-button.tsx; deshabilita y pone `aria-busy` contra el doble submit).
- Nunca se exportan helpers de servidor desde un archivo `'use client'`: vitest pasa igual y revienta solo en runtime real.
- `z.coerce.number()` nunca va a pelo sobre un campo opcional de FormData (un input vacío llega como `''` y `Number('')` es 0). Patrón: `optionalCoordinate` en `tenant.schema.ts` con un refine "ambos o ninguno" y el CHECK equivalente en la base (`tenants_coordinates_both_or_neither`: latitud y longitud ambas NULL o ambas con valor; migración 083).
- Un `set*` después del `await` dentro de `startTransition(async () => ...)` ya no es parte de la transición (comportamiento de React 19, depende del framework). Las ramas que dejan el form abierto envuelven sus `set*` en `startTransition(() => ...)` del mismo hook; la rama con `router.refresh()` queda afuera.
- En Zod 4, `z.email()` valida antes que los transforms: el patrón es `z.string().trim().toLowerCase().pipe(z.email(...))`.

### Transacciones y efectos externos
- Una llamada a MercadoPago, Resend o R2 **nunca va adentro de una transacción SQL**. Patrón Saga: preparar en la tx, commitear, llamar afuera y registrar el resultado en una segunda tx. Tampoco se commitea una escritura local dando por hecho que el efecto externo salió bien.
- No se agrega `try/catch` a un middleware que compone dentro de `withTenantContext`/`withPlayerContext` (como `with-role.ts`): convierte un throw en valor resuelto y `db.transaction` hace COMMIT en vez de ROLLBACK. El catch solo es seguro en la capa que envuelve la llamada desde afuera, como `withTenant` (src/server/middleware/with-tenant.ts).

### Flags
- Coexisten a propósito dos sistemas: `plans.features` (entitlement declarativo por plan) y la tabla `feature_flags` (kill-switch operacional: fila con `tenant_id` NULL = default global, con `tenant_id` = override por complejo; por ejemplo `tournaments` y `saas_upgrade`).
- `system_admins` tiene RLS + FORCE, self-scoped (políticas de SELECT y UPDATE, sin política de INSERT); el bootstrap inserta por el pool worker BYPASSRLS.

### Cachés
- No hay caché in-memory a nivel de aplicación: plan, horarios y flags se leen por request.
- Cachés acotados y a propósito: `unstable_cache` de 5 min para ciudades, formatos y búsqueda por defecto de `/explorar`; la ficha pública y las páginas de torneos con `revalidate = 300` (ISR); un caché Upstash de 30 s para la búsqueda de disponibilidad cross-tenant (fail-open) (src/shared/cache/slots-cache.ts); y `Cache-Control` `s-maxage` en el borde para varios endpoints de `/api/public/*` y de lectura pública de la app (la disponibilidad pública, 30 s). Ni datos financieros ni auth se cachean.
- Para invalidar el listado público se usa `updateTag` (expira en el acto, solo desde Server Actions), no `revalidateTag`. Desde un Route Handler o worker se usa `revalidateTag(tag, 'max')` (src/shared/cache/public-listings.ts).

### Objetivos de performance (no garantías)
- FCP < 1,5 s, LCP < 2,5 s, TTI < 3,5 s, CLS < 0,1, bundle < 300 KB gzipped (panel admin < 250 KB), grilla < 500 ms, reserva < 2 s; imágenes WebP con lazy loading. Lighthouse CI mide una parte (lighthouserc.json, lighthouserc.public.json); no hay medición automática de latencias p95/p99.
- Principio de degradación (objetivo de diseño, no verificado rama por rama): ningún servicio externo debe detener el flujo core de reserva y cobro (el mail se encola, webhooks con backoff).

## Por qué

- **Drizzle sobre Prisma**: bundle mínimo, serverless sin engine binario, SQL raw para `SET LOCAL` y exclusion constraints, migraciones en SQL puro auditables. Sigue vigente.
- **Monolito modular** (2026-12-03): con una operación por segundo alcanza un solo proceso, y un monolito bien modularizado se puede extraer después.
- **Decisiones D1 a D16 del sistema (julio 2026)**, vigentes en el código: montos en centavos, timestamps UTC, UUID como PK, `canceled` con una L, RLS, un tenant = un complejo, jugador cross-tenant, `audit_logs` append-only (REVOKE de UPDATE/DELETE en `008_revokes.sql`), Server Actions para mutaciones de UI, `guest_name`/`guest_phone` para jugadores sin cuenta. El booking tipo `event` se eliminó y los eventos de staff se reintrodujeron como `spontaneous`.
- **Saga (2026-11-27)**: si la tx aborta después de la llamada externa, el reintento duplica el efecto (pasó un doble reembolso) y la conexión queda tomada durante la latencia de red; también pasó un alta de staff commiteada con el mail de invitación fallado.
- **Sin try/catch en wrappers de contexto (2026-09-02)**: un fix de mensajes de error se los agregó a los 4 wrappers y un revisor adversarial lo agarró antes de mergear.
- **Coordenadas en par (2026-09-07)**: un complejo sin punto marcado quedaba en latitud y longitud cero, a diez mil kilómetros del jugador.
- **`updateTag` (2026-08-29)**: el complejo que acaba de guardar su nombre o precio espera ver el cambio en la primera visita.
- **Gate en el layout de `[slug]` (2026-10-31)**: evitar soft-404.
- **Una verdad, muchas vistas (2026-08-01)**: los agregados (cobrado hoy, pendiente, ocupación) deben tener una fuente única que consuman todas las pantallas, porque ya se había roto una vez (caja y métricas agregaban distinto). Es un principio de diseño declarado; no se verificó en código que hoy se cumpla en todas las pantallas.

## Lo que ya no es así

- El stack del Plan de Sistema v1.0 (Next 14+, Prisma, NextAuth.js, Neon, Pusher, Cloudinary, Vercel Cron o QStash), el "Next.js 14" del README y el doc14 Tech Stack están superados desde 2026-11-27: el vigente es el de este doc (Next 16, Drizzle, Supabase Auth, R2, pg-boss, PostgreSQL 17 y no 15).
- La estrategia de caché Redis del Plan de Sistema (grilla 30 s, disponibilidad pública 60 s, datos del complejo 5 min, precios 10 min, penalización 5 min) nunca se implementó así: el único caché Redis es el de 30 s de búsqueda de disponibilidad.
- La app del jugador como PWA (doc5): el push web (PWA, service worker) se eliminó entero el 2026-12-01; el push queda solo para la app nativa.
- "Ningún Route Handler nuevo para mutaciones de UI" sin excepciones: desde el 2026-12-15 existe `/api/mobile/v1` para la app nativa.
- Los tres N+1 de la auditoría del 2026-08-29 (`chargeSplitPayment`, envío push por dispositivo, `getFirstBookingSlots` del onboarding) se dejaron sin arreglar por costo/beneficio; el del push desapareció con el push web.
- El contrato de API de doc15 (~69 endpoints; 147 reales al 2026-08-27) es histórico: manda `src/app/api`.
- Los conteos viejos de módulos (23 en doc11, 27 en CLAUDE.md) están desactualizados: hoy son 33.
- Las cuatro series de trabajo con etiquetas repetidas (B0-B16 de agosto, B0-B11/F0-F14 de mayo, D1-D8 de julio y D1-D8 de agosto) son historia de planificación sin contraparte en el código; identificar la serie antes de buscar un informe.

## No decidido

- Revisión de ADRs: una ADR no se edita, si la decisión cambia se crea una nueva que depreca la anterior. Se revisaría ADR-001 (aislamiento por RLS) con más de 2.000 tenants, un cliente enterprise con aislamiento contractual o regulación nueva, y ADR-007 (monolito) si el equipo supera 5 personas, un módulo necesita escalar solo o la app supera 100.000 líneas. Ninguna condición se dio; es una propuesta de criterio, no una decisión tomada.
