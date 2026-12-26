# TurnoGol — Archivo maestro de Happy Paths (TG-HP)

> **Qué es esto.** Catálogo exhaustivo de los caminos felices de TurnoGol, redactado para que un **agente orquestador** lo delegue a **sub-agentes con navegador** que ejecuten cada flujo de forma autónoma y verifiquen contra la UI + la DB. Cada caso está anclado al código real con citas `path:línea`; nada inventado.
>
> **Generado.** 2026-07-15, por fan-out de 5 agentes contra el código en `main` (working tree local). 64 casos: 10 público + 13 jugador + 28 admin + 13 super-admin.
>
> **Estado (2026-12-13).** Es un catálogo de casos para delegar a agentes, no una suite verde. Tiene 65 casos (`## TG-HP-NNN`); el "64" de abajo es el conteo original. Dos avisos: (1) TurnoGol **no reembolsa por API**: la devolución de una seña la hace el complejo y el sistema solo la registra. (2) Los hallazgos y las salvedades de abajo se corrigieron el 2026-12-13 donde el código cambió.
>
> **Repaso 2026-12-26.** Se corrigieron contra el código rutas, botones, textos y reglas. Los ids no se renumeran: un caso de algo que ya no existe queda marcado **Retirado**. Los `path:línea` de las evidencias son de cuando se redactó cada caso y en gran parte se corrieron: usalos como pista del archivo, no del renglón. Algunos specs de `tests/e2e/qa-happy-paths/` quedaron atrás de la UI.
>
> **Fuente de verdad.** El código. Donde un doc del repo (CLAUDE.md, `docs/producto/*`, `docs/tecnico/*`) contradice al código, manda el código; las divergencias detectadas están en §Hallazgos.

---

## Cómo consumir este archivo (para el orquestador)

1. Cada caso `TG-HP-###` es independiente y trae sus **Prerrequisitos** (estado de DB/sesión + fixture). Prepará ese estado antes de correr el flujo — varios casos incluyen el `SQL` exacto de preparación.
2. **No tipear contraseñas.** Las sesiones se mintean por cookie con `buildStorageState(email)` (`tests/e2e/_helpers/auth-state.ts`), igual que el harness E2E. El jugador es passwordless (magic link).
3. Ejecutá el **Flujo de navegación** paso a paso. Validá las 3 capas: **Comportamiento de componentes** (loading / anti-doble-submit / toast), **Validación de datos** (DB + Action/endpoint + externos), y **UI sin reload**.
4. Reportá ✅/❌ por caso con evidencia (page-text + fila DB por SQL). Un flujo que "renderiza sin error" NO es un ✅ hasta que la fila de DB esperada exista con el estado exacto.

### Esquema de cada caso
`ID` · `Rol` · `Nombre` · `Prerrequisitos` · `Flujo de navegación (UI steps)` · `Comportamiento de componentes` (skeleton/spinner · botón que se deshabilita anti-doble-submit · toast con texto real) · `Validación de datos` (DB · Action/endpoint → 200/201 · externos: R2/Resend/MP · UI-sin-reload) · `Evidencia (path:línea)`.

> **Estado de cliente:** TurnoGol **no usa Zustand** ni store global. La UI se actualiza por `revalidatePath`/`router.refresh`/optimistic (Server Components + Server Actions + `useActionState`/`useFormStatus`). Las asserts de "estado local" verifican eso, no un store.

---

## Entorno y modos

- **Base local:** `http://localhost:3000`. Supabase local en `:54322` (DB) / auth API local. Emails a **Inbucket** `http://127.0.0.1:54324`.
- **Modo pago DEFAULT = MP mock** (`MP_MOCK_MODE=1`, `NEXT_PUBLIC_E2E=1`): el checkout de reserva redirige a `/mock-mp/checkout` con botones aprobado/rechazado/cancelar; el webhook se procesa inline. Cubre TODO el funnel de reserva con seña sin plata ni túnel.
- **Casos `[REQUIERE MP REAL]`** (OAuth del complejo y preapproval SaaS de billing; un refund contra sandbox ya no aplica porque TurnoGol no reembolsa por API): necesitan MP real sandbox = OAuth + túnel `ngrok` + 2 test users MP. Van marcados; son un prerequisito aparte, no bloquean el resto.
- **Uploads R2** (`TG-HP-204/205/206`): exigen las 5 vars `R2_*` en `.env.local`. Sin ellas, la Server Action responde `"Storage no configurado"` (`isR2Configured()` false) — ese rechazo es el gate a superar en dev sin R2.
- **Super-admin** (`TG-HP-3xx`): el seed E2E **no** crea super-admin. Setup: `pnpm seed:system-admin <email>` + `SYSTEM_ADMIN_EMAILS=<email>` + `IMPERSONATION_COOKIE_SECRET` (≥16). Ver salvedad del seed en §Hallazgos #6.

### Fixtures canónicos del seed (`scripts/seed-e2e.ts`) — usar como mock data
| Recurso | Valor | Notas |
|---|---|---|
| Tenant **Demo** | id `00000000-0000-4000-8000-000000000001`, slug `e2e-complejo-demo` | `requires_deposit:false` → la reserva online **confirma al instante** sin MP. Cancha `...010` ("Cancha E2E 1"). El seed le inserta una suscripción del plan `complejo` (período de 30 días). |
| Tenant **Seña** | id `...030`, slug `e2e-complejo-sena` | `requires_deposit:true` 50%, `mp_access_token='mock-mp-token'`. Cancha `...031`. **Sin staff** → dispara el skip de `recordDepositCashFlow`. |
| Admin | `e2e-admin@turnogol.test` (staff `...003`, tenant Demo) | rol `admin`. |
| Admin 2 | `e2e-admin-2@turnogol.test` (staff `...007`) | mismo tenant Demo (realtime / aislamiento). |
| Manager | `e2e-manager@turnogol.test` (staff `...009`, auth `...008`) | rol `manager` (Encargado), mismo tenant Demo. |
| Fresh admin | `e2e-admin-fresh@turnogol.test` (staff `...005`) | **0 tenants** → entra al wizard de onboarding. |
| Jugador | `e2e-player@turnogol.test` (player `...020`) | passwordless; ligado a Demo + Seña. |
| Password staff | `e2e-Test-Password-123` | backdoor no-prod; **no tipear**, usar cookie mint. |

---

## Premisas de template corregidas contra el código

El pedido original traía supuestos de arquitectura genérica. Verificados uno por uno:

| Premisa | Realidad en código |
|---|---|
| Storage = Cloudflare R2 | **Correcta.** `src/shared/storage/r2.ts` (AWS S3 SDK → endpoint R2). Supabase no guarda imágenes. |
| Avatar de jugador subible | **Solo con RIVAL.** La Cuenta (`/configuracion`) tiene "Foto de Rival" (`PlayerPhotoField`) con el flag `rival` prendido y storage configurado; sin eso no hay foto. |
| Estado cliente = Zustand | **Falsa.** RSC + Server Actions + `useActionState`/`useFormStatus`. |
| Multi-tenant por subdominios | **Falsa.** Portal público por `/[slug]` + claim JWT `tenant_id` para staff. Cero código de subdominio. |
| Jugador con registro/login tradicional | **Falsa.** Jugador = Magic Link passwordless; alta al reservar (LoginGate). `/register` es para dueños (staff email+password). |
| Superadmin crea complejos | **Sí arma borradores** (`/super-admin/tenants/nuevo`, estado `draft`) para entregarlos. Además: forzar estado, reactivar, extender la prueba, canchas facturadas y tarifa, cancelar la suscripción, reset de contraseña e impersonar. |

---

## Hallazgos detectados al redactar (para decisión de Lazar — NO se tocó código)

Findings de producto/entorno que aparecieron mientras se anclaba cada caso al código. No son bugs introducidos; son estado real del repo.

| # | Sev | Hallazgo | Evidencia | Impacto en QA |
|---|---|---|---|---|
| 1 | ✅ | **RESUELTO 2026-09-19 — Métricas es solo del dueño.** Se decidió cerrar también la página: `/analiticas` es `requireAdminStaff()` y `GET /api/admin/metrics` / `GET /api/reports/revenue` son `withTenant(..., { roles: ['admin'] })`. El manager ya no llega al banner de error: rebota a `/dashboard`. | `src/app/(admin)/analiticas/page.tsx:55`, `src/app/api/admin/metrics/route.ts:18-27` | TG-HP-220/221 corren solo con admin. |
| 2 | ✅ | **RESUELTO.** La cantina vive en tablas (`canteen_products`, con `stock` y `min_stock`) y la venta descuenta stock. | `src/shared/db/schema/canteen-products.ts`, `src/modules/canteen/stock.service.ts` | TG-HP-215/217. |
| 3 | ✅ | **RESUELTO.** `loginAction` manda al super admin directo a `/super-admin`. | `src/app/(auth)/login/actions.ts` | TG-HP-301. |
| 4 | ✅ | **RESUELTO:** el seed borra `tenant_subscriptions` del tenant Demo y luego inserta una suscripción del plan `complejo` (período de 30 días), así que el tenant Demo sí llega con suscripción. Los casos super-admin de FSM igual traen su `UPDATE` de fixture. | `scripts/seed-e2e.ts` | TG-HP-305…310 siguen trayendo el SQL de preparación. |
| 5 | ✅ | **RESUELTO.** `past_due` se lee "Pago vencido" en todo el panel de super admin. | `super-admin/_components/tenant-status-visual.tsx` | — |
| 6 | 🟠 | **`pnpm seed:system-admin` roto bajo pool restringido.** Inserta en `system_admins` vía `getDb()` (`turnogol_app`), pero la tabla tiene RLS+FORCE (migr. 006 + 036) **sin policy de INSERT** → `42501`. | `scripts/seed-system-admin.ts:89-94`, migr. `006_rls_policies.sql:67`, `036_force_rls_remaining_tables.sql:25` | El fixture super-admin se siembra vía superuser DSN / `turnogol_worker` (BYPASSRLS), no con el script tal cual. Revisar cómo se bootstrapea el 1er super-admin en prod. |
| 7 | ✅ | ~~**CSV de reportes: columna `monto_ars` está en centavos**~~ — resuelto 2026-11-01: el CSV sale en formato es-AR (`;`, BOM, Monto en pesos con coma decimal). | `src/app/api/reports/revenue/revenue-csv.ts` | TG-HP-220 valida pesos (`1234,50`). |
| 8 | 🟢 | FSM de dunning: `past_due→suspended` exige `dunning_started_at ≤ NOW()-7d`; `suspended→trial_expired` `≤ NOW()-14d` (nada nuevo cae en `blocked`). Forzar el estado previo deja el timestamp en `NOW()`. | `lifecycle.service.ts` | TG-HP-305/306 traen el `UPDATE` de backdateo. |

### Docs desactualizados (no se auto-editan)
- CLAUDE.md ya dice Cloudflare R2 y la impersonación está implementada: estos dos puntos quedaron resueltos.
- `docs/qa/vistas_inventario.md` ya no existe. `docs/testing/PROMPTS_TESTEO_VISTAS.md` es un documento histórico (lo dice su encabezado): todavía pide probar el PIN, que se eliminó, y usa las rutas viejas `/privacy` y `/terms` (hoy `/privacidad` y `/terminos`).

### Salvedades de cobertura del propio archivo
- E2E de grilla Realtime multi-browser están `test.fixme` — no hay suite verde que respalde el SLA <2s (TG-HP-209).
- MFA TOTP del super-admin: schema presente, **no enforced** en los guards hoy (TG-HP-301/313 no dependen de MFA).
- Cuerpo real de emails (Resend/Inbucket), `favorite.service.ts` y el route de reviews: citados por contrato, no leídos línea a línea — verificar en runtime.

---

## Índice de bloques
- **Bloque 0 — Público / no-auth:** TG-HP-001 … 010
- **Bloque 1 — Jugador:** TG-HP-101 … 113
- **Bloque 2 — Admin (dueño / encargado):** TG-HP-201 … 228
- **Bloque 3 — Super-admin:** TG-HP-301 … 314


---

# Bloque 0 — Público / no-auth

# TG-HP-0xx — Bloque Público / No-Auth (Happy Path)

Fixtures usadas: Tenant Demo `e2e-complejo-demo` (`requires_deposit:false`, `deposit_percentage:0`) y Tenant Seña `e2e-complejo-sena` (`requires_deposit:true`, `deposit_percentage:50`), confirmados en `scripts/seed-e2e.ts:143-146,196-199`. Base URL local: `http://localhost:3000`.

---

## TG-HP-001 — Home/landing: render + buscador de canchas
- **Rol:** Visitante (no autenticado)
- **Prerrequisitos:** Ninguno (página pública, ISR `revalidate=300`, sin cookies de sesión requeridas).
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/`.
  2. Esperar a que renderice el h1 "¿Dónde jugamos?" (`src/app/home/Hero.tsx`: un solo árbol y un solo h1 para todos los anchos).
  3. Verificar la barra del portal (variante `overlay`, la pastilla flotante) con el link "Buscar canchas" y el CTA "Ingresar" (`src/components/site/PortalHeader.tsx`); "Para complejos" está en la misma barra (desde `sm`).
  4. En el formulario "Buscar canchas de fútbol" (`src/components/site/HeroSearch.tsx`), tocar el campo "Cancha" (botón con `aria-haspopup="dialog"`, abre la hoja "Tamaño de cancha") y marcar "Fútbol 5" (clickear la etiqueta: el input es `sr-only`). "Localidad" es opcional: se precarga con la zona guardada o la de la conexión, y si no hay ninguna queda "¿Dónde?". Ya no hay Fecha ni Hora.
  5. Click en "Buscar canchas" (el de la hoja o el del formulario).
  6. Esperar la navegación a `/explorar?...` con los query params que se hayan elegido (`city`/`province`, `formats`; p. ej. `formats=5`).
- **Comportamiento de componentes:**
  - Loading: la home NO tiene `loading.tsx` propio — es un Server Component (`export default async function HomePage`, `src/app/page.tsx`). Desde F2 del portal de vidrio (2026-11-14): hero (titular, subtítulo, buscador y la ventana con los complejos de la localidad, que se carga en el cliente), "Reservás en una pantalla", Rival (solo con el flag `rival`) y el cierre para complejos. Desde el 2026-12-18 los tres bloques de abajo del hero llevan una escena dibujada (`public/home/`, `src/app/home/Escena.tsx`) con la etiqueta "Ejemplo".
  - Anti-doble-submit: no aplica — el submit del buscador es un `router.push` client-side, sin estado de loading.
  - Feedback: no hay toast; el resultado es una navegación a `/explorar?...`.
  - La barra inferior del celular (con "Canchas", "Reservas" y "Cuenta") se ve también sin sesión. Debajo del buscador va el acceso al juego del día (`DailyGameLink`).
- **Validación de datos:**
  - DB: ninguna escritura. Lectura server-side de `listPublicCities()` (`src/app/page.tsx`).
  - API/Action: ninguna Server Action.
  - Externos: ninguno.
  - UI-sin-reload: el submit del buscador es `router.push` (Next Client Router), no un fetch a route handler.
- **Evidencia (archivo):**
  - `src/app/page.tsx` — Server Component `HomePage`, sin `'use client'`; arma su cromo (`SiteNav variant="overlay"`, `SiteFooter`, `PlayerBottomNav`) y el único `<main id="main-content">`. No monta `PortalWorld`.
  - `src/app/home/Hero.tsx` — h1 "¿Dónde jugamos?", subtítulo "Mirá los horarios libres y reservá sin comisión." y foto de fondo (`home-night.webp` en oscuro, `home-pitch.webp` en claro).
  - `src/components/site/HeroSearch.tsx` — `aria-label="Buscar canchas de fútbol"`, campos "Localidad" y "Cancha" (hojas `GlassSheetContent`), botón "Buscar canchas" y el `router.push` a `/explorar?${qs}`.
  - `src/components/site/PortalHeader.tsx` — links "Explorar" e "Ingresar" (deslogueado), este último a `/ingresar?next=<página actual>` (`IngresarLink`).

---

## TG-HP-002 — Explorar `/explorar`: buscar cancha cross-tenant

Reescrito en la F3 del portal de vidrio (2026-11-14): el buscador pide solo Localidad y Cancha, y el nombre del complejo se busca desde la hoja de Localidad. Superficie, techado, solo online, precio, servicios, orden, fecha y hora salieron (decisión de Lazar del 2026-11-14). Un link viejo con esos parámetros abre igual y los ignora.

- **Rol:** Visitante (no autenticado)
- **Prerrequisitos:** Al menos un tenant público visible (Demo y Seña sirven). Sin filtros, la carga inicial usa `getDefaultSearchCached()` (cacheada 5 min, `src/app/(public)/explorar/page.tsx`).
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/explorar`.
  2. Ver el encabezado "N complejos" (con localidad: "N complejos en {localidad}") y la barra `role=search` "Filtrar canchas" (`explorar/components/ExplorarSearch.tsx`).
  3. Tocar el campo "Cancha" y, en la hoja "Tamaño de cancha", la etiqueta "Fútbol 5" (los checkbox son `sr-only`). Cada tamaño muestra cuántos complejos lo tienen; los que no tienen ninguno están apagados (`src/components/site/SearchSheets.tsx`, `CanchaSheet`).
  4. Tocar "Ver N complejos": la URL pasa a `formats=5`.
  5. Tocar el campo "Localidad", escribir `demo` en el buscador de la hoja y tocar "Buscar complejos que se llamen “demo”": la URL pasa a `q=demo` sin localidad.
  6. Tocar "Mapa": `view=map` conserva los filtros; "Lista" vuelve.
- **Validación de datos:** la lista muestra "E2E Complejo Demo"; cada tarjeta con reserva online muestra los horarios libres de hoy (`findTodayFreeSlotsByTenant`).
- **Evidencia:** `tests/e2e/qa-happy-paths/publico/TG-HP-002.spec.ts`.

## TG-HP-003 — Perfil público del complejo `/e2e-complejo-sena`
- **Rol:** Visitante (no autenticado)
- **Prerrequisitos:** Tenant `e2e-complejo-sena` seedeado, status público (no `suspended/blocked/canceled/churned/deleted`).
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/e2e-complejo-sena`.
  2. Esperar el h1 con el nombre del tenant (`ComplexHero.tsx`, `PORTAL_TITLE`).
  3. Verificar la línea de datos "N cancha(s) · Fútbol N" de la cabecera y el link "Cómo llegar" (`target=_blank` a Google Maps).
  4. Verificar el link de contacto: "WhatsApp" (`wa.me`) o "Llamar" (`tel:`), según `resolveTenantContact`. Solo `href`, sin click.
  5. En la región "Reservá tu turno" (`ReserveSection.tsx`), esperar el fetch inicial a `/api/public/availability?slug=e2e-complejo-sena&date=<hoy>`.
  6. Elegir el chip del día siguiente (grupo "Día") y esperar el refetch.
  7. Elegir la primera hora libre (grupo "Hora"): debajo aparece "Canchas libres a las HH:MM".
  8. Tocar la primera cancha de la lista; navega a `/e2e-complejo-sena/reservar?court=...&date=...&time=...&dur=...` (`CourtRows.tsx`, `buildReservarHref`).
- **Comportamiento de componentes:**
  - Loading: sin `loading.tsx` a propósito (la ficha entrega nombre, dirección, canchas y horarios en el HTML que llega primero). Mientras navega, la barra de progreso de arriba. Dentro de la página, `<Suspense fallback={<ReserveSkeleton />}>` envuelve `ReserveSection` porque usa `useSearchParams()` (`(perfil)/page.tsx`). Mientras `useArtNow` no hidrató, `ReserveSection` muestra el mismo esqueleto.
  - Anti-doble-submit: no aplica — días, formato y horas son `RadioGroup` locales; las filas de cancha son `<Link>` de navegación.
  - Feedback: si el pedido de un día falla, aparece `role="alert"` "No pudimos cargar los horarios del <día>" con "Reintentar" y el día elegido se conserva. Día cerrado: "Cerrado el <día>" con salida al próximo día abierto. Sin lugar: "No quedan horarios el <día>" con salida al próximo día con lugar (`DayEmptyState.tsx`).
- **Validación de datos:**
  - DB: ninguna escritura. Lecturas server-side: `getPublicTenant(slug)`, `getAverageRating`, `getPublicCourtCards`, `getReviewsByTenant` (`(perfil)/page.tsx`).
  - API/Action: `GET /api/public/availability?slug=<slug>&date=<YYYY-MM-DD>` → 200 con `AvailabilityResponse` (`src/app/api/public/availability/route.ts`); 404 `{error:'not_found'}` si el tenant no es públicamente visible; 400 `{error:'date_out_of_range'}` fuera de `[hoy, hoy+bookingAdvanceDays]`. `trackProfileViewedAction` (`profile.viewed`) tras la primera carga de horas, una vez por pestaña y complejo.
  - Externos: ninguno (el pago de la seña ocurre recién en `/reservar`, fuera de este caso).
  - UI-sin-reload: SÍ, `fetch()` client-side desde un Client Component (`reserve-data.ts`) — no hay `router.refresh()` ni `revalidatePath` acá. La elección vive en la URL (`?date=&formato=&hora=`, `history.replaceState`).
- **Evidencia:**
  - `ComplexHero.tsx` — h1 `{tenant.name}`, links "Cómo llegar" / "WhatsApp" o "Llamar".
  - `ReserveSection.tsx` — región `aria-label="Reservá tu turno"`, grupos "Día" / "Formato" / "Hora".
  - `CourtRows.tsx` — h2 "Canchas libres a las HH:MM" y `<Link>` a `/reservar`.
  - `reserve-data.ts` — `fetch('/api/public/availability?slug=…&date=…')`.
  - `src/app/api/public/availability/route.ts` — respuestas `not_found` (404) / `date_out_of_range` (400).

---

## TG-HP-004 — Redirect `/e2e-complejo-sena/disponibilidad` → ficha del complejo
- **Rol:** Visitante (no autenticado)
- **Prerrequisitos:** Tenant `e2e-complejo-sena` seedeado, status público.
- **Contexto:** la vista semanal se sacó en el PR 2.3a (decisión del dueño, 2026-10-15). Los días y las horas viven en la ficha (`/e2e-complejo-sena`); el link viejo sigue andando por un redirect permanente.
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/e2e-complejo-sena/disponibilidad` (con o sin `?date=`).
  2. La URL termina en `/e2e-complejo-sena` (la query se conserva).
  3. Verificar el h1 con el nombre del tenant.
- **Validación de datos:**
  - DB: ninguna escritura ni lectura propia.
  - Redirect: `next.config.ts` → `redirects()`, `{ source: '/:slug/disponibilidad', destination: '/:slug', permanent: true }` (308). `tests/e2e/availability.spec.ts` mira el 308 y la query sin seguirlo.
- **Evidencia (path:línea):**
  - `next.config.ts` — entrada `/:slug/disponibilidad` en `redirects()`.
  - `tests/e2e/qa-happy-paths/publico/TG-HP-004.spec.ts` — recorrido en el navegador.

---

## TG-HP-005 — Landing B2B `/para-complejos` → CTA a `/para-complejos/armar`
- **Rol:** Visitante (no autenticado)
- **Prerrequisitos:** Ninguno.
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/para-complejos`.
  2. Esperar el render del h1 "Juegan en la cancha que contesta primero." (`Hero` en `src/app/(business)/para-complejos/page.tsx`).
  3. Verificar que "Escribinos por WhatsApp" apunta a `wa.me` con el mensaje cargado y abre en pestaña nueva (`Ctas` en `para-complejos/page.tsx`). No se navega: es externo.
  4. Click en el CTA "Probar 30 días gratis" del hero → navega a `/para-complejos/armar` (`Ctas`).
  5. Scroll y verificar el h2 "Sí, los fijos se cargan." (`para-complejos/Fijos.tsx`).
  6. Verificar que existe el ancla `#features` a la que apunta "Funciones" del header (`Noche` en `para-complejos/page.tsx`).
  7. Scroll al bloque de precio y click en "Ver precios" → `/precios` (`Precio` en `para-complejos/Cierres.tsx`). El "Probar 30 días gratis" del cierre va al mismo `/para-complejos/armar` del paso 4.
- **Comportamiento de componentes:**
  - Loading: no aplica — página 100% estática (`export default function ParaComplejosPage()`, sin fetch/DB, sin `loading.tsx` propio en `(business)/para-complejos/`).
  - Anti-doble-submit: no aplica — los CTAs son `<Link>` de navegación, no forms.
  - Feedback: sin toast; el resultado es la navegación del browser a `/para-complejos/armar` o `/precios`.
- **Validación de datos:**
  - DB: ninguna.
  - API/Action: ninguna.
  - Externos: ninguno.
  - UI-sin-reload: no aplica (navegación completa a otra ruta).
- **Evidencia:**
  - `src/app/(business)/para-complejos/page.tsx` — `Hero` (h1) y `Ctas` (`/para-complejos/armar` y WhatsApp).
  - `src/app/(business)/para-complejos/Cierres.tsx` — `Precio` ("Ver precios") y `MandaseloAlDueno`.

---

## TG-HP-006 — Precios `/precios`
- **Rol:** Visitante (no autenticado)
- **Prerrequisitos:** el catálogo activo en la base (la página lee `plans` en cada pedido). Con un catálogo por cantidad se ve lo de abajo; con el lineal viejo, las tarjetas "Completo" y "Completo + WhatsApp".
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/precios`.
  2. Esperar el h1 "Más reservas, mismo abono.".
  3. En el grupo "¿Cuántas canchas tenés?" tocar "3" y verificar "Total para 3 canchas" con el precio por mes y "Precio final.".
  4. Elegir "Anual" (−20%) y verificar el total por año y "Ahorrás $X al año.".
  5. Tocar "8+": "Precio a medida" y "Pedir cotización" (WhatsApp).
  6. Volver a una cantidad de 1 a 7: "Probar 30 días gratis" → `/para-complejos/armar`.
  7. En "Preguntas frecuentes", abrir "¿Qué pasa si un equipo no se presenta?" (adentro está la calculadora).
- **Validación de datos:** solo lectura de `plans`; si la lectura falla o el complejo es a cotizar, la caja dice "Consultá el precio para tu complejo".
- **Evidencia:** `src/app/(business)/precios/{page,PreciosView,PlanSelector}.tsx`, `src/modules/billing/pricing.ts`, `tests/e2e/qa-happy-paths/publico/TG-HP-006.spec.ts`.

---

## TG-HP-007 — Privacidad `/privacidad`
- **Rol:** Visitante (no autenticado)
- **Prerrequisitos:** Ninguno.
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/privacidad`.
  2. Esperar el h1 "Política de Privacidad" (`src/app/(public)/privacidad/page.tsx:13-15`).
  3. Verificar el timestamp "Última actualización: 24 de diciembre de 2026." (`privacidad/page.tsx`).
  4. Verificar la sección "1. Quiénes somos" con el mailto `privacidad@turnogol.app` (`privacidad/page.tsx:20,32-34`).
- **Comportamiento de componentes:**
  - Loading: no aplica — página 100% estática (server component sin fetch/DB).
  - Anti-doble-submit: no aplica — no hay forms.
  - Feedback: no aplica.
- **Validación de datos:**
  - DB: ninguna.
  - API/Action: ninguna.
  - Externos: ninguno.
  - UI-sin-reload: no aplica.
- **Evidencia (path:línea):**
  - `src/app/(public)/privacidad/page.tsx:13-15` — h1 "Política de Privacidad".
  - `src/app/(public)/privacidad/page.tsx` — "Última actualización: 24 de diciembre de 2026.".
  - `src/app/(public)/privacidad/page.tsx:20` — h2 "1. Quiénes somos".

---

## TG-HP-008 — Términos `/terminos`
- **Rol:** Visitante (no autenticado)
- **Prerrequisitos:** Ninguno.
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/terminos`.
  2. Esperar el h1 "Términos y Condiciones" (`src/app/(public)/terminos/page.tsx:13-15`).
  3. Verificar el timestamp "Última actualización: 23 de diciembre de 2026." (`terminos/page.tsx`).
  4. Verificar la sección "1. Objeto del servicio" con el texto "TurnoGol no es la cancha" (`terminos/page.tsx:20,24`).
- **Comportamiento de componentes:**
  - Loading: no aplica — página 100% estática.
  - Anti-doble-submit: no aplica — no hay forms.
  - Feedback: no aplica.
- **Validación de datos:**
  - DB: ninguna.
  - API/Action: ninguna.
  - Externos: ninguno.
  - UI-sin-reload: no aplica.
- **Evidencia (path:línea):**
  - `src/app/(public)/terminos/page.tsx:13-15` — h1 "Términos y Condiciones".
  - `src/app/(public)/terminos/page.tsx` — "Última actualización: 23 de diciembre de 2026.".
  - `src/app/(public)/terminos/page.tsx:20,24` — h2 "1. Objeto del servicio" + "TurnoGol no es la cancha".

---

## TG-HP-009 — Suspended `/suspended`
- **Rol:** Visitante (no autenticado)
- **Prerrequisitos:** Ninguno — es una página estática de destino (`noIndex`), no requiere que exista un tenant realmente suspendido para renderizarla por URL directa.
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/suspended`.
  2. Esperar el h1 "Tu cuenta está temporalmente suspendida" (`src/app/(public)/suspended/page.tsx:17-19`).
  3. Verificar el ícono de pausa en tono neutro (`suspended/SuspendedView.tsx`).
  4. Click en "Soy el dueño: regularizar el pago" → navega a `/reactivar` (`suspended/page.tsx:26-31`).
  5. (Alternativa) Click en "Contactar a soporte" → `mailto:soporte@turnogol.app` (`suspended/page.tsx:33-38`).
  6. (Alternativa) Click en "Volver al inicio" → `/` (`suspended/page.tsx:40-42`).
- **Comportamiento de componentes:**
  - Loading: no aplica — página 100% estática, `robots: { index: false, follow: false }` (`suspended/page.tsx:5-8`).
  - Anti-doble-submit: no aplica — no hay forms, solo `<Link>`/`<a>`.
  - Feedback: sin toast; navegación directa.
- **Validación de datos:**
  - DB: ninguna.
  - API/Action: ninguna.
  - Externos: ninguno.
  - UI-sin-reload: no aplica.
- **Evidencia (path:línea):**
  - `src/app/(public)/suspended/page.tsx:17-19` — h1 "Tu cuenta está temporalmente suspendida".
  - `src/app/(public)/suspended/page.tsx:30` — texto botón "Soy el dueño: regularizar el pago" (la vista está en `SuspendedView.tsx`; con más de un complejo suma el cambio de complejo).
  - `src/app/(public)/suspended/page.tsx:27` — `<Link href="/reactivar" ...>`.
  - `src/app/(public)/suspended/page.tsx:34` — `href="mailto:soporte@turnogol.app"`.

---

## TG-HP-010 — Verify estados `/verify` (link expirado y éxito)
- **Rol:** Visitante (no autenticado) — llega desde un magic-link de email (jugador) o desde el callback de auth.
- **Prerrequisitos:** Ninguno (los estados se disparan por query params, sin necesitar un token real de Supabase para el happy-path de UI).

### Caso A — Link expirado (sin `via` y con `via`)
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/verify?error=expired` (sin `via`: `expired` también lo emiten los links de staff — alta, invitación, recovery — y sin la marca no se sabe quién es, así que va primero el panel).
  2. Esperar el h1 "Este link venció" (`src/app/(auth)/verify/VerifyView.tsx:50`; sin `via` lo pinta el `ErrorState` del staff, la card oscura de siempre: `VerifyView.tsx:303-305`).
  3. Verificar el mensaje "Los links de acceso sirven una sola vez y por un rato. Pedí uno nuevo para entrar." (`VerifyView.tsx`).
  4. Click en "Iniciar sesión" → navega a `/login` (`VerifyView.tsx:33,311-313`). Debajo queda el link chico "¿Sos jugador? Ingresá acá" → `/ingresar` (`VerifyView.tsx:317-325`).
  5. Navegar a `http://localhost:3000/verify?error=expired&via=email` (con `via`: lo pidió un jugador): mismo h1 y mensaje, pero ahora en el marco oscuro de La Previa (`PortalAuthFrame` y `PlayerError` en `VerifyView.tsx`), con el botón "Pedir un link nuevo" → `/ingresar` y el link chico "¿Sos del complejo? Entrá al panel" → `/login` (`VerifyView.tsx:52,404-406,411-419`).
- **Comportamiento de componentes:**
  - Loading: sin `error`/`status` en la URL, la vista cae en `LoadingState` con `TgBallSpinner` animado y texto "Verificando tu link…" (`VerifyView.tsx:282-294`) — no aplica a este caso porque `error=expired` fuerza `ErrorState` directo.
  - Anti-doble-submit: no aplica — no hay forms, es un `<Link>` (única excepción: `account_conflict` con `via=google` trae un form (`VerifyView.tsx:389-395`) cuyo `SubmitButton` queda deshabilitado y dice "Abriendo Google…" mientras la action corre; lo cubre `tests/unit/verify-page-errors.test.tsx`).
  - Feedback: mensaje de error inline (no toast, `role="alert"`). Sin `via` (staff) el ícono `AlertCircle` va en un círculo rojo (`VerifyView.tsx:300-302,308-310`); con `via` (jugador) va suelto, en rojo de token (`text-red-700` / `dark:text-red-300`) y sin círculo (`VerifyView.tsx:377,381-383`), salvo `oauth_cancelled`, que no es una falla: ícono `Info` neutro en `text-muted-foreground` (`VerifyView.tsx:375`).
- **Validación de datos:** DB/API/Externos: ninguno (la página solo interpreta `searchParams`, no hace fetch; `via` pasa por `parseVia` y cualquier valor distinto de `email`/`google` cuenta como "sin `via`"). UI-sin-reload: no aplica.
- **Evidencia (path:línea):**
  - `src/app/(auth)/verify/page.tsx` — cascarón async: resuelve `searchParams` y delega en `VerifyView` (la story y los tests montan `VerifyView`).
  - `src/app/(auth)/verify/VerifyView.tsx:49-53` — `expired: { title: 'Este link venció', message: 'Los links de acceso sirven una sola vez y por un rato. Pedí uno nuevo para entrar.', cta: 'Pedir un link nuevo' }`.
  - `src/app/(auth)/verify/VerifyView.tsx:33,311-313,404-406` — sin `via` el error compartido es de staff: `<Link href="/login">Iniciar sesión</Link>`; con `via`: `<Link href="/ingresar">Pedir un link nuevo</Link>`.
  - `src/app/(auth)/verify/VerifyView.tsx:317-325,411-419` — la otra puerta: "¿Sos jugador? Ingresá acá" → `/ingresar` / "¿Sos del complejo? Entrá al panel" → `/login`.
  - `tests/e2e/qa-happy-paths/publico/TG-HP-010.spec.ts` — Caso A (sin `via` → `/login`) y Caso A' (`via=email` → `/ingresar`).

### Caso B — Éxito (login)
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/verify?status=success&intent=login&next=%2Fmis-reservas`.
  2. Esperar el h1 "¡Listo!" (intent `login`, `VerifyView.tsx:127-131,344`; lo pinta `PlayerSuccess`, en el mundo del portal).
  3. Verificar el subtítulo "Iniciaste sesión correctamente." (`VerifyView.tsx:129,345`).
  4. Verificar el contador `aria-live="polite"` "Te llevamos automáticamente en 5s…" decreciendo (`src/app/(auth)/verify/SuccessRedirect.tsx:35-37`).
  5. Click en el CTA "Ir a mis reservas" antes de que expire el auto-redirect → navega a `next` saneado (`VerifyView.tsx:130,346-348`).
  6. (Alternativa, sin click) Esperar 5s y verificar el redirect automático vía `window.location.assign(next)` (`SuccessRedirect.tsx:22-24`).
- **Comportamiento de componentes:**
  - Loading: no aplica a este sub-caso (ya resuelto en `status=success`).
  - Anti-doble-submit: no aplica — CTA es un `<Link>`, no un form.
  - Feedback: sin toast; ícono `CheckCircle2` en verde de token (`text-emerald-700` / `dark:text-emerald-400`) sobre el título, sin círculo ni pulso (`PlayerSuccess`, `VerifyView.tsx:340-343`). El pulso `animate-ping` y el círculo con resplandor quedan solo en el éxito de alta del staff (`intent=signup`, `SuccessState`, `VerifyView.tsx:248-263`).
- **Validación de datos:**
  - DB: ninguna en esta página (la sesión ya fue establecida por el callback de auth antes de llegar acá).
  - API/Action: ninguna en `/verify` — el `next` viaja saneado por `sanitizeNext()` (`src/lib/safe-redirect.ts`, importado en `VerifyView.tsx:8`).
  - Externos: ninguno.
  - UI-sin-reload: el auto-redirect usa `window.location.assign(next)` (full navigation, NO `router.push`/`router.refresh`) — `SuccessRedirect.tsx:23`.
- **Evidencia (path:línea):**
  - `src/app/(auth)/verify/VerifyView.tsx:127-131` — `SUCCESS_COPY.login = { title: '¡Listo!', subtitle: 'Iniciaste sesión correctamente.', cta: 'Ir a mis reservas' }`.
  - `src/app/(auth)/verify/VerifyView.tsx:7` — importa `parseIntent` desde `@/lib/auth-success`; `src/lib/auth-success.ts:25-27` — `parseIntent`: cualquier `intent` inválido cae a `'login'` (`VALID_INTENTS`).
  - `src/lib/auth-success.ts:52-54` — `successVerifyPath(next, intent)` arma `/verify?status=success&next=...&intent=...` (usado por el callback real).
  - `src/app/(auth)/verify/SuccessRedirect.tsx:36` — texto "Te llevamos automáticamente en {remaining}s…".
  - `src/app/(auth)/verify/SuccessRedirect.tsx:23` — `window.location.assign(next)`.

---

## GAPS

- **TG-HP-003**: el perfil calcula `today` client-side (`useArtNow`, `Date.now() - 3h`). TG-HP-004 ya no es una vista aparte (la semanal se sacó; es un redirect), así que la comparación de fechas entre dos vistas dejó de aplicar.
- **TG-HP-010**: no se ubicó una página o mock que dispare el estado `LoadingState` (spinner "Verificando tu link…") de forma determinística sin backend real — ese estado solo ocurre en el instante entre el mount y el redirect del callback de Supabase (no hay un query param que lo fuerce, ver `verify/VerifyView.tsx:229-237`: sin `status=success` y sin `error` cae ahí, pero eso es exactamente "ningún param" — se puede navegar a `/verify` a secas para verlo, pero es una vista transitoria real, no un estado controlable por query param como los otros dos).
- No se redactó ningún caso para `/reservar` (formulario de reserva, checkout con/sin seña) — está fuera de los 10 IDs pedidos (TG-HP-001 a TG-HP-010 son estrictamente los listados en el contrato); si el bloque de reserva/checkout es un lote aparte, no está cubierto acá.


---

# Bloque 1 — Jugador

# TG-HP-1xx — Happy paths rol JUGADOR

Fixtures usados en todos los casos (ver contrato):
- Tenant Demo: slug `e2e-complejo-demo`, `requires_deposit:false`, cancha `00000000-0000-4000-8000-000000000010`.
- Tenant Seña: slug `e2e-complejo-sena`, `requires_deposit:true` 50%, `mp_access_token='mock-mp-token'`, cancha `00000000-0000-4000-8000-000000000031`.
- Jugador: `e2e-player@turnogol.test`, player_id `00000000-0000-4000-8000-000000000020`.
- Base URL `http://localhost:3000`. MP mock (`MP_MOCK_MODE=1`): checkout en `/mock-mp/checkout`. Inbucket `http://127.0.0.1:54324`.

---

## TG-HP-101 — Alta jugador NUEVO al reservar
- **Rol:** Jugador
- **Prerrequisitos:** Sin sesión (cookies limpias). Jugador con email nuevo (no existe fila en `players`). Slot libre en tenant Demo (cancha `...010`, cualquier fecha/hora dentro de `booking_advance_days`).
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/e2e-complejo-demo/reservar?court=00000000-0000-4000-8000-000000000010&date=<YYYY-MM-DD>&time=<HH:MM>&dur=60` (URL armada por la grilla pública; para el caso de test se puede navegar directo).
  2. Ver h1 `"Confirmá tu reserva"` y el resumen. Como no hay sesión de jugador, no hay botón de reservar: debajo del resumen, en la misma pantalla, está el panel de ingreso (`LoginPanel`, título `"Entrá para reservar"`).
  3. Rellenar solo `Email` (`name="email"`, type=email) con un email que no exista (p. ej. `"jugador-nuevo@turnogol.test"`). El ingreso no pide nombre ni apellido. El jugador nuevo los carga después de entrar, en la pantalla de confirmar (paso 9, desde el 2026-12-04).
  4. No hay casilla de +18: debajo de los botones dice `"Al continuar declarás que sos mayor de 18 años y aceptás los Términos y condiciones"`, con el link a `/terminos`. Tocar el botón es la declaración; el form manda `terms=on` en un campo oculto y el servidor lo exige y lo registra.
  5. Click en el botón `"Continuar con mi email"` (`LoginGate.tsx`).
  6. Esperar el estado `sent`: título `"Revisá tu email"` (con foco) y texto `"Te mandamos un link a <email>."` + `"Cuando lo toques, volvés a esta pantalla para terminar tu reserva."` (complejo sin seña; con seña dice `"…volvés a esta pantalla con tu cuenta y ahí pagás la seña."`), con "¿No llegó? Revisá la carpeta de Spam o que el email esté bien escrito.", el reenvío y "Usar otro email" (LoginGate.tsx).
  7. Abrir Inbucket (`http://127.0.0.1:54324`, helper `tests/e2e/_helpers/inbucket.ts`), abrir el mensaje enviado a ese email, click en el link del magic link (apunta a `/api/auth/callback?token_hash=...&type=email&next=/e2e-complejo-demo/reservar?...%26booking_intent%3D<vínculo firmado>`).
  8. El callback (`src/app/api/auth/callback/route.ts`) verifica el OTP, crea el jugador si no existe y, como `next` es una reserva (`isBookingPath`), redirige directo a `next`, sin `/verify` (desde el PR 2.3b2).
  9. En `/e2e-complejo-demo/reservar?...` con sesión, el jugador nuevo no tiene apellido: arriba del botón aparece "¿A nombre de quién reservás?" con `Nombre o apodo` y `Apellido` (obligatorios) y `Teléfono (opcional)`, y la reserva NO se confirma sola. Completar `Tano` / `Prueba` y deslizar (con mouse, un clic) `"Reservar"`. Un jugador que ya tiene apellido no ve los campos: la page verifica el vínculo (`src/shared/security/booking-intent.ts`: firma, mismo email, mismo turno, 60 min) y, sin seña, `AutoConfirm` envía el form una sola vez ("Confirmando tu reserva…").
  10. Aterriza en `/reserva/<id>/exito` con "¡Reserva confirmada!" (redirect con `replace`). Si el nombre no es válido vuelve con el aviso "Revisá tu nombre y tu apellido…". Si el vínculo no vale, queda la pantalla normal con "Tocá Reservar (o Pagar seña) para terminar." y el botón.
- **Comportamiento de componentes:**
  - Loading: `SubmitButton` del email deshabilitado mientras corre la action, con `"Enviando…"` (`LoginGate.tsx`).
  - Anti-doble-submit: el mismo `SubmitButton`; estado en dos `useActionState`, email y Google (`LoginGate.tsx`).
  - Feedback: no hay toast — la propia `GateState` cambia a `{status:'sent'}` y el panel muestra "Revisá tu email" en el lugar (`LoginGate.tsx`); luego redirect real vía `NextResponse.redirect` del callback directo a la reserva y envío automático del form (`AutoConfirm`) (antes: auto-redirect client-side de `/verify`, SuccessRedirect.tsx:22-24).
- **Validación de datos:**
  - DB: fila nueva en `players` (email lower-cased, `first_name`/`last_name` los que cargó en el paso 9, `agreed_to_terms_at=NOW()`, `terms_version`) — `INSERT INTO players ... ON CONFLICT (email) DO UPDATE` (`getOrCreatePlayer`, src/modules/players/player.service.ts).
  - API/Action: `sendPlayerMagicLink` (src/app/(public)/[slug]/reservar/actions.ts) → `{status:'sent'}` en éxito. `GET /api/auth/callback` → 302 directo a `next` (la reserva).
  - Externos: Resend envía el magic link vía `supabase.auth.signInWithOtp` (`signInWithPlayerMagicLink`, src/modules/auth/auth.service.ts) — visible en Inbucket `:54324`, `user_metadata` lleva `is_player`, `first_name`, `last_name`, `agreed_terms`, `terms_version`.
  - UI-sin-reload: no aplica (son navegaciones reales / redirects de servidor, no revalidatePath).
- **Evidencia (path:línea):**
  - `src/app/(public)/[slug]/reservar/components/CheckoutFlow.tsx` — `ConfirmBookingButton` con sesión; sin ella, `LoginPanel` dentro de la pantalla.
  - `src/app/(public)/[slug]/reservar/components/LoginGate.tsx` — copy exacto del panel, la frase del +18 y el estado "sent".
  - `src/app/(public)/[slug]/reservar/actions.ts` — `sendPlayerMagicLink`.
  - `src/app/api/auth/callback/route.ts` — verifyOtp + `getOrCreatePlayer` + redirect directo a la reserva (`isBookingPath`).
  - `src/modules/players/player.service.ts` — `getOrCreatePlayer` (INSERT/UPDATE de `players`).
  - `src/app/(auth)/verify/SuccessRedirect.tsx:5,22-24,35-37` — auto-redirect 5s.

---

## TG-HP-102 — Login jugador EXISTENTE `/ingresar`
- **Rol:** Jugador
- **Prerrequisitos:** Sin sesión activa (expirada/cerrada). Jugador ya existe en `players` (`e2e-player@turnogol.test`, `player_id=...020`).
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/ingresar`.
  2. Ver h1 `"Entrá a tu cuenta"` (`src/app/(auth)/ingresar/IngresarForm.tsx`). Primero va "Continuar con Google" y después el form de email; en el navegador interno de una app (Instagram, Facebook, TikTok, LinkedIn, LINE, Snapchat, Pinterest o cualquier WebView de Android) va primero el email y después un "Continuar con Google" que pide abrir la página en el navegador del teléfono y, si no se abrió, manda al email (`InAppBrowserNotice`), porque Google rechaza los WebViews (`page.tsx:10` lee el User-Agent con `isInAppBrowser`, `src/lib/in-app-browser.ts`).
  3. Rellenar el input `id="email"` `name="email"` con `"e2e-player@turnogol.test"`.
  4. Click en el botón `"Mandame el link"` (debajo del campo: "Sin contraseña: te mandamos un link para entrar.").
  5. Esperar el estado `sent`: h1 `"Revisá tu email"`, texto `"Si <email> tiene cuenta, te mandamos un link para entrar."` (la action contesta `sent` aunque ese email no tenga cuenta, por eso el texto no afirma que el mail salió), el reenvío con espera, `"Usar otro email"` y, abajo, el bloque de primera vez, con el link a `/explorar`.
  6. Abrir Inbucket `:54324`, abrir el mail a `e2e-player@turnogol.test`, click en el link.
  7. Callback (`src/app/api/auth/callback/route.ts`: `verifyOtp`, rama `isPlayer` → `provisionPlayerAndRedirect`) reconoce `is_player=true` (ya en `app_metadata`/`user_metadata` de logins previos), NO reescribe `agreed_terms` (no se le pasa perfil — `signInWithExistingPlayerMagicLink`) y, con el consentimiento ya resuelto, redirige a `/verify?status=success&next=/mis-reservas&intent=login` (default `next` si no vino uno, en `playerLoginAction`: `sanitizeNext(..., '/mis-reservas')`). Un jugador sin consentimiento pasa antes por `/aceptar-terminos`, salvo que ya tuviera cuenta y vaya a `/mis-reservas` (ver y cancelar reservas es libre).
  8. En `/verify` ver h1 `"¡Listo!"`, subtítulo `"Iniciaste sesión correctamente."`, botón `"Ir a mis reservas"` (verify/VerifyView.tsx:127-131,335-358). Auto-redirect a los 5s o click manual.
  9. Aterriza en `/mis-reservas` con sesión de jugador activa.
- **Comportamiento de componentes:**
  - Loading: `SubmitButton` deshabilitado vía `useFormStatus().pending`, texto `"Enviando…"` + spinner (IngresarForm.tsx:266; submit-button.tsx:28-39).
  - Anti-doble-submit: `disabled={pending || disabled}` (submit-button.tsx:37); cubierto por `tests/unit/ingresar-resend.test.tsx`.
  - Feedback: `useActionState` cambia el card in-place a estado `sent` (IngresarForm.tsx:202-205,219-231 → `SentPanel`, 323-392); no hay toast. "Reenviar" corre la misma action y espera 60 s después de cada respuesta del servidor, medidos contra el reloj y no contando ticks (`ResendForm`, IngresarForm.tsx:394-450); al reenviar avisa "Listo: si ese email tiene cuenta, te mandamos otro link. Usá el del último mail.".
  - Sin conexión: la action rechaza y `callMailAction` lo atrapa (`src/components/world/MagicLinkSent.tsx`): "No pudimos mandar el link. Fijate tu conexión y probá de nuevo.", con el email conservado; un corte de red deja un breadcrumb de Sentry y no un evento, y cualquier otro rechazo va a `captureException`. Una pestaña de antes de un deploy (`UnrecognizedActionError`) pide "La página quedó desactualizada. Recargala y probá de nuevo.", y un `redirect()` de la action se re-lanza (`unstable_rethrow`). Sin esto la página caía en `(auth)/error.tsx`.
- **Validación de datos:**
  - DB: NO inserta jugador nuevo — `getOrCreatePlayer` toma la rama `existing.length>0` y solo actualiza `last_login_at`.
  - API/Action: `playerLoginAction` (src/app/(auth)/ingresar/actions.ts) → `{status:'sent', email}`.
  - Externos: Resend vía `signInWithExistingPlayerMagicLink` (src/modules/auth/auth.service.ts) — visible en Inbucket.
  - UI-sin-reload: no aplica (navegación real).
- **Evidencia (path:línea):**
  - `src/app/(auth)/ingresar/page.tsx:14-18` — `IngresarForm action={playerLoginAction}`.
  - `src/app/(auth)/ingresar/IngresarForm.tsx:266-268,292,353-356,366-389` — copy exacto.
  - `src/app/(auth)/ingresar/actions.ts` — `playerLoginAction`, `next` default `/mis-reservas`.
  - `src/app/api/auth/callback/route.ts` — misma rama `isPlayer` que TG-HP-101, sin perfil nuevo (`provisionPlayerAndRedirect`).
  - `src/lib/auth-success.ts` — `isBookingPath`: un `next` que no es una reserva sigue a `/verify` con `intent='login'` (route.ts, `successVerifyPath`).
  - `src/app/(auth)/verify/VerifyView.tsx:127-131` — copy `intent='login'`.

---

## TG-HP-103 — Reserva online SIN seña (tenant Demo) → confirma instantáneo
- **Rol:** Jugador
- **Prerrequisitos:** Sesión de jugador activa (`e2e-player@turnogol.test`). Tenant Demo (`e2e-complejo-demo`, `requires_deposit:false`). Slot libre cancha `...010`.
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/e2e-complejo-demo/reservar?court=00000000-0000-4000-8000-000000000010&date=<YYYY-MM-DD>&time=<HH:MM>&dur=60`.
  2. Ver h1 `"Confirmá tu reserva"`.
  3. Ver `BookingSummary` con precio del slot, sin bloque de seña (`depositAmount=0` porque `tenant.requiresDeposit=false`).
  4. Como hay sesión, se renderiza `ConfirmBookingButton` con el rótulo `"Reservar"`. No hay selector "Cómo pagás" (`PaymentMethodSelector` se eliminó): la reserva sin seña se crea sin método presencial. Debajo del botón, la regla de cancelación (`"Podés cancelar desde Mis reservas."`).
  5. Click en el botón `"Reservar"` (texto condicional `withDeposit ? 'Pagar seña' : 'Reservar'`, `CheckoutFlow.tsx`).
  6. `createBookingAndCheckout` inserta el booking con `status:'confirmed'` de una (`createBookingWithCheckout`, booking.checkout.ts: `withDeposit` es `false`) y redirige a `/reserva/<bookingId>/exito` (`createBookingAndCheckout`, reservar/actions.ts).
  7. En `/reserva/<id>/exito` ver h1 `"¡Reserva confirmada!"` (BookingSuccessCard.tsx), el pase del turno (`SuccessTicket`) con el talón `"Turno a tu nombre"` y `"Pagás en el complejo"` (depositStatus='not_required'), "Cómo llegar" en el renglón de la dirección y la acción principal `"Avisarle al grupo"` (link `https://wa.me/?text=…`, sin montos). No hay código de reserva ni `"Descargar comprobante"` (sacados el 2026-11-19), ni calendario, ni "Ver mis reservas", ni mapa (rediseño del 2026-12-11).
- **Comportamiento de componentes:**
  - Loading: el deslizable de `ConfirmBookingButton` (`SlideToConfirm`) muestra `"Procesando…"` mientras corre la action.
  - Anti-doble-submit: el mismo deslizable queda trabado desde que se suelta al final (con `AutoConfirm` enviando, deshabilitado).
  - Feedback: no hay toast; es un `redirect()` real de servidor (Server Action `createBookingAndCheckout` sin retorno).
- **Validación de datos:**
  - DB: `bookings.status='confirmed'`, `deposit_status='not_required'`, `deposit_amount=0`, `payment_method` NULL (solo un link viejo con `?pay=cash` o `?pay=transfer` lo carga) (`createOnlineBooking`, src/modules/bookings/booking.service.ts).
  - API/Action: `createBookingAndCheckout` (src/app/(public)/[slug]/reservar/actions.ts) → sin 200/201 JSON (Server Action con `redirect()`), pero commitea la tx y redirige 303 a `/reserva/<id>/exito`.
  - Externos: sin MP (no hay `mpAccessToken` requerido en esta rama).
  - UI-sin-reload: no aplica — navegación real vía `redirect()`.
- **Evidencia (path:línea):**
  - `src/app/(public)/[slug]/reservar/page.tsx` — h1, cálculo de `depositAmount=0`, `payMethods`, render `ConfirmBookingButton`.
  - `src/app/(public)/[slug]/reservar/components/ConfirmBookingButton.tsx` — el form y el deslizable (`SlideToConfirm`; con mouse, un clic) con su rótulo.
  - `src/modules/bookings/booking.checkout.ts` — `createBookingWithCheckout`: decide `withDeposit`; si es `false`, devuelve `kind:'confirmed'`.
  - `src/app/(public)/[slug]/reservar/actions.ts` — `createBookingAndCheckout`: redirect a `/exito`.
  - `src/modules/bookings/booking.service.ts` — `createOnlineBooking`, inserción `status: withDeposit ? 'pending_payment' : 'confirmed'`.
  - `src/app/reserva/[bookingId]/exito/BookingSuccessCard.tsx` — h1, resumen con la fila "Pagás en el complejo" y "Avisarle al grupo".

---

## TG-HP-104 — Reserva online CON seña (tenant Seña) → Checkout mock → aprobar
- **Rol:** Jugador
- **Prerrequisitos:** Sesión de jugador activa. Tenant Seña (`e2e-complejo-sena`, `requires_deposit:true` 50%, `mp_access_token='mock-mp-token'`). Slot libre cancha `...031`. `MP_MOCK_MODE=1`.
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/e2e-complejo-sena/reservar?court=00000000-0000-4000-8000-000000000031&date=<YYYY-MM-DD>&time=<HH:MM>&dur=60`.
  2. Ver h1 `"Confirmá tu reserva"` y `BookingSummary` con seña calculada (`depositAmount = round(price*50/100)`, `reservar/page.tsx`).
  3. No hay selector de cómo se paga: con seña el único camino es MercadoPago. Debajo del botón, la regla de cancelación del complejo.
  4. Click en el botón `"Pagar seña · $ <monto>"` (`"Pagar seña"` a secas si el complejo oculta precios; `CheckoutFlow.tsx`).
  5. `createBookingAndCheckout` inserta `status:'pending_payment'`, `deposit_status:'pending'` (`createOnlineBooking`), llama `createDepositPayment` (desde `createBookingWithCheckout`, booking.checkout.ts) y la action redirige al `initPoint` de MP → en mock, aterriza en `/mock-mp/checkout?booking=<id>&pref=...`.
  6. En el mock, ver banner `"Entorno de prueba (MOCK)"` y h1 `"Pago de seña"` (MockCheckoutView.tsx:35-45), con el resumen (complejo/cancha/fecha/horario/seña).
  7. Click en `"Pagar (aprobado)"` (MockCheckoutView.tsx:80-86).
  8. `mockPay` dispara el webhook interno a `/api/webhooks/mercadopago` con `type:'payment', status implícito approved` y redirige a `/reserva/<id>/exito` (`mockPay`, mock-mp/checkout/actions.ts).
  9. En `/reserva/<id>/exito`, si el webhook ya procesó, ver directo `BookingSuccessCard` con h1 `"¡Reserva confirmada!"` y, en el talón del pase, `"Seña pagada"` y `"Pagás en el complejo"` con sus montos (o la línea `"Seña pagada. El resto lo abonás en el complejo."` si el complejo oculta los precios); si aún no, se monta `PaymentStatusWatcher` ("Confirmando tu pago…") que, al llegar a `status='confirmed'` vía polling, hace `router.refresh()` (ya está en `/exito`) y la page vuelve a leer la reserva y muestra la tarjeta (exito/page.tsx; PaymentStatusWatcher.tsx).
- **Comportamiento de componentes:**
  - Loading: el mismo deslizable de `ConfirmBookingButton` (`SlideToConfirm`) con `"Procesando…"`.
  - Anti-doble-submit: el mismo deslizable queda trabado mientras envía; en el mock checkout no hay `useFormStatus` (los 3 botones son `formAction` distintos del mismo `<form>`, MockCheckoutView.tsx:76-105 — sin estado pending visible).
  - Feedback: sin toast; redirect real del webhook mock a `/exito`, y `PaymentStatusWatcher` hace polling a `/api/player/bookings/<id>/status` cada 3s con backoff hasta 30s y, al detectar `status==='confirmed'`, pide a la page que se vuelva a leer (`router.refresh()`; si estuviera en `/pendiente`, `router.replace` a `/exito`). Una sola navegación (`navigatedRef`).
- **Validación de datos:**
  - DB: `bookings.status='confirmed'`, `deposit_status='paid'` (`transitionFromPendingPayment`, booking.concurrency.ts), 1 fila en `payments` con `status='approved'` (`upsertPaymentRow`, payment.service.ts).
  - API/Action: `createBookingAndCheckout` (reservar/actions.ts) → redirect a MP/mock; webhook `POST /api/webhooks/mercadopago` procesado inline en mock (`dispatchPaymentInfo` en payment.service.ts, rama `info.status==='approved'` → `handleApproved`).
  - Externos: MP mock — `buildMockPaymentId`/`buildMockEventId` (mock-mp/checkout/actions.ts); Resend encola `booking_confirmed` a `notifications` y lo despacha (`enqueueNotification` desde `handleApproved`; tabla `notifications`, src/modules/notifications/notification.service.ts).
  - UI-sin-reload: en `/exito` no hay `revalidatePath`; si el webhook todavía no llegó, el watcher hace polling y llama a `router.refresh()`.
- **Evidencia (path:línea):**
  - `src/app/(public)/[slug]/reservar/page.tsx` — cálculo de seña y `CheckoutFlow` con `withDeposit`.
  - `src/modules/bookings/booking.checkout.ts` — `createBookingWithCheckout`: rama `pending_payment` → `createDepositPayment` → `kind:'checkout'`.
  - `src/app/(public)/[slug]/reservar/actions.ts` — `createBookingAndCheckout`: redirect a `initPoint`.
  - `src/app/mock-mp/checkout/MockCheckoutView.tsx:35-45,80-86` — banner mock, h1, botón aprobado.
  - `src/app/mock-mp/checkout/actions.ts` — `mockPay` webhook + redirect a `/exito`.
  - `src/modules/payments/payment.service.ts` — `dispatchPaymentInfo`/`handleApproved`, `upsertPaymentRow` status `approved`.
  - `src/modules/bookings/booking.concurrency.ts` — `transitionFromPendingPayment('confirmed')` seta `depositStatus:'paid'`.
  - `src/app/reserva/[bookingId]/exito/BookingSuccessCard.tsx` — resumen con seña pagada y resto.
  - `src/components/booking/PaymentStatusWatcher.tsx` — polling + navegación a `/exito` al confirmarse.

---

## TG-HP-105 — Pago RECHAZADO → error → sigue pending_payment → expira
- **Rol:** Jugador
- **Prerrequisitos:** Igual a TG-HP-104 hasta llegar a `/mock-mp/checkout`.
- **Flujo de navegación (UI steps):**
  1. En `/mock-mp/checkout?booking=<id>`, click en `"Pago rechazado"`.
  2. `mockReject` dispara el webhook rechazado y redirige a `/reserva/<id>/error`.
  3. Con hold vigente: h1 `"El pago no se aprobó"`, el turno, `"Tu turno sigue reservado hasta las HH:MM. Probá de nuevo con otro medio de pago."`, los botones `"Reintentar pago"` y `"Elegir otro turno"` (`BookingErrorCard.tsx`).
  4. El hold dura `DEFAULT_EXPIRY_SECONDS` (6 min) desde `created_at`; con poco plazo por delante ya no se ofrece reintentar (`holdAllowsRetry`).
  5. Sin reintentar, el worker de expiración pasa la reserva a `expired` y libera el slot.
  6. Recargando `/reserva/<id>/error` después: h1 `"Se venció el tiempo para pagar la seña"`, `"El turno se liberó porque el pago no entró a tiempo."` y `"Reservar de nuevo"` (ficha del complejo en ese día).
- **Comportamiento de componentes:** el reintento es un `SubmitButton` con `"Reintentando…"`.
- **Validación de datos:**
  - Tras el rechazo: `bookings.status` sigue `pending_payment`; fila en `payments` con `status='rejected'`.
  - Tras expirar: `bookings.status='expired'` y slot libre.
  - Reintento: `retryDepositPaymentAction` crea una preferencia nueva.
- **Evidencia:** `src/app/reserva/[bookingId]/error/{page,BookingErrorCard}.tsx`, `src/app/mock-mp/checkout/`, `src/shared/jobs/workers/expire-pending-booking.worker.ts`, `src/modules/bookings/booking.expiry.ts`.

---

## TG-HP-106 — Pago PENDIENTE → `/reserva/[id]/pendiente` (watcher)
- **Rol:** Jugador
- **Prerrequisitos:** Booking con `status='pending_payment'` recién creado (tenant Seña), sin resolver aún (ni aprobado ni rechazado) — p.ej. tras `createBookingAndCheckout` antes de completar el mock, o transferencia `in_process`.
- **Flujo de navegación (UI steps):**
  1. Navegar (o ser redirigido) a `http://localhost:3000/reserva/<bookingId>/pendiente`.
  2. La page carga el booking server-side y calcula `expiresAt = createdAt + 360s`; monta `PaymentStatusWatcher` con `initialStatus='pending_payment'` (pendiente/page.tsx).
  3. Ver h1 `"Confirmando tu pago…"` y el texto `"Esto puede tardar unos segundos."`, sin cuenta regresiva. Si cortó MercadoPago sin pagar y todavía hay plazo, el h1 es `"Esperando tu pago…"` y se ofrece `"Pagar la seña"` con la hora límite (PaymentStatusWatcher.tsx, `PaymentStatusView`).
  4. A los 30s sin resolver, aparece `"¿Tarda? Si se confirma, te llega un email. También lo ves en Mis reservas."` (`showDelayNote`).
  5. El componente hace polling a `GET /api/player/bookings/<id>/status` cada 3s con backoff exponencial hasta 30s (PaymentStatusWatcher.tsx:67-114).
  6. Cuando el status responde `'confirmed'`, navega a `/reserva/<id>/exito` con `router.replace`; si `expiresAt` se cumple sin transición, pasa a `stalled='expired'` → h1 `"Se acabó el tiempo"` con `"No recibimos la confirmación de Mercado Pago a tiempo. En Mis reservas ves si el turno quedó confirmado. Si pagaste y no aparece, escribile al complejo."` y el botón `"Ver mis reservas"`.
- **Comportamiento de componentes:**
  - Loading: ícono `Loader2` animado (quieto con reduce-motion) mientras `status` no es terminal.
  - Anti-doble-submit: no aplica (no hay form, es polling read-only).
  - Feedback: sin toast; los cambios de estado son re-render in-place anunciados por `aria-live="polite"` (`PortalResult`); al confirmarse, navega a `/exito`. El estado se actualiza vía `setStatus` local tras cada fetch.
- **Validación de datos:**
  - DB: lectura de `bookings.status`/`deposit_status`/`created_at` bajo `withPlayerContext` (RLS) — `GET /api/player/bookings/[id]/status` (route.ts:20-25,41-45).
  - API/Action: `GET /api/player/bookings/<id>/status` → `{data:{status, depositStatus, expiresAt}}` (route.ts:41-45); 404 si la RLS oculta el booking de otro jugador (route.ts:31-34).
  - Externos: ninguno directo en este caso (solo polling interno).
  - UI-sin-reload: los estados de espera, expirada, cancelada y tiempo agotado se actualizan sin recargar (setState + fetch loop); solo `confirmed` navega a `/exito`.
- **Evidencia (path:línea):**
  - `src/app/reserva/[bookingId]/pendiente/page.tsx` — carga booking + `expiresAt` + monta watcher.
  - `src/components/booking/PaymentStatusWatcher.tsx` — delay note, stall, polling, UI "Confirmando tu pago…".
  - `src/app/api/player/bookings/[id]/status/route.ts:12-46` — endpoint de polling.

---

## TG-HP-107 — Mis reservas `/mis-reservas` (tabs Próximas/Historial)
- **Rol:** Jugador
- **Prerrequisitos:** Sesión activa. Al menos 1 turno por jugar y 1 en el historial.
- **Flujo de navegación (UI steps):**
  1. Navegar a `/mis-reservas`: h1 `"Mis reservas"` y, con turnos por delante, "Tenés N turnos por jugar.".
  2. Pestaña `"Próximos"` activa (`<nav aria-label="Tus reservas">`, `aria-current="page"`).
  3. Click en `"Historial"` (`?tab=historial`): refiltra en SQL (`listPlayerBookings`).
  4. Cada tarjeta trae estado (`Confirmada`, `Esperando seña`, `Jugada`, `Cancelada`, `Cancelada (sin reembolso)`, `Ausente`, `Expirada`), día y hora, complejo, cancha y la línea de seña o pago. La próxima confirmada suma dirección, "Avisarle al grupo" y "Cómo llegar" (y "Armar el partido" con RIVAL). Las que esperan seña traen "Pagar la seña" si todavía se puede.
  5. Vacíos: "No tenés turnos por jugar" o "Todavía no hay turnos en tu historial", con `"Explorar complejos"`.
- **Validación de datos:** lectura bajo contexto de jugador, paginada en SQL; sin escrituras.
- **Evidencia:** `src/app/(player)/mis-reservas/{page,MisReservasView,status-visual}.tsx`, `src/modules/bookings/booking.player-list.ts`.

---

## TG-HP-108 — Cancelar reserva dentro de plazo → libera slot
- **Rol:** Jugador
- **Prerrequisitos:** Sesión activa. Reserva propia `confirmed` que todavía no terminó. Para que corresponda devolver la seña, cancelar con más anticipación que la que pide el complejo.
- **Flujo de navegación (UI steps):**
  1. `/mis-reservas` (Próximos) → `"Cancelar"` en la tarjeta.
  2. Hoja `"¿Cancelar este turno?"` con el turno y la consecuencia: `"No hay seña que devolver."`, `"El complejo te tiene que devolver la seña de <monto>. Después de cancelar te mostramos cómo pedírsela."` o `"El complejo se queda con la seña de <monto> porque faltan menos de N h."`.
  3. Elegir el motivo en "¿Por qué cancelás?" (lista cerrada, obligatorio; no hay texto libre).
  4. Deslizar `"Cancelar turno"` (con mouse, un clic).
  5. Si hay seña a devolver aparece el diálogo de la devolución; la tarjeta pasa al Historial con "Devolución pendiente".
- **Validación de datos:**
  - DB: `bookings.status` = `canceled_refunded` o `canceled_no_refund`, `canceled_by='player'`, motivo en lista cerrada; con seña pagada, `deposit_status='refunded'` (la devolución queda registrada como deuda del complejo, sin llamar a MercadoPago) o `'captured'`. Slot libre.
  - Action: `cancelMyBookingAction(bookingId, reasonCode)`; el mail se despacha en `after()`.
- **Evidencia:** `src/app/(player)/mis-reservas/{CancelBookingButton.tsx,actions.ts}`, `src/modules/bookings/{booking.player-cancel,booking.cancellation}.ts`.

---

## TG-HP-109 — Editar tus datos en `/configuracion` (nombre/apellido/teléfono/zona)
- **Rol:** Jugador
- **Prerrequisitos:** Sesión activa. Desde el 2.4b la Cuenta es una sola página; `/perfil` redirige a `/configuracion` (con `?tab=datos`, a `#tus-datos`).
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/configuracion`: cabecera con el nombre y las secciones "Resumen", "Favoritos" y "Ajustes".
  2. Tocar el lápiz ("Editar perfil"), o entrar por `/configuracion#tus-datos`: se abre la hoja con el email y `"El email no se puede cambiar."`.
  3. En la hoja, rellenar `id="first_name"` (obligatorio), `id="last_name"` (opcional), `PhoneInput` `id="phone"`, `id="preferred_area"` (placeholder `"Ej: Palermo, Villa Crespo"`). El email no es un campo.
  4. Click en `"Guardar cambios"`.
  5. Esperar mensaje `role="status"` `"Guardado"` junto al botón; desaparece si se vuelve a editar un campo.
- **Comportamiento de componentes:**
  - Loading: botón deshabilitado (`pending` de `useActionState`), texto `"Guardando…"`. La action se llama a mano desde `onSubmit`, no con `<form action>`: así React no resetea los campos si hay error.
  - Feedback: NO hay toast. Errores de validación en `role="alert"` pegados a su campo (`aria-invalid` + `aria-describedby`); un error que no es de un campo va debajo del botón.
- **Validación de datos:**
  - DB: `UPDATE players SET first_name, last_name, phone, preferred_area WHERE id=<playerId>` bajo `withPlayerContext`. Apellido vacío se guarda como `''` (`last_name` es NOT NULL; igual que el checkout).
  - API/Action: `updateProfileAction` (`configuracion/actions.ts`) → `{success:true}` o `{success:false, error, field?}`.
  - Externos: ninguno.
  - UI-sin-reload: `revalidatePath('/configuracion')`.
- **Evidencia:**
  - `src/app/(player)/configuracion/ConfiguracionView.tsx` — pestañas y hojas.
  - `src/app/(player)/configuracion/ProfileForm.tsx` — campos, errores por campo, "Guardado".
  - `src/app/(player)/configuracion/actions.ts` — `updateProfileAction`, `revalidatePath`.

---

## TG-HP-110 — Sin interruptores de avisos (`/perfil?tab=notificaciones`)
- **Rol:** Jugador
- **Prerrequisitos:** Sesión activa.
- **Cambió de propósito en el 2.4b.** Los interruptores `notify_email`/`notify_push` no gobernaban ningún envío (ni el jugador tiene push) y se sacaron, junto con `updateNotificationPrefAction`. Las columnas quedan en la base sin tocar.
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/perfil?tab=notificaciones`.
  2. El servidor redirige a `/configuracion` (sin hash).
  3. Abrir "Editar perfil". No hay ningún `role="switch"`; en la hoja hay una línea: `"Te mandamos siempre un mail cuando se confirma o se cancela una reserva, cuando cambia el horario y cuando se vence la seña."`
- **Validación de datos:**
  - DB: no se escribe nada.
  - UI: `page.getByRole('switch')` con count 0; textos `"Novedades por email"` y `"Notificaciones push"` ausentes.
- **Evidencia:**
  - `src/app/(player)/perfil/page.tsx` — `redirect()` por `?tab=` (datos → `#tus-datos`, favoritos → `#favoritos`, actividad → `#actividad`, notificaciones o sin tab → `/configuracion`).
  - `src/app/(player)/configuracion/ConfiguracionView.tsx` — la línea de los mails.

---

## TG-HP-111 — Descargar tus datos `/configuracion`
- **Rol:** Jugador
- **Prerrequisitos:** Sesión activa.
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/configuracion#mis-datos` (o "Ajustes" → "Privacidad y cuenta").
  2. En la hoja, ver el botón `"Descargar mis datos"` y la línea de la Ley 25.326 (`DataExportButton.tsx`). El mismo botón está en `/eliminar-cuenta`.
  3. Click en `"Descargar mis datos"`.
  4. Botón `"Generando…"` (un solo carácter de puntos suspensivos) y, en una región `role="status"` con `aria-live="polite"`, `"Estamos armando tu archivo."`.
  5. `fetch('/api/player/data-export')` descarga un JSON y dispara la descarga del navegador (`anchor.click()`) con nombre `turnogol-mis-datos-<YYYY-MM-DD>.json`.
  6. Al terminar, la región viva dice `"Listo, se descargó turnogol-mis-datos-<fecha>.json."`.
  7. Si falla, `role="alert"` (13 px) con `"No se pudo generar la exportación. Intentá de nuevo en unos minutos."`.
- **Comportamiento de componentes:**
  - Loading y anti-doble-submit: `disabled={status==='loading'}`; es `useState` local, no un `<form>`.
  - Feedback: sin toast; estados `idle | loading | done | error`.
- **Validación de datos:**
  - DB/API: `GET /api/player/data-export` → 200 con `{data:{...}}` que incluye `profile`, `consents`, `bookings` (últimos 12 meses), `payments` (últimos 5 años), `tenant_relationships`, `bans` (route.ts:30-129). El formato del JSON no cambió.
  - Externos: `captureMessage('arco.data_exported', ...)` a Sentry como registro de auditoría (no hay fila en `audit_logs` porque esa tabla exige `tenant_id NOT NULL`, route.ts:122-127).
- **Evidencia:**
  - `src/app/(player)/configuracion/ConfiguracionView.tsx` — bloque y copy.
  - `src/app/(player)/configuracion/DataExportButton.tsx` — fetch, blob, descarga, estados, región viva.
  - `src/app/api/player/data-export/route.ts:11-29,89-130` — shape del bundle exportado y `captureMessage`.

---

## TG-HP-112 — Favoritos (`player_favorites` / FavoritesList en `/configuracion`)
- **Rol:** Jugador
- **Prerrequisitos:** Sesión activa. Al menos 1 tenant público visible en `/explorar`.
- **Flujo de navegación (UI steps):**
  1. Navegar a `http://localhost:3000/explorar`.
  2. En una `TenantCard`, click en el botón corazón (overlay, sin texto, `aria-label="Guardar en favoritos"` cuando no está marcado — FavoriteButton.tsx:67,94-110).
  3. El botón togglea optimistamente (`fill-current` cuando `fav=true`) y llama `POST /api/player/favorites/toggle` con `{tenantId}` (FavoriteButton.tsx:37-58).
  4. Navegar a `http://localhost:3000/perfil?tab=favoritos`: redirige a `/configuracion#favoritos`.
  5. En la pestaña `"Favoritos"` ver el complejo como una fila compacta (nombre y localidad, link a `/{slug}`; sin precios ni tarjeta) con un botón `"Quitar"` (`aria-label="Quitar <nombre> de favoritos"`).
  6. Click en `"Quitar"`: hace el mismo `POST` y la fila desaparece al instante; una región `role="status"` dice `"Quitaste <nombre> de tus favoritos."` y el foco vuelve al título de la sección.
  7. Si no quedan favoritos: `"Todavía no guardaste ningún complejo. Tocá el corazón en la página de un complejo para tenerlo acá."` + link `"Explorar complejos"`.
- **Comportamiento de componentes:**
  - Loading: los botones `"Quitar"` se deshabilitan mientras se resuelve un toggle.
  - Feedback: en error la fila se queda y un `role="alert"` dice `"No pudimos quitarlo de tus favoritos. Probá de nuevo."`.
- **Validación de datos:**
  - DB: tabla `player_favorites` (RLS por `app.current_player_id`) vía `toggleFavorite`.
  - API/Action: `POST /api/player/favorites/toggle` → `{data:{tenantId, favorited}}` (toggle/route.ts:16-49).
  - La lista sale de `loadFavorites` (`configuracion/page.tsx`): ids de `player_favorites` + datos públicos de `searchPublicTenants` (no lista un complejo que ya no es visible). Tope de 50.
- **Evidencia:**
  - `src/components/public/FavoriteButton.tsx:22-111` — corazón de `/explorar`.
  - `src/app/api/player/favorites/toggle/route.ts:16-49` — endpoint.
  - `src/app/(player)/configuracion/FavoritesList.tsx` — filas, quitar, vacío.
  - `src/app/(player)/configuracion/page.tsx` — `loadFavorites`.
  - `src/app/(player)/perfil/page.tsx` — redirect de `?tab=favoritos`.

---

## TG-HP-113 — Reseña post-partido
- **Rol:** Jugador
- **Prerrequisitos:** Sesión activa. Booking propio `status='completed'` sin reseña previa (`has_review=false`).
- **Flujo de navegación (UI steps):**
  1. Navegar a `/mis-reservas?tab=historial`.
  2. En la card de un booking `completed` sin reseña, click en `"Dejar reseña"` (LeaveReviewButton.tsx:62-68).
  3. Se abre un `Dialog` con título `"¿Cómo estuvo <tenantName>?"` (líneas 71-72).
  4. Click en una de las 5 estrellas (`role="radio"`, `aria-label="<n> estrella(s)"`, líneas 82-101).
  5. Opcional: rellenar textarea `id="review-comment"` (placeholder `"¿Qué te pareció la cancha, el lugar, la atención?"`, contador `<n>/500`, líneas 108-117).
  6. Click en `"Publicar reseña"` (línea 126).
  7. `POST /api/player/reviews` con `{bookingId, rating, comment}` (líneas 35-39).
  8. Éxito: toast `"¡Gracias por tu reseña!"` variant `success`, dialog se cierra, `router.refresh()` (líneas 47-49).
  9. Si `rating<1` al submitir: toast `"Elegí una calificación."` variant `destructive`, no envía (líneas 29-32).
  10. Si ya existe reseña (409): toast `"Ya dejaste una reseña para esta reserva."`, cierra dialog, refresh (líneas 40-45).
- **Comportamiento de componentes:**
  - Loading: `disabled={pending}` en `"Publicar reseña"`, texto `"Enviando…"` (líneas 120-126).
  - Anti-doble-submit: mismo `disabled={pending}` (línea 123); es un `onClick` con `useState` local, no `useFormStatus` (no es `<form action>`, es `fetch` directo).
  - Feedback: toast real (`useToast`, línea 13) para los 4 casos (éxito/error de validación/409/error genérico) + `router.refresh()` en éxito y en 409 (líneas 43,49).
- **Validación de datos:**
  - DB: tabla `reviews` — la existencia de reseña se chequea en `mis-reservas/page.tsx` vía `EXISTS (SELECT 1 FROM reviews r WHERE r.booking_id = b.id) AS has_review` (page.tsx:61); el INSERT lo hace `POST /api/player/reviews` (no inspeccionado línea a línea, ruta confirmada en `src/app/api/player/reviews/route.ts`).
  - API/Action: `POST /api/player/reviews` → 200/201 en éxito, 409 si duplicada (LeaveReviewButton.tsx:40,46).
  - Externos: ninguno.
  - UI-sin-reload: `router.refresh()` client-side tras éxito/409 (líneas 43,49) — no usa `revalidatePath` server-side (es un route handler, no una Server Action).
- **Evidencia (path:línea):**
  - `src/app/(player)/mis-reservas/LeaveReviewButton.tsx:19-132` — componente completo (dialog, estrellas, submit, toasts).
  - `src/app/(player)/mis-reservas/page.tsx:61` — `has_review` vía `EXISTS (SELECT 1 FROM reviews ...)`.
  - `src/app/(player)/mis-reservas/MisReservasView.tsx:279-283` — render condicional `!b.has_review` solo si `status==='completed'`.
  - `src/app/api/player/reviews/route.ts` — endpoint (existencia confirmada; contrato de request/response no inspeccionado en detalle, ver GAPS).

---

## GAPS

- **Foto de jugador: solo con RIVAL, sin caso propio acá.** `ProfileForm.tsx` (nombre/apellido/teléfono/zona) no la toca; la sube "Foto de Rival" (`PlayerPhotoField`) con el flag `rival` prendido y storage configurado, y reusa `players.avatarUrl`.
- **`POST /api/player/reviews` no se inspeccionó en detalle** (validación Zod exacta, código de status en éxito, si valida que el booking sea `completed`/propio del jugador). El caso TG-HP-113 documenta el contrato observado desde `LeaveReviewButton.tsx` (200/201 en éxito implícito por `res.ok`, 409 explícito) — un sub-agente de test debería tratar el 200/201 exacto como a confirmar en runtime, no como dato citado de código.
- **`toggleFavorite` (favorite.service.ts) no se leyó línea a línea** — se citó solo el route handler que lo invoca. El nombre de la tabla `player_favorites` viene del CLAUDE.md del repo (sección Multi-tenancy), no de una lectura directa del schema en esta sesión.
- **No existe copia visible del texto exacto del email `booking_confirmed`/`booking_canceled` en Resend/Inbucket** — se citó solo el `templateName` y el `content` pasado a `enqueueNotification`; el sub-agente de test debe verificar el asunto/cuerpo real renderizado en Inbucket en runtime, no asumirlo de este documento.


---

# Bloque 2 — Admin (dueño / encargado)

# TurnoGol — Happy Paths ADMIN — Bloque OPERACIÓN (TG-HP-201 a 213)

Base: `http://localhost:3000`. Exploración read-only sobre el repo en
`C:\Users\Lazar\Documents\github\TurnoGol` (Next.js 16 App Router, TS strict).

Fixtures usadas (ver `tests/e2e/global-setup.ts:9-14`, `tests/e2e/grilla-realtime.spec.ts:24-28`):
- Tenant Demo `00000000-0000-4000-8000-000000000001` (slug `e2e-complejo-demo`), Cancha E2E 1
  `00000000-0000-4000-8000-000000000010`.
- Admin `e2e-admin@turnogol.test` (staff_user_id `00000000-0000-4000-8000-000000000003`, 1 tenant → login
  redirige directo a `/dashboard`, `src/modules/auth/auth.service.ts:221-227`).
- Fresh admin `e2e-admin-fresh@turnogol.test` (`...005`, 0 tenants → login redirige a `/onboarding`,
  `src/modules/auth/auth.service.ts:210-219`).
- Jugador `e2e-player@turnogol.test` (`...020`).
- Sesión admin ya inyectada por cookie salvo TG-HP-201/202/203 (login/register/onboarding), que son el
  flujo de autenticación en sí.

---

## TG-HP-201 — Login staff email+password
- **Rol:** Admin (dueño) — mismo formulario sirve a manager, el corte es "no jugador", no de rol.
- **Prerrequisitos:** Sin sesión. Usuario `e2e-admin@turnogol.test` ya existe como `staff_users` con 1
  tenant (Demo) vinculado en `tenant_staff_members`.
- **Flujo de navegación (UI steps):**
  1. Navegar a `/login`.
  2. Rellenar `Email` (`input#email`) con `e2e-admin@turnogol.test`.
  3. Rellenar `Contraseña` (`input#password`) con la password fixture del seed.
  4. Click `Ingresar` (botón submit).
  5. Esperar redirect a `/dashboard`.
- **Comportamiento de componentes:**
  - Loading: sin loading state propio — el submit deshabilita el botón (ver Anti-doble-submit).
  - Anti-doble-submit: `SubmitButton` interno usa `useFormStatus()` → `disabled={pending}`, label cambia a
    "Ingresando…" con `Loader2` girando (`src/app/(auth)/login/LoginCard.tsx:159-176`).
  - Feedback: sin toast — en éxito la action devuelve `{status:'success', path}` y la card navega (`/reset-password`
    si la contraseña es temporal, `/super-admin` o el panel de vendedor según la cuenta). El error inválido muestra
    `role="alert"` con mensaje genérico `"Email o contraseña incorrectos."` (`actions.ts:14`,
    `LoginCard.tsx:98-102`) — nunca revela si el email existe.
- **Validación de datos:**
  - DB: no hay escritura (login no muta `staff_users`; `provisionAndRouteStaff` solo hace
    `setStaffTenantClaim` si hace falta refrescar el JWT, `auth.service.ts:222-224`).
  - API/Action: `loginAction` (`src/app/(auth)/login/actions.ts:31-83`) → `signInWithPassword` → 200
    Supabase Auth interno; corte anti-jugador si `app_metadata.is_player`/`user_metadata.is_player`
    es `true` (mismo mensaje genérico + `signOut()`, `actions.ts:68-73`).
  - Externos: ninguno (no dispara email ni MP en este flujo).
  - UI-sin-reload: no aplica — navegación real del cliente, no `revalidatePath`.
- **Evidencia (path:línea):**
  - `src/app/(auth)/login/actions.ts:14,31-83` (schema, GENERIC message, corte anti-jugador)
  - `src/app/(auth)/login/LoginCard.tsx:36-45,98-102,159-176` (labels, error, submit button)
  - `src/modules/auth/auth.service.ts:191-227` (`provisionAndRouteStaff`, ruteo por cantidad de tenants)

---

## TG-HP-202 — Register dueño nuevo
- **Rol:** Admin (dueño). Alta pública: primero el complejo, la cuenta al final.
- **Prerrequisitos:** Sin sesión. Email nuevo.
- **Flujo de navegación (UI steps):**
  1. Navegar a `/register` y contestar las preguntas del complejo (nombre, dirección, canchas, horarios, precio y "¿Cómo trabajás?").
  2. En "Creá tu cuenta": "Tu celular" y después "Continuar con Google" o nombre, email y contraseña.
  3. Click "Crear mi cuenta".
  4. Aterriza en `/onboarding/listo`, sin pantalla de "confirmá tu email".
- **Validación de datos:** en una sola Server Action quedan la cuenta de Auth (nace confirmada), `staff_users` con `email_verified_at` NULL hasta tocar el link propio, `tenants`, `tenant_staff_members` y las canchas. El borrador local (`tg_signup_draft`) se borra y nunca guarda la contraseña.
- **Evidencia:** `src/app/(auth)/register/{SignupFlow,StepCuenta,actions}.tsx`, `tests/e2e/qa-happy-paths/admin/TG-HP-202.spec.ts`.

---

## TG-HP-203 — Onboarding wizard (4 pasos)
El wizard tiene **5 pasos más un resumen** (rutas `/onboarding/[paso]`). El alta pública ya no pasa por acá (TG-HP-202): sirve para el alta asistida y para quien quedó a mitad de camino.

- **Rol:** Admin (dueño).
- **Prerrequisitos:** Sesión de `e2e-admin-fresh@turnogol.test` (0 tenants).
- **Flujo de navegación (UI steps):**
  1. Paso 1: "¿Cómo se llama tu complejo?" y después "¿Dónde queda <nombre>?" → "Siguiente".
  2. Paso 2: "¿Qué canchas tenés?".
  3. Paso 3: "¿A qué hora abrís y cerrás?".
  4. Paso 4: precios (precio del turno y si de noche se cobra distinto).
  5. Paso 5: "¿Cómo trabajás?" (cómo anota hoy, equipos fijos, buffet o kiosco).
  6. Resumen "¿Está todo bien?" → "Abrir mi complejo".
  7. `/onboarding/listo` ("¡Tu complejo está online!") → "Ir a mi panel" → `/dashboard`.
- **Validación de datos:** `tenants` + `tenant_staff_members`, `courts`, horarios y `settings.onboarding_completed=true`.
- **Evidencia:** `src/app/onboarding/{[paso],resumen,listo}/`, `src/app/onboarding/components/`, `tests/e2e/qa-happy-paths/admin/TG-HP-203.spec.ts`.

---

## TG-HP-204 — Subir LOGO del tenant a R2
- **Rol:** Admin (dueño) — `requireAdminStaffAction` (`src/app/(admin)/settings/perfil/actions.ts:36`).
- **Prerrequisitos:** Sesión admin inyectada, tenant Demo sin `logoUrl` (o reemplazando uno existente).
  Si `isR2Configured()` es `false` (sin credenciales R2 en el entorno) la action responde
  `{ success: false, error: 'Storage no configurado en este entorno' }` — ver GAP condicional abajo.
- **Flujo de navegación (UI steps):**
  1. Navegar a `/settings/perfil`.
  2. En la sección "Logo", click en el placeholder con label `Subí el logo de tu complejo`
     (`emptyLabel`, `src/app/(admin)/settings/perfil/PerfilImagesForm.tsx:72`) — abre el file picker
     (`input[type=file]` oculto, `accept="image/png,image/jpeg,image/webp"`,
     `src/components/ui/image-uploader.tsx:152-163`).
  3. Elegir un archivo JPG/PNG mock (≤2MB antes del resize).
  4. Esperar a que termine el resize+upload (spinner `Loader2` sobre el placeholder,
     `image-uploader.tsx:146-150`) — sin click adicional, el upload es automático al elegir archivo.
- **Comportamiento de componentes:**
  - Loading: estado `busy` local en `ImageUploader` → `Loader2` girando dentro del placeholder,
    input deshabilitado (`image-uploader.tsx:35,42-54,138-165`).
  - Anti-doble-submit: no aplica un botón submit — el `<input type=file>` se deshabilita
    (`disabled={disabled || busy}`) mientras `busy=true`.
  - Feedback: toast "Logo actualizado" (o "Portada actualizada"); el error va inline debajo del uploader
    (`PerfilImagesForm.tsx`).
- **Validación de datos:**
  - DB: `updateTenant(tenant.id, { logoUrl: url })`
    (`src/app/(admin)/settings/perfil/actions.ts:73`); si había un logo previo del mismo tenant se
    borra de R2 antes (`deletePreviousIfOwned`, `actions.ts:26-30,72`).
  - API/Action: `setTenantImageAction('logo', formData)` (`actions.ts:32-81`) →
    `{ success: true, url }`.
  - Externos: R2 real (`isR2Configured()` gate en `actions.ts:43-46`) — key
    `${tenantId}/logo-${crypto.randomUUID()}.webp` (`actions.ts:61`), `MAX_BYTES = 2MB`
    (`actions.ts:20`). No hay Supabase Storage involucrado.
  - UI-sin-reload: `revalidatePath('/settings/perfil')` + `revalidatePath('/${tenant.slug}')`
    (`actions.ts:78-79`); el `<img>` visible se actualiza además por `setLogoUrl(result.url)` en
    `PerfilImagesForm.tsx:45` (state local, sin esperar el revalidate).
- **Evidencia (path:línea):**
  - `src/app/(admin)/settings/perfil/actions.ts:20,32-81` (`MAX_BYTES`, `setTenantImageAction`,
    key format, gate R2)
  - `src/app/(admin)/settings/perfil/PerfilImagesForm.tsx:60-74` (label exacto "Subí el logo de tu
    complejo")
  - `src/components/ui/image-uploader.tsx:19-23,138-165` (aspect square para `preset="logo"`, input
    file oculto)

---

## TG-HP-205 — Subir PORTADA/cover del tenant a R2
- **Rol:** Admin (dueño) — mismo guard/handler que TG-HP-204.
- **Prerrequisitos:** Igual que TG-HP-204, gate R2 idéntico.
- **Flujo de navegación (UI steps):**
  1. Navegar a `/settings/perfil` (misma página que el logo, sección separada).
  2. En "Portada", click en el placeholder `Subí una portada`
     (`PerfilImagesForm.tsx:81-87`, `emptyLabel="Subí una portada"`).
  3. Elegir un archivo mock — `preset="cover"` fuerza `aspect-video`
     (`image-uploader.tsx:19-23`).
  4. Esperar upload automático (mismo comportamiento de loading que el logo).
- **Comportamiento de componentes:** Idéntico a TG-HP-204 (mismo `ImageUploader`, mismo
  `PerfilImagesForm`, misma action con `kind='cover'`).
- **Validación de datos:**
  - DB: `updateTenant(tenant.id, { coverUrl: url })` (`actions.ts:73`, rama `kind==='cover'`).
  - API/Action: `setTenantImageAction('cover', formData)` — misma función, `kind` como primer
    argumento (`actions.ts:32-81`).
  - Externos: R2, key `${tenantId}/cover-${crypto.randomUUID()}.webp` (`actions.ts:61`, el
    template usa `kind` que acá es `'cover'`).
  - UI-sin-reload: mismos dos `revalidatePath` (`actions.ts:78-79`) + `setCoverUrl(result.url)`
    (`PerfilImagesForm.tsx:46`).
- **Evidencia (path:línea):**
  - `src/app/(admin)/settings/perfil/actions.ts:32-81` (handler compartido, parámetro `kind`)
  - `src/app/(admin)/settings/perfil/PerfilImagesForm.tsx:76-88` (sección Portada, label exacto)

---

## TG-HP-206 — Crear cancha + subir FOTOS a R2 (≤6)
- **Rol:** Admin (dueño). `/canchas` entra solo con `requireAdminStaff()` (`canchas/page.tsx:20`;
  el manager rebota a `/dashboard`) y las 7 Server Actions usan `requireAdminStaffAction()`
  (`src/app/(admin)/canchas/actions.ts:135,218,286,346,399,458,501`).
- **Prerrequisitos:** Sesión admin inyectada; R2 configurado para la subida real (ver GAP 2).
  Desde 2026-09-19 el alta TAMBIÉN tiene la sección "Fotos": las elegidas en "Nueva cancha" quedan en
  el cliente y se suben al crear (`uploadStagedPhotos`, `CourtForm.tsx:195-220`; cubierto en
  `tests/unit/court-form-photos.test.tsx`). El spec cubre el camino de EDICIÓN, donde cada foto se
  guarda al elegirla.
- **Flujo de navegación (UI steps):**
  1. Navegar a `/canchas` (`networkidle`: el uploader es cliente y `setInputFiles` antes de hidratar
     es un no-op).
  2. Click "Nueva cancha" (acción de la barra superior, `CourtList.tsx`). La lista se
     reemplaza por el editor: `h1` "Nueva cancha" (`CourtForm.tsx:335-337`).
  3. Rellenar `Nombre` (`#court-name`, placeholder "Ej: Cancha 1"); `Formato` (`#court-format`,
     default "Fútbol 5") y `Superficie` (`#court-surface`) quedan en su default
     (`CourtForm.tsx:341-384`).
  4. Cargar el precio en "Precio del turno" (`PriceSetup`, `CourtForm.tsx:386-398`): con las dos
     preguntas en "No", un único `MoneyInput` con label "Precio del turno" (`#price-base-day`,
     `price-setup/PriceSetup.tsx:422-438`) que cubre toda la semana al instante — sin botón "Aplicar".
     Lo cargado se ve en "Así queda la semana".
  5. Click `Crear cancha` en la barra sticky (`CourtForm.tsx:457-464`).
  6. Vuelve a la lista (`h1` "Canchas") con la cancha nueva al final, "Activa", y toast
     `Cancha creada` (`CourtList.tsx:135-148`).
  7. En la fila (`li`) de la cancha, click `Editar` (`CourtList.tsx:455-461`) — reabre el editor con
     `h1` = nombre de la cancha.
  8. En "Fotos", `setInputFiles` sobre el uploader con label `Agregar foto` (`emptyLabel`,
     `CourtForm.tsx:414-423`), una por vez, esperando el contador `N/6` (`max={6}`).
  9. Click `Guardar cambios` (mismo botón, label según `isEdit`) → vuelve a la lista.
- **Comportamiento de componentes:**
  - Loading/Anti-doble-submit: `Button isLoading={isPending}` sobre `useTransition`; "Cancelar", el
    volver a "Canchas" y el uploader quedan `disabled` mientras corre (`CourtForm.tsx:457-464`). El
    upload de fotos usa el `busy` propio de `ImageUploader`.
  - Feedback: toast `Cancha creada` / `Cancha actualizada` al volver a la lista
    (`CourtList.tsx:147`); errores inline `role="alert"` arriba de la barra (`CourtForm.tsx:445-451`).
    Guardar con horas sin precio corta en el cliente con "No se puede guardar: falta el precio del
    turno." o "… faltan N horas sin precio. Están en ámbar en «Así queda la semana»."
    (`CourtForm.tsx:232-253`).
  - Aviso de cuota: si la cancha nueva deja más canchas activas que las facturadas, la primera llamada
    vuelve `requiresBillingConfirmation` sin crear nada y abre el diálogo "Esto suma tu Nª cancha";
    "Confirmar" reenvía el mismo `FormData` (`CourtForm.tsx:312-319`). En el tenant E2E en prueba no
    aparece mientras no se supere `billed_courts`.
- **Validación de datos:**
  - DB: `createCourt(tenant.id, parsed.data, tx)` dentro de `withTenantContext`, con el gate de
    facturación `getCourtCountAndBilled` + `billingPreviewFor` (`canchas/actions.ts:188-206`); fotos
    con `appendCourtPhoto(courtId, tenant.id, url, tx)` (`canchas/actions.ts:436-440`).
  - API/Action: `createCourtAction(formData, confirmBillingChange?)` (`canchas/actions.ts:131-210`)
    → `{ success: true, courtId }`; `uploadCourtPhotoAction(courtId, formData)`
    (`canchas/actions.ts:395-452`) → `{ success: true, photos: string[] }`.
  - Externos: R2 real, gate `isR2Configured()` (`canchas/actions.ts:408-411`) — key
    `${tenant.id}/courts/${courtId}/${crypto.randomUUID()}.webp` (`canchas/actions.ts:425`),
    `MAX_PHOTO_BYTES = 2MB` (`canchas/actions.ts:391`).
  - UI-sin-reload: `revalidatePath('/canchas')` al crear (`canchas/actions.ts:208`) y
    `revalidatePath('/canchas')` + `revalidatePath('/${tenant.slug}')` en cada foto
    (`canchas/actions.ts:441-442`).
- **Evidencia (path:línea):**
  - `src/app/(admin)/canchas/actions.ts:131-210,395-452` (createCourtAction, uploadCourtPhotoAction)
  - `src/app/(admin)/canchas/components/CourtForm.tsx:324-485` (editor como página, secciones, barra
    sticky)
  - `src/app/(admin)/canchas/components/price-setup/PriceSetup.tsx:422-438` (precio único)
  - `src/app/(admin)/canchas/components/CourtList.tsx` ("Nueva cancha")
  - Spec: `tests/e2e/qa-happy-paths/admin/TG-HP-206.spec.ts`

---

## TG-HP-207 — Editar cancha / pausar-reactivar (court_status online/offline)
- **Rol:** Admin (dueño) para todo: editar y pausar/reactivar usan `requireAdminStaffAction()`
  (`src/app/(admin)/canchas/actions.ts:218,286,346`). Ya no hay rama de manager: `/canchas` es solo
  del dueño (`canchas/page.tsx:20`).
- **Prerrequisitos:** Cancha E2E 1 (`...010`) existente y `online`. El spec restaura nombre, estado y
  precio en `finally` (fixture compartida por la corrida QA).
- **Flujo de navegación (UI steps) — Editar:**
  1. Navegar a `/canchas`.
  2. En la fila (`li`) de la cancha, click `Editar` (`CourtList.tsx:455-461`). También abre el editor
     el resumen de precio (`aria-label="Cambiar el precio de {nombre}"`).
  3. El editor muestra `h1` = nombre de la cancha (`CourtForm.tsx:335-337`). Modificar `Nombre`
     (`#court-name`) y/o el precio.
  4. Click `Guardar cambios` → vuelve a la lista con el nombre nuevo y toast `Cancha actualizada`.
- **Flujo de navegación (UI steps) — Pausar:**
  5. En la fila, click `Pausar` (texto según `currentStatus`: "Pausar" si está Activa, "Reactivar" si
     está Pausada; `CourtList.tsx:443-454`).
  6. Se abre `ConfirmDialog` destructivo con título `Pausar {court.name}` y el texto "Mientras esté
     pausada, los jugadores no la ven en tu perfil y no se le pueden cargar turnos nuevos. La
     reactivás cuando quieras." + avisos ámbar si tiene turnos por delante ("Tiene N turnos por
     delante. Siguen en pie hasta que los canceles.") o turnos fijos activos
     (`CourtList.tsx:425-437,522-547`).
  7. Click `Pausar` dentro del diálogo (`confirmLabel="Pausar"`, `cancelLabel="Volver"`). La fila
     pasa a "Pausada" · "Los jugadores no la ven".
- **Flujo de navegación (UI steps) — Reactivar:**
  8. Click `Reactivar`: sin diálogo, la fila pasa a "Activa" de forma optimista antes de que termine
     el `UPDATE` (el spec hace `expect.poll` sobre la DB).
- **Comportamiento de componentes:**
  - Loading: `getCourtDeactivationImpactAction` corre antes de abrir el diálogo (`loadingImpact`, el
    botón muestra "…" mientras carga, `CourtList.tsx:386-402`).
  - Anti-doble-submit: botón toggle `disabled={busy}` = `isPending || loadingImpact`
    (`CourtList.tsx:443-454`).
  - Feedback: toast `Cancha pausada` / `Cancha activada` variant `success`, los dos con acción
    "Deshacer" que invoca el toggle inverso sin diálogo (`CourtList.tsx:332-384,404-419`); si falla la
    verificación de impacto, toast `No se pudo verificar el impacto` variant `destructive` y el diálogo
    NO se abre con datos falsos (fix #58, `CourtList.tsx:388-401`).
  - Aviso de cuota: reactivar por encima de `billed_courts` no prende la cancha: abre "Esto suma tu Nª
    cancha" y "Confirmar" la prende con `confirmBillingChange=true`, con toast sin "Deshacer"
    (`CourtList.tsx:358-367,508-520`).
- **Validación de datos:**
  - DB: `updateCourt` (edición) / `toggleStatus(courtId, tenant.id, 'offline'|'online', tx)`
    (`canchas/actions.ts:214-336`); `court_status` enum `online`/`offline` — en la UI se leen
    "Activa"/"Pausada" (`status-visual.tsx:12-24`).
  - API/Action: `updateCourtAction(courtId, formData)`, `toggleCourtStatusAction(courtId, status,
    confirmBillingChange?)` (`canchas/actions.ts:214-336`) → `{ success: true, courtId }`.
  - Externos: ninguno (salvo el gateway de billing si hay que mover `billed_courts` al reactivar).
  - UI-sin-reload: `revalidatePath('/canchas')` en ambas (`canchas/actions.ts:275,334`); el badge se
    actualiza además vía `setCurrentStatus` optimista (`CourtList.tsx:332-419`).
- **Evidencia (path:línea):**
  - `src/app/(admin)/canchas/actions.ts:214-386` (updateCourtAction, toggleCourtStatusAction,
    getCourtDeactivationImpactAction)
  - `src/app/(admin)/canchas/components/CourtList.tsx:298-551` (fila, toggle, diálogos)
  - `src/app/(admin)/canchas/components/status-visual.tsx:12-39` (labels "Activa"/"Pausada" y "Los
    jugadores la ven y la reservan" / "Los jugadores no la ven")
  - Spec: `tests/e2e/qa-happy-paths/admin/TG-HP-207.spec.ts`

---

## TG-HP-208 — Crear reserva MANUAL desde grilla (offline / "de palabra")
- **Rol:** Admin o manager (`requireOperatorStaff`).
- **Prerrequisitos:** Tenant Demo, Cancha E2E 1 online, slot libre que todavía no terminó (el servidor rechaza cargar un turno ya terminado, `past_slot`).
- **Flujo de navegación (UI steps):**
  1. `/grilla?date=YYYY-MM-DD`.
  2. Click en la celda libre (`aria-label="Reservar turno {hora} en {cancha}"`): se abre "Nueva reserva" con los tipos `Turno`, `Turno fijo`, `Evento` y `Bloquear`.
  3. Con `Turno` (default), completar "¿A nombre de quién?" y "Teléfono".
  4. Click "Agendar turno" (con cobro: "Agendar y cobrar $X"). Un precio muy alto pide "¿Está bien el precio?" → "Sí, está bien".
- **Comportamiento:** toast "Turno agendado", el modal se cierra y el turno aparece en la grilla.
- **Validación de datos:** `bookings` con `status='confirmed'`; sin seña online ni MercadoPago.
- **Evidencia:** `src/components/booking/BookingFormModal.tsx`, `src/components/booking/create-modal/`, `src/app/(admin)/reservas/actions.ts` (`createBookingAction`), `tests/e2e/qa-happy-paths/admin/TG-HP-208.spec.ts`.

---

## TG-HP-209 — Grilla realtime: celda ocupada se actualiza sin reload
- **Rol:** Admin o manager (grilla es operativa).
- **Prerrequisitos:** Dos sesiones admin del mismo tenant (o una sesión + un INSERT service-role, como
  en el spec de referencia). Realtime Supabase habilitado solo para `bookings` en la grilla admin
  (CLAUDE.md, RLS dual).
- **Flujo de navegación (UI steps):**
  1. Admin A y Admin B navegan a `/grilla?date=<misma fecha>`.
  2. Confirmar que el banner "Sin conexión..." no está visible en ninguno de los dos (indicador de
     `status==='SUBSCRIBED'`, `src/components/booking/BookingGrid.tsx:212-220`).
  3. Admin A crea una reserva manual (TG-HP-208).
  4. Sin recargar, Admin B ve la celda pasar de libre a ocupada (label "Confirmada"/"Señada" según
     estado, `src/components/booking/BookingCard.tsx:65-127`), con el pulso visual de "recién llegada"
     (`useRealtimePulse`, `src/hooks/use-realtime-pulse.ts:13-52`) y el anuncio accesible
     `aria-live="polite"` "Nueva reserva: {hora} en {cancha}" (`use-realtime-pulse.ts:38`,
     renderizado en `BookingGrid.tsx:205-207`).
- **Comportamiento de componentes:**
  - Loading: estado inicial `'CONNECTING'` → `'SUBSCRIBED'` al conectar el channel Supabase
    (`src/hooks/use-booking-realtime.ts:13,88,168-178`); si cae, pasa a `'OFFLINE'` y hace polling cada
    30s como fallback (`use-booking-realtime.ts:179-184`).
  - Feedback: no hay toast — el feedback es visual (pulso 700ms, `use-realtime-pulse.ts:41-48`) + el
    anuncio `aria-live` para lectores de pantalla.
  - Sin acción manual del admin B: es 100% push vía `postgres_changes` sobre la tabla `bookings`
    (`use-booking-realtime.ts:118-167`).
- **Validación de datos:**
  - DB: no hay mutación adicional — es la MISMA fila creada en TG-HP-208, propagada por el canal
    Realtime `bookings:${tenantId}` (`use-booking-realtime.ts:119`).
  - API/Action: no aplica acción del admin B; internamente el hook hace un refetch autoritativo
    (`scheduleReconcile`/`fetchFromApi`, `use-booking-realtime.ts:92-108`) para completar el nombre del
    jugador, que el payload de Realtime no trae.
  - Externos: Supabase Realtime (websocket), no MP ni email.
  - UI-sin-reload: por diseño — no hay `revalidatePath` de por medio, el estado del componente cliente
    se actualiza directo desde el payload del canal.
- **Evidencia (path:línea):**
  - `src/hooks/use-booking-realtime.ts:13,82-206` (hook completo, estados, canal)
  - `src/hooks/use-realtime-pulse.ts:13-52` (pulso + anuncio accesible)
  - `src/components/booking/BookingGrid.tsx:84,109,204-220` (wiring en la grilla)
  - **Caveat de cobertura automatizada:** el E2E multi-browser <2s y el de catch-up offline están
    marcados `test.fixme` (no corren en CI, motivo documentado: infra de Realtime local no garantiza
    el SLA de <2s) — `tests/e2e/grilla-realtime.spec.ts:110-176,181-231`. Solo el test de touch targets
    mobile (`:236-277`) corre real. Verificación manual (2 pestañas) es el único camino confiable hoy.

---

## TG-HP-210 — Detalle de reserva: agregar cobro parcial
- **Rol:** Admin o manager.
- **Prerrequisitos:** Reserva con saldo pendiente.
- **Flujo de navegación (UI steps):**
  1. `/reservas/[id]` ("Detalle de la reserva") → sección "Cobros de turno".
  2. En el formulario "Cobrar" (la Caja Rápida, la misma de Hoy y la Grilla), cargar un "Monto" menor al pendiente y elegir el medio (p. ej. "Transferencia").
  3. Click "Sumar pago de $X".
- **Comportamiento:** toast "Cobro registrado de $X".
- **Validación de datos:** `cash_flows` con `type='income'`, `category='booking'` y el `booking_id`; el pendiente se recalcula en el servidor con la reserva bloqueada (`addBookingChargeAction`). No pasa por MercadoPago.
- **Evidencia:** `src/app/(admin)/reservas/[id]/BookingCharges.tsx`, `src/components/booking/slot-panel/QuickCharge.tsx`, `tests/e2e/qa-happy-paths/admin/TG-HP-210.spec.ts`.

---

## TG-HP-211 — Marcar COMPLETADA (jugada)
- **Rol:** Admin o manager.
- **Prerrequisitos:** Reserva `confirmed` cuyo horario ya terminó (antes, el botón está deshabilitado: "El turno todavía no terminó").
- **Flujo de navegación (UI steps):**
  1. `/reservas/[id]` → "Marcar completada".
  2. Diálogo "Dar por jugado" con el resumen de la cuenta (y "Falta cobrar $X" si hay saldo) → "Dar por jugado" (o "Dar por jugado (queda saldo)"). Cambia el estado, no cobra.
- **Comportamiento:** toast "Turno dado por jugado" (o "Turno dado por jugado (queda saldo)").
- **Validación de datos:** `bookings.status='completed'`.
- **Evidencia:** `src/app/(admin)/reservas/CompleteBookingDialog.tsx`, `src/app/(admin)/reservas/[id]/BookingActions.tsx`.

---

## TG-HP-212 — Marcar AUSENTE (no-show) → captura seña + softban 2da ausencia/90d
- **Rol:** Admin o manager — `requireOperatorStaff` (`src/app/(admin)/reservas/actions.ts:202`).
- **Prerrequisitos (para ver el softban):** Reserva `confirmed` con seña `deposit_status='paid'`, cuyo
  horario de INICIO ya pasó, vinculada a un jugador (`playerId`) que YA tiene 1 no-show previo dentro
  de los últimos `NO_SHOW_STRIKE_WINDOW_DAYS=90` días (`src/shared/constants.ts:23`) — así esta 2da
  ausencia dispara el bloqueo de `NO_SHOW_SOFTBAN_DAYS=14` días (`constants.ts:29`).
- **Flujo de navegación (UI steps):**
  1. Navegar a `/reservas/[id]`.
  2. Click `Marcar ausente` (`BookingActions.tsx:152-159`) — abre `ConfirmDialog`.
  3. En el diálogo (título "Marcar como ausente", "Se registrará que el jugador no se presentó." y las consecuencias:
     "La seña pagada queda para el complejo.", "Si es su segunda ausencia en 90 días, queda bloqueado 14 días
     para reservar online." y "No se puede deshacer pasadas 24 h.", `no-show-consequences.ts`), click `Marcar ausente` (`confirmLabel`).
- **Comportamiento de componentes:**
  - Loading/Anti-doble-submit: `disabled={pending}` en el botón que abre el diálogo
    (`BookingActions.tsx:154`); el `ConfirmDialog` maneja su propio pending interno al confirmar.
  - Feedback: toast "Turno marcado como ausente" con la acción "Deshacer" + `router.refresh()`.
- **Validación de datos:**
  - DB (en orden, misma tx):
    1. `markNoShow` transiciona `bookings.status → 'no_show'` y captura la seña pagada
       (`deposit_status: 'paid' → 'captured'`) — único costo real del no-show
       (`src/modules/bookings/booking.cancellation.ts:412-463`, comentario líneas 412-424).
    2. `applyNoShowStrike(tenantId, playerId, tx)` (`src/modules/relationships/ptr.service.ts:105-138`):
       incrementa `player_tenant_relationships.noshow_count` y `last_no_show_at`
       (resetea a 1 si la última ausencia fue hace más de 90 días, `nextNoShowCount`,
       `ptr.service.ts:82-91`).
    3. Si `noshowCount >= 2` dentro de la ventana → `extendSoftban` inserta (o extiende) una fila en
       `tenant_player_bans` con `reason='Ausencias reiteradas (2+ en 90 días)'`,
       `banned_until = now + 14 días`, `banned_by=NULL` (distinción de un ban manual del complejo)
       (`ptr.service.ts:39-74`). Reutiliza el mismo mecanismo de `tenant_player_bans` que los bans
       manuales — `checkPlayerBanned` ya lo lee, sin gate nuevo (comentario `booking.cancellation.ts:423`).
    4. `audit_logs`: acción `player.no_show_softban_applied` (o `player.no_show_recorded` si no
       softbanea) + `booking.marked_no_show` (`booking.cancellation.ts:432-460`).
  - API/Action: `markNoShowAction(bookingId)` (`src/app/(admin)/reservas/actions.ts:199-234`) →
    `{ success: true, booking }`; rechaza `BookingNotYetStartedError` si el turno no empezó
    (`actions.ts:219-222`).
  - Externos: ninguno (el softban es 100% interno, no dispara email/push en este flujo).
  - UI-sin-reload: `revalidateBooking(bookingId)` (`actions.ts:231`) + `router.refresh()` cliente
    (`BookingActions.tsx:112`).
- **Evidencia (path:línea):**
  - `src/app/(admin)/reservas/actions.ts:199-234` (`markNoShowAction`)
  - `src/modules/bookings/booking.cancellation.ts:412-463` (`handleNoShow`)
  - `src/modules/relationships/ptr.service.ts:20,39-138` (`applyNoShowStrike`, `extendSoftban`,
    `nextNoShowCount`)
  - `src/shared/constants.ts:23,29` (`NO_SHOW_STRIKE_WINDOW_DAYS`, `NO_SHOW_SOFTBAN_DAYS`)
  - `src/app/(admin)/reservas/[id]/BookingActions.tsx:229-238` (texto del diálogo, mismo aviso de
    softban visible al admin)

---

## TG-HP-213 — Cancelar reserva con refund / sin refund
- **Rol:** Admin o manager.
- **Prerrequisitos:** Reserva `confirmed` con seña pagada. Para que la seña no se devuelva: cancelación a pedido del jugador fuera del plazo del complejo.
- **Flujo de navegación (UI steps):**
  1. `/reservas/[id]` → "Cancelar reserva".
  2. En el diálogo "Cancelar reserva", elegir "¿Quién cancela?": "El complejo necesita cancelar" (la seña queda para devolver) o "El jugador pidió cancelar" (aplica la política).
  3. Leer el aviso con la consecuencia sobre la seña.
  4. Elegir el motivo de la lista cerrada (`src/shared/cancel-reasons.ts`; no hay texto libre).
  5. Confirmar con "Cancelar reserva".
- **Comportamiento:** toast "Reserva cancelada".
- **Validación de datos:**
  - `bookings.status` = `canceled_refunded` o `canceled_no_refund`.
  - **TurnoGol no llama a MercadoPago para devolver**: con devolución queda registrada la deuda del complejo (fila de reembolso pendiente, `deposit_status='refunded'`), que se salda desde `/caja/devoluciones`; sin devolución, `deposit_status='captured'`.
  - Action: `cancelBookingAction(bookingId, reasonCode, cancellationType)`; mail al jugador después de responder.
- **Evidencia:** `src/app/(admin)/reservas/[id]/BookingActions.tsx`, `src/modules/bookings/{booking.cancellation,refund-policy}.ts`, `src/app/(admin)/caja/devoluciones/`.

---

## GAPS

1. **TG-HP-206 (fotos en el alta de la cancha): CERRADO 2026-09-19.**
2. **TG-HP-204/205/206 — R2 no configurado:** las actions de upload devuelven `{ success: false, error: 'Storage no configurado en este entorno' }`; en ese entorno el happy path es ese mensaje.
3. **TG-HP-209 — cobertura automatizada:** los E2E de Realtime multi-browser están `test.fixme`; la verificación es manual (2 pestañas).


# Happy-paths ADMIN — Caja + Config + Billing + Notificaciones (TG-HP-214 a 228)

Fixtures usados en todos los casos (scripts/seed-e2e.ts):
- Tenant Demo: `id 00000000-0000-4000-8000-000000000001`, slug `e2e-complejo-demo` (`scripts/seed-e2e.ts:23-24`).
- Admin: `e2e-admin@turnogol.test`, `staffUserId 00000000-0000-4000-8000-000000000003`, rol `admin` en `tenant_staff_members` (`scripts/seed-e2e.ts:27-29,234`).
- Cancha seed: `courtId 00000000-0000-4000-8000-000000000010`, "Cancha E2E 1" (`scripts/seed-e2e.ts:30,170`).
- **No hay fixture de rol `manager`** en el seed E2E — `scripts/seed-e2e.ts:234,242` siembran únicamente `role: 'admin'` (para `e2e-admin@turnogol.test` y `e2e-admin-2@turnogol.test`). Los casos que necesitan un manager (TG-HP-221, TG-HP-226) lo declaran como prerrequisito y, cuando corresponde, el propio caso lo crea (TG-HP-226 es la fuente).
- Base `http://localhost:3000`. Sesión admin inyectada por cookie (`tests/e2e/.auth/admin.json`).
- Montos en centavos de ARS (integer) salvo que se indique lo contrario.
- MP en modo mock por default (`MP_MOCK_MODE=1`, `MP_MOCK_ENABLED`). Los casos marcados **[REQUIERE MP REAL]** dependen de credenciales OAuth/preapproval reales.

---

## TG-HP-214 — Caja: agregar movimiento (ingreso / gasto)
- **Rol:** Admin o manager.
- **Prerrequisitos:** Sesión activa. No hay apertura ni cierre de caja.
- **Flujo de navegación (UI steps):**
  1. `/caja` redirige a `/caja/cuentas`.
  2. Mirando hoy, click "Registrar movimiento".
  3. En el diálogo: Tipo (`Ingreso`/`Gasto`/`Ajuste`), Categoría, "Método de pago" (en un gasto, "¿Con qué pagaste?"), "Monto (pesos)" y "Descripción".
  4. Click "Guardar $X".
- **Comportamiento:** toast "Movimiento registrado"; el movimiento aparece en la lista.
- **Validación de datos:** `cash_flows` en centavos, con `client_idempotency_key`.
- **Evidencia:** `src/app/(admin)/caja/cantina/RegisterMovementModal.tsx`, `src/app/(admin)/caja/cuentas/`, `tests/e2e/qa-happy-paths/admin/TG-HP-214.spec.ts`.

---

## TG-HP-215 — Caja: vender producto (Cantina/Bar)
Vender vive en **Hoy**, no en Caja.

- **Rol:** Admin o manager.
- **Prerrequisitos:** buffet habilitado y al menos un producto activo en `canteen_products`.
- **Flujo de navegación (UI steps):**
  1. `/dashboard` → botón "Vender" (o la tecla V).
  2. Tocar el producto (cada toque suma uno).
  3. Elegir el medio de pago y cobrar ("Cobrar $X", deslizando; con mouse, un clic).
- **Validación de datos:** `cash_flows` con `category='product_sale'`; si el producto controla stock, se descuenta en la misma operación (`sellTicketAction`).
- **Evidencia:** `src/app/(admin)/dashboard/_components/VenderDialog.tsx`, `src/app/(admin)/caja/cantina/actions.ts`, `tests/e2e/qa-happy-paths/admin/TG-HP-215.spec.ts`.

---

## TG-HP-216 — Caja: cerrar caja diaria
**Retirado.** No hay cierre de caja, arqueo ni frase `CERRAR` desde el 2026-09-11 (docs/producto/caja-y-cantina.md). El resumen de la noche se arma solo en `/caja/cuentas`.

---

## TG-HP-217 — Productos/stock: crear producto (precio/stock) + alerta de stock bajo
- **Rol:** Admin (dueño).
- **Prerrequisitos:** buffet habilitado.
- **Flujo de navegación (UI steps):**
  1. `/caja/productos` → "Nuevo producto".
  2. Nombre, categoría (opcional), "Precio (pesos)", costo (opcional) y la sección "Stock" (se puede apagar el control; con control, stock y mínimo).
  3. Guardar: toast "Producto creado".
- **Validación de datos:** fila en `canteen_products`; `stock` NULL = sin control. La pestaña "Productos" marca un punto ámbar cuando hay productos para reponer.
- **Evidencia:** `src/app/(admin)/caja/productos/`, `src/shared/db/schema/canteen-products.ts`. No hay spec e2e de este caso.

---

## TG-HP-218 — Abonados `/abonados/nuevo`: crear abonado
- **Rol:** Admin o manager (`requireOperatorStaff`, `src/app/(admin)/abonados/actions.ts:35`).
- **Prerrequisitos:** al menos 1 cancha activa en el tenant (fixture: `courtId 00000000-0000-4000-8000-000000000010`, "Cancha E2E 1").
- **Flujo de navegación (UI steps):**
  1. `/abonados` → **`Nuevo turno fijo`** → `/abonados/nuevo`.
  2. Sección "Turno fijo recurrente": `Cancha`, `Día semanal`, `Empieza el`, `Hora inicio`, `Hora fin`.
  3. Sección "Cliente y tarifa": `Cliente`, `Teléfono`, "Precio por turno (pesos)" y cómo se cobra (por turno, mensual o pack).
  4. Click **`Continuar`** (un precio muy alto pide "¿Está bien el precio?" → "Sí, está bien").
  5. "Vista previa de fechas": turnos libres y ocupados → **`Crear turno fijo`**.
- **Comportamiento de componentes:** `Continuar` muestra "Procesando..." y crear es un sí o no; en éxito redirige a `/abonados?created=1`.
- **Validación de datos:**
  - DB: `INSERT INTO abonados (tenant_id, court_id, player_id, contact_name, contact_phone, day_of_week, time_start, time_end, price_per_session, starts_on, ends_on, status='active', payment_method, notes)` (`src/modules/abonados/abonado.service.ts:158-176`); `price_per_session` en centavos ARS (CHECK `chk_abonado_price_positive`, `src/shared/db/schema/abonados.ts:65-68`); sin campo de saldo a favor (confirmado — el schema no tiene `credit_balance` ni similar). Genera hasta 8 `bookings` futuros con `type:'fixed', status:'confirmed', deposit_status:'not_required'` (`abonado.service.ts:91-139,190-195`).
  - API/Action: `createAbonadoAction` (`src/app/(admin)/abonados/actions.ts:28-61`) → `AbonadoConflictError` → `"Ya existe un turno fijo activo en ese horario."` (mismo mensaje que el preview, `nuevo/actions.ts:124`).
  - Externos: ninguno.
  - UI-sin-reload: `revalidatePath('/abonados')` (`actions.ts:59`) + `redirect('/abonados')` server-side (`nuevo/actions.ts:156`).
- **Evidencia (path:línea):** `src/app/(admin)/abonados/nuevo/AbonadoForm.tsx:123-274`, `src/app/(admin)/abonados/nuevo/actions.ts:1-158`, `src/app/(admin)/abonados/actions.ts:28-61`, `src/modules/abonados/abonado.service.ts:141-212`, `src/modules/abonados/abonado.schema.ts:14-27`.

---

## TG-HP-219 — Jugadores `/jugadores`: ficha + indicador de softban activo
- **Rol:** Admin o manager (`requireOperatorStaff`, `src/app/(admin)/jugadores/[playerId]/page.tsx:17`).
- **Prerrequisitos:** un jugador con vínculo activo al tenant (`player_tenant_relationships`) y, para ver el indicador, una fila vigente en `tenant_player_bans` para ese `(tenant_id, player_id)` — vigente = `banned_until IS NULL OR banned_until > NOW()` (`src/modules/bans/ban.service.ts:17-19`). Esa fila puede venir de (a) softban automático por 2da ausencia en <90 días (`applyNoShowStrike`, fuera de este caso) o (b) el ban manual descripto abajo.
- **Flujo de navegación (UI steps):**
  1. `/jugadores` (título "Personas") → buscador `Buscar personas` (`src/app/(admin)/jugadores/JugadoresView.tsx`).
  2. Click en el jugador en la lista (badge ámbar `{N} ausencia(s)` si `noshowCount > 0`, líneas 55-59) → navega a `/jugadores/{playerId}`.
  3. Ficha: nombre (`h1`), Email/Teléfono/Cliente desde (`JugadorProfileView.tsx:92-110`); 4 stat cards `Reservas totales/Completadas/Ausencias/Tasa de ausencia` (líneas 76-119).
  4. Si `ban.banned`: banner ámbar **`Bloqueado para reservar online`** + `{ban.reason}` + `Hasta el {fecha}.` o `Sin fecha de fin.` (líneas 121-131).
  5. Botón **`Bloquear jugador`** (si no está baneado) o **`Levantar bloqueo`** (si lo está) — oculto por completo si el ban es global (`players.status='banned'`, `ban.bannedGlobal`) (`BanPlayerControls.tsx:55-92`).
  6. Para banear: click `Bloquear jugador` → `ConfirmDialog` título **`Bloquear jugador`**, radios de **Duración** `7 días`/`30 días`/`Permanente` (mock: `7 días`) + **Motivo**, de una lista cerrada → confirmar.
  7. Sección **`Historial de reservas`** con fecha/horario/cancha/tipo/precio/estado (líneas 140-165).
- **Comportamiento de componentes:**
  - Loading: no hay estado de carga cliente explícito — la página es un Server Component (`page.tsx`); `BanPlayerControls` es `'use client'` pero no expone `isPending` (delegado al `ConfirmDialog` genérico).
  - Anti-doble-submit: no hay idempotency key; el `ConfirmDialog` es el único gate.
  - Feedback: `toast({ title: 'Jugador bloqueado', variant: 'success' })` (`BanPlayerControls.tsx:45`) / `toast({ title: 'Bloqueo levantado', variant: 'success' })` (línea 51).
- **Validación de datos:**
  - DB: `checkPlayerBanned` lee primero `players.status` (ban global) y luego `tenant_player_bans` filtrando por vigencia (`ban.service.ts:21-58`); el ban manual escribe en `tenant_player_bans` vía `banPlayerManually` (no leído en detalle en este barrido, pero referenciado en `ban.service.ts:104`).
  - API/Action: `banPlayerAction`/`liftPlayerBanAction` (`src/app/(admin)/jugadores/actions.ts`, referenciadas en `page.tsx:10,37-38` — no inspeccionadas línea a línea en este barrido).
  - UI-sin-reload: no observado un `router.refresh()` explícito en `BanPlayerControls.tsx` — el `ConfirmDialog` probablemente lo maneja internamente (no verificado; **flag para revisión**, ver GAPS).
- **Evidencia (path:línea):** `src/app/(admin)/jugadores/[playerId]/JugadorProfileView.tsx:68-167`, `src/app/(admin)/jugadores/[playerId]/BanPlayerControls.tsx:36-135`, `src/app/(admin)/jugadores/[playerId]/page.tsx:15-41`, `src/modules/bans/ban.service.ts:1-58`, `src/app/(admin)/jugadores/queries.ts:1-146`.
- **Nota (no bloqueante, agregar a GAPS):** no confirmé en este barrido si `BanPlayerControls` llama `router.refresh()` tras un ban/lift exitoso, ni el contenido exacto de `banPlayerAction`/`liftPlayerBanAction` (`src/app/(admin)/jugadores/actions.ts`) — quedó fuera del alcance de lectura de esta pasada.

---

## TG-HP-220 — Métricas `/analiticas`: el mes y exportar CSV
- **Rol:** solo Admin. `AnaliticasPage` llama `requireAdminStaff()` (`src/app/(admin)/analiticas/page.tsx:55`), que redirige al Encargado a `/dashboard` (`src/modules/staff/guards.ts:173-174`) y a `/suspended` si el complejo está bloqueado y no hay impersonación (línea 181). El export también es solo del dueño: `withTenant(..., { roles: ['admin'] })` (`src/app/api/reports/revenue/route.ts:102`), que rechaza al manager con `403 ROLE_NOT_ALLOWED` antes de leer el tenant (`src/server/middleware/with-tenant.ts:112-113`). `/reportes` y `/metricas` redirigen a `/analiticas` (`src/app/(admin)/reportes/page.tsx`, `src/app/(admin)/metricas/page.tsx`).
- **Prerrequisitos:** al menos 1 `cash_flow` o 1 booking en el mes en curso. Con el mes vacío se ve `MonthEmpty` y el botón `Exportar CSV` no se renderiza.
- **Flujo de navegación (UI steps):**
  1. `/analiticas` → título "Reportes" en la barra (el `<h1>Reportes` es `sr-only`). Al lado, el selector de mes (`PeriodPicker`, "Elegí un mes"): dice "Este mes" (en la compu, con el mes y el año) y ofrece los últimos 12 meses, cada uno un link a `/analiticas?month=YYYY-MM`, más "Volver a este mes" (`month-period.ts`). El mes en curso se calcula en día OPERATIVO del complejo; un mes futuro o inválido en la URL cae en el actual.
  2. Si el mes tiene actividad: tarjeta `MonthBoard` (`MonthBoard.tsx:105-180`). El `<h2>` dice `"Entró en {mes}, hasta hoy"` en el mes en curso y `"Entró en {mes}"` en uno cerrado (líneas 122-124); abajo van el total (`formatArs(report.income)`) y `"{N} turnos en el mes"`. A la derecha:
     - Mes en curso: `"En todo {mes anterior}: $ X"` sin porcentaje, porque un mes a medias contra uno completo mentía. Mes cerrado: `"N% vs {mes anterior}"` con flecha verde o roja más el total anterior entre paréntesis (`VersusPrev`, líneas 33-71). Sin `prevPeriod` (mes anterior sin ingresos ni ajustes, `report.service.ts:218-225`) no hay comparación.
     - `"Ajustes −$ X · Con ajustes $ Y"` solo si `adjustment ≠ 0`; los negativos van en rojo con `−` (`Adjustments`, líneas 79-93).
  3. `"Por cancha · la que más cobró primero"`: `<ol aria-label="Canchas del mes">` ordenado por `income` descendente (líneas 115, 145-175). Cada cancha lleva nombre, monto, una barra relativa a la que más cobró y `"{N} turnos · {X}% ocupada"`. Sin canchas cobradas se ve `"Todavía no hay turnos cobrados en {mes}."` (líneas 139-142).
  4. `"Por dónde entró"` (`MethodSummary`, `MonthBoard.tsx:188-207`): Efectivo, MercadoPago y Transferencia siempre, aunque den $ 0; "Otro" solo si hubo.
  5. Click en **`Exportar CSV`** (botón, en la barra desde `lg` y a ancho completo al pie en el teléfono, `AnaliticasView.tsx:41-43,61`) → `fetch('/api/reports/revenue?from=…&to=…&format=csv')` → blob → descarga `reporte-{from}-{to}.csv` (`ExportCsvButton.tsx:22,41-50`). `from`/`to` son el primer y el último día operativo del mes, inclusive (`page.tsx:81-84`).
  6. Si el mes está vacío (`isReportEmpty`: `income`, `adjustment` y `bookingCount` en 0, `report.utils.ts:125-131`): `MonthEmpty` (`MonthBoard.tsx:214-231`). En el mes en curso: `"Todavía no hay cobros en {mes}"`, `"Reportes se arma con lo que cobrás en Hoy, la Grilla y Caja. Apenas registres tu primer cobro, aparece acá."` y el link `"Ir a la Grilla"` → `/grilla`. En un mes pasado: solo `"En {mes} no hubo cobros"`. En los dos casos no se ve `Exportar CSV` ni `Por dónde entró`, y no hay números de ejemplo.
- **Comportamiento de componentes:**
  - Loading/anti-doble-submit: `ExportCsvButton` corta el doble click con `if (downloading) return` y muestra `isLoading` mientras baja (`ExportCsvButton.tsx:18-20,67`).
  - Feedback: la descarga exitosa no muestra toast. Si falla, toast destructivo `"Error al exportar"` con el `error.message` del servidor o `"No se pudo descargar el reporte."` (líneas 23-38); un corte de red da `"Hubo un error de conexión al descargar el archivo."` (líneas 51-56).
- **Validación de datos:**
  - DB: `getCashFlowsForExport` hace `LEFT JOIN bookings/courts` sobre `cash_flows` en `[from, to)`, con la fecha en día operativo y el monto en centavos (`src/modules/reports/report.service.ts`). El archivo lo arma `buildRevenueCsv` (`src/app/api/reports/revenue/revenue-csv.ts`), con el formato es-AR de Tus datos: BOM, `;`, CRLF y columnas `Fecha;Tipo;Categoría;Monto;Método;Descripción;Cancha`. Monto en pesos con coma decimal, el gasto en negativo.
  - API/Action: `GET /api/reports/revenue?from&to&format=csv` (`src/app/api/reports/revenue/route.ts:47-103`) → 200 con `Content-Type: text/csv; charset=utf-8` y `Content-Disposition: attachment; filename="reporte-{from}-{to}.csv"` (líneas 95-100). Los errores: `400 VALIDATION_ERROR` por query inválida (líneas 50-57); `400 INVALID_RANGE` / `RANGE_TOO_LARGE` (>366 días) antes del rate-limit (líneas 62-74); `429` por `guard('adminCrud')` (líneas 77-78); `401`/`403` en la cascada de `withTenant`.
  - UI-sin-reload: n/a (descarga de archivo). Cambiar de mes es navegación con `<Link>`.
- **GAP cerrado (2026-11-01):** la columna `monto_ars` salía en centavos y el archivo separaba con `,` (en Excel es-AR abría todo en la columna A). Ahora sale en pesos y con `;`.
- **Evidencia (path:línea):** `src/app/(admin)/analiticas/page.tsx:49-103`, `src/app/(admin)/analiticas/AnaliticasView.tsx:14-63`, `src/app/(admin)/analiticas/month-period.ts`, `src/app/(admin)/analiticas/MonthBoard.tsx:33-231`, `src/app/(admin)/analiticas/ExportCsvButton.tsx:15-73`, `src/app/api/reports/revenue/route.ts:47-103`, `src/modules/reports/report.service.ts:177-286`. Spec: `tests/e2e/qa-happy-paths/admin/TG-HP-220.spec.ts`.

---

## TG-HP-221 — Métricas: "Últimos 30 días" y estado del sistema
- **Rol:** solo Admin, igual que TG-HP-220: la página es `requireAdminStaff()` (`src/app/(admin)/analiticas/page.tsx:55`) y `GET /api/admin/metrics` es `withTenant(..., { roles: ['admin'], rateLimit: 'adminCrud' })` (`src/app/api/admin/metrics/route.ts:18-27`). El Encargado no ve Métricas desde el 2026-09-19 (`tests/integration/admin-metrics-route-guard.test.ts` cubre su 403). El panel `"Estado del sistema"` es aparte y lo ve solo un SuperAdmin de plataforma (`resolveSystemAdmin`, `page.tsx:57-58`): un admin de complejo no lo ve.
- **Prerrequisitos:** actividad en los últimos 30 días (turnos con horario o turnos terminados). Sin ninguna, la tarjeta no aparece.
- **Flujo de navegación (UI steps) — sesión ADMIN:**
  1. `/analiticas` en el **mes en curso** → debajo de `MonthBoard`, en la misma fila que `"Por dónde entró"` (dos columnas desde `lg`), se monta `MetricsDashboard` con `showRecent` (`AnaliticasView.tsx:54-59`). En un mes cerrado no se monta, salvo para el SuperAdmin (y ahí solo con el panel de sistema): los 30 días corridos son de "ahora" y al lado de un mes pasado no dicen nada.
  2. `MetricsDashboard` (client) hace `fetch('/api/admin/metrics')` al montar y cada 60 s (`REFRESH_INTERVAL_MS`, `MetricsDashboard.tsx:12,223-260`).
  3. Tarjeta **`Últimos 30 días`** (`Recent`, líneas 99-123):
     - **`Horarios más pedidos`**: los 5 horarios de inicio más pedidos, cada uno con `"{N} turnos"` y una barra relativa (`TopSlots`, líneas 70-92).
     - **`Ausencias`**: `"{X}% · {noShow} de {finished} turnos terminados"` (`NoShow`, líneas 32-67). Debajo va la tendencia contra los 30 días anteriores: `"+N pts vs los 30 días anteriores"` en rojo con flecha, `"−N pts …"` en verde, `"Igual que los 30 días anteriores."`, `"Todavía no hay datos suficientes para comparar."` (menos de 30 terminados en alguna ventana, `dashboard-helpers.ts:21,33-43`) o `"Sin datos de los 30 días anteriores."`. Si no hay terminados: `"Todavía no hay turnos terminados."`.
  4. Si `canSeeSystem` (SuperAdmin): tarjeta **`Estado del sistema`** con `Base de datos` (Operativa + latencia / Caída), `Trabajos en cola`, `Último chequeo de salud` y un `<details>` `Detalle por cola` (`SystemPanel`, líneas 140-200).
- **Comportamiento de componentes:**
  - Loading: `RecentSkeleton` con `role="status" aria-label="Cargando métricas"` mientras no hay datos ni error (`MetricsDashboard.tsx:125-137,275-277`). La silueta de la página entera está en `loading.tsx`.
  - Feedback:
    - Si nunca hubo un fetch exitoso: aviso rojo `role="alert"` con el mensaje del servidor (`rejectionMessage`; p. ej. `"El complejo está bloqueado."` con `TENANT_BLOCKED`) o, si no hay mensaje, `"No pudimos cargar las métricas. Probá de nuevo en unos segundos."` (líneas 14, 227, 266-274).
    - Si falla un ciclo posterior: se conservan los datos y se suma el aviso ámbar `"{mensaje} Estás viendo datos anteriores."` (líneas 106-110, 232-233).
  - Sin turnos con horario ni terminados en 30 días, `Recent` devuelve `null`: no hay tarjeta ni números de ejemplo (línea 100).
- **Validación de datos:**
  - API/Action: `GET /api/admin/metrics` → 200 `{data: TenantMetrics}` (`windowDays: 30`). La UI solo usa `topSlots`, `noShow` y `noShowPrev`; `bookingsPerDay` y `revenue` se siguen calculando (`src/modules/metrics/metrics.service.ts`) aunque ya no se dibujan. `GET /api/admin/system-status` se pide solo con `canSeeSystem`, y para un admin de complejo responde `403`.
  - UI-sin-reload: polling con `setInterval` client-side, sin `router.refresh()`.
- **Evidencia (path:línea):** `src/app/(admin)/analiticas/AnaliticasView.tsx:54-59`, `src/app/(admin)/analiticas/MetricsDashboard.tsx:12-286`, `src/app/(admin)/analiticas/dashboard-helpers.ts:21-43`, `src/app/api/admin/metrics/route.ts:18-27`, `src/server/middleware/with-tenant.ts:96-139`. Spec: `tests/e2e/qa-happy-paths/admin/TG-HP-221.spec.ts`.

---

## TG-HP-222 — Settings reservas `/settings/reservas`: activar/desactivar seña + `deposit_percentage`
- **Rol:** solo Admin — `requireAdminStaffAction` (`src/app/(admin)/settings/reservas/actions.ts:26`). El manager no tiene acceso a `/settings/*` en absoluto (ver TG-HP-226).
- **Prerrequisitos:** ninguno especial.
- **Flujo de navegación (UI steps):**
  1. `/settings/reservas` (título **"Reservas y seña"**).
  2. Sección **"Reservas por internet"**: "Reservar desde tu página" (Sí/No), "Hasta cuántos días adelante" y "Con cuánta anticipación mínima".
  3. Sección **"Seña"**: **`Cobrar seña`** / **`Sin seña`**; con seña, "Cuánto paga al reservar" (presets `30%`/`50%`/`100%`/Otro) y "Devolución de la seña si cancela". Sin seña, "Si cancela a último momento".
  4. Conectar Mercado Pago está en esta misma página (TG-HP-224).
  5. Click **`Guardar cambios`**.
- **Comportamiento de componentes:** toast **"Cambios guardados."**.
- **Validación de datos:**
  - DB: `UPDATE tenants SET settings = settings || {requires_deposit, deposit_percentage, allow_online_booking, cancellation_policy:{hours_before, penalty_type:'deposit', penalty_amount:null}}::jsonb` (`src/app/(admin)/settings/reservas/actions.ts:52-74`); `deposit_percentage` validado `int().min(10).max(100)` (línea 17); `cancellationHoursBefore` `int().min(0).max(72)` (línea 19). Confirmado: **no se persiste `no_show_penalty`** — softban por reincidencia sin config por complejo (comentario líneas 50-51).
  - API/Action: `updateReservasPolicyAction` (líneas 22-78) → `requireAdminStaffAction` — un manager que invoque esta action directo recibe `{success:false, error:'Solo el administrador puede modificar la configuración.'}` (`src/modules/staff/guards.ts:103-108`).
  - UI-sin-reload: `revalidatePath('/settings/reservas')` (`actions.ts:76`).
- **Evidencia (path:línea):** `src/app/(admin)/settings/reservas/actions.ts:1-79`, `src/app/(admin)/settings/reservas/ReservasPolicyForm.tsx:28-284`, `src/components/ui/submit-button.tsx:1-39`.

---

## TG-HP-223 — Settings horarios `/settings/horarios` (+ día operativo `closes_next_day`)
- **Rol:** solo Admin (`requireAdminStaffAction`, `src/app/(admin)/settings/horarios/actions.ts:19`).
- **Prerrequisitos:** ninguno especial.
- **Flujo de navegación (UI steps):**
  1. `/settings/horarios` (título **"Horarios"**).
  2. Bloque **"Todos los días"**: `Abre`/`Cierra`.
  3. Por día: abierto/cerrado y **`Personalizar`** / **`Restablecer`** para un horario propio.
  4. No hay casilla "Cierra después de medianoche": un cierre menor o igual a la apertura en cualquier día abierto (salvo `00:00`, que es fin del día) activa `closes_next_day` solo y marca "+1 día".
  5. Click **`Guardar horarios`** (o "Guardar horarios y precios" si faltan precios para las horas nuevas).
  6. Sección **"Días cerrados"** aparte, con su "Agregar".
- **Comportamiento de componentes:** aviso **"Horarios guardados."**.
- **Validación de datos:**
  - DB: `UPDATE tenants SET opening_hours = {...}, closes_next_day = {bool}` — `closesNextDay` vive en su **propia columna**, NO dentro del JSONB `opening_hours` (`src/app/(admin)/settings/horarios/actions.ts:31-39`, comentario explícito línea 31). Consumido por `src/shared/time/operating-day.ts` (`effectiveCloseMins`/`endLabelFromMins`/`normalizeRangeToOpenDay`) en todos los generadores de slots.
  - API/Action: `updateHorariosAction` (`actions.ts:15-43`) → `requireAdminStaffAction` (línea 19) → error si `horariosSchema.safeParse` falla: *"Horarios inválidos."* o el mensaje Zod específico (línea 28).
  - UI-sin-reload: `revalidatePath('/settings/horarios')` (`actions.ts:41`).
- **Evidencia (path:línea):** `src/app/(admin)/settings/horarios/actions.ts:1-44`, `src/app/(admin)/settings/horarios/HorariosForm.tsx:1-65`, `src/components/schedule/ScheduleFields.tsx:1-229`, `src/shared/time/operating-day.ts`.

---

## TG-HP-224 — Settings facturación `/settings/facturacion`: conectar MercadoPago (OAuth) **[REQUIERE MP REAL]**
La conexión de Mercado Pago del complejo vive en **`/settings/reservas`** (sección "Mercado Pago"), no en la pantalla de Suscripción.

- **Rol:** solo Admin (`/api/mp/oauth-start` y el callback lo validan).
- **Prerrequisitos [REQUIERE MP REAL]:** `MP_CLIENT_ID`/`MP_CLIENT_SECRET`/`NEXT_PUBLIC_APP_URL` reales; complejo sin Mercado Pago conectado.
- **Flujo de navegación (UI steps):**
  1. `/settings/reservas` → **"Conectar Mercado Pago"** (`/api/mp/oauth-start`).
  2. Autorizar en Mercado Pago.
  3. Vuelve por `/api/mp/callback` a `/settings/reservas#mercado-pago` con "Conectado" (desde el wizard, a `/onboarding/listo`).
- **Validación de datos:** `tenants.mp_access_token`/`mp_refresh_token` cifrados y `mp_connected_at`.
- **Evidencia:** `src/app/(admin)/settings/reservas/MercadoPagoSenaSection.tsx`, `src/app/api/mp/{oauth-start,callback}/route.ts`.

---

## TG-HP-225 — Settings perfil `/settings/perfil`
- **Rol:** solo Admin (`requireAdminStaffAction`, `src/app/(admin)/settings/perfil/actions.ts:36,87`).
- **Prerrequisitos:** ninguno especial. Storage R2 configurado (`isR2Configured()`) — si no, la action devuelve error sin subir nada.
- **Flujo de navegación (UI steps):**
  1. `/settings/perfil` (título **"Página pública"**).
  2. Card **"Fotos"**, fila **`Logo`** ("Cuadrado, va al lado del nombre del complejo.") → placeholder "Subí el logo de tu complejo".
  3. Fila **`Portada`** ("Foto ancha, va arriba de tu página. Se ve mejor con 1200 px de ancho o más.") → "Subí una portada".
  4. Subir un archivo (máx 2MB) → `setTenantImageAction('logo'|'cover', formData)`.
- **Comportamiento de componentes:**
  - Loading/anti-doble-submit: delegado a `ImageUploader` (`src/components/ui/image-uploader.tsx`, no inspeccionado en este barrido).
  - Feedback: toast "Logo actualizado" / "Portada actualizada" ("eliminado/a" al quitar); el error va inline con el mensaje de la action.
- **Validación de datos:**
  - DB: `updateTenant(tenant.id, {logoUrl|coverUrl: url})` (`actions.ts:73`).
  - Externos: R2 (`putImage`/`deleteImage`, `src/shared/storage/r2.ts`); archivo subido como `.webp`, key `{tenantId}/{kind}-{uuid}.webp` (línea 61).
  - UI-sin-reload: `revalidatePath('/settings/perfil')` + `revalidatePath('/{tenant.slug}')` (líneas 78-79,110-111).
- **Datos públicos:** en la misma página (título "Página pública") un solo formulario edita teléfono, WhatsApp, email de contacto y dónde queda, con "Guardar cambios" (`TenantProfileForm.tsx`, `updateTenantProfileAction`).
- **Evidencia (path:línea):** `src/app/(admin)/settings/perfil/page.tsx:1-33`, `src/app/(admin)/settings/perfil/actions.ts:1-114`, `src/app/(admin)/settings/perfil/PerfilImagesForm.tsx:1-98`.

---

## TG-HP-226 — Equipo `/staff`: agregar miembro (rol manager) + gate
- **Rol:** solo Admin.
- **Prerrequisitos:** sesión admin del tenant Demo.
- **Flujo de navegación (UI steps):**
  1. `/settings/equipo` → "Invitar al equipo" (en la barra).
  2. Diálogo "Invitar al equipo": `Nombre`, `Apellido`, `Email` y rol; default **Encargado** (los roles se leen "Dueño" y "Encargado").
  3. Click "Enviar invitación".
- **Comportamiento:** toast "Invitación enviada" ("Ya puede entrar. Le mandamos un email para que ponga su contraseña."), o "Agregado al equipo" si ya tenía cuenta con rol.
- **Validación de datos:** `tenant_staff_members` activo con `role='manager'` y `staff_users`. Una cuenta sin ningún rol no se reusa.
- **Gate:** el Encargado que entra a `/settings/*` es enviado a `/grilla` con un aviso (`settings/layout.tsx`), y las actions lo rechazan en el servidor.
- **Evidencia:** `src/app/(admin)/settings/equipo/`, `src/modules/staff/roles.ts`, `tests/e2e/qa-happy-paths/admin/TG-HP-226.spec.ts`.

---

## TG-HP-227 — Billing SaaS: "Activar plan" → preapproval → `trialing → active` **[REQUIERE MP REAL]**
- **Rol:** solo Admin.
- **Prerrequisitos [REQUIERE MP REAL]:** complejo en prueba sin débito cargado; credenciales reales de la app de Suscripciones; una cuenta de Mercado Pago que pueda pagar.
- **Flujo de navegación (UI steps):**
  1. `/settings/facturacion` (título "Suscripción"): "En prueba", "Plan Completo" y la fecha de fin de la prueba. No se eligen planes: el precio sale de la cantidad de canchas.
  2. En la cuota, elegir `Mensual` o `Anual`.
  3. Deslizar "Activar · $X" (con mouse, un clic) → `POST /api/billing/subscribe` → checkout de Mercado Pago.
  4. Con la prueba vigente, activar deja cargado el débito y el primer cobro sale al terminar la prueba (`resolveFirstChargeAt`): el complejo sigue `trialing` hasta que el webhook confirma ese cobro y lo pasa a `active`. Con el plan no activo, el mismo camino se hace desde `/reactivar` (`POST /api/billing/reactivate`).
- **Validación de datos:** `tenant_subscriptions.mp_subscription_id` y `billed_courts`; `system_audit_logs`.
- **Evidencia:** `src/app/(admin)/settings/facturacion/{page,CuotaSection}.tsx`, `src/app/api/billing/{subscribe,reactivate}/route.ts`, `src/modules/billing/billing.service.ts`.

---

## TG-HP-228 — Push al admin cuando llega reserva online (Web Push) + quiet hours 00:00–08:00
**Retirado.** El push web (service worker, VAPID, carteles de permiso) se eliminó entero el 2026-12-01. No hay nada que probar: el aviso de reserva al complejo sale por mail (`admin_new_booking`); los avisos por WhatsApp desde el número de TurnoGol están en construcción (`docs/producto/avisos.md`). El horario silencioso de los avisos al staff está decidido y no construido.

---

## GAPS

1. **TG-HP-217:** no hay spec e2e del alta de productos.
2. **TG-HP-219 — sin verificar:** el detalle de `banPlayerAction`/`liftPlayerBanAction` y cómo se refresca la ficha.
3. **TG-HP-224/227 — sin mock** del ciclo OAuth ni del preapproval completo: **[REQUIERE MP REAL]**.


---

# Bloque 3 — Super-admin

# Happy-paths Super-Admin (TG-HP-3xx)

Base: `http://localhost:3000`. Rol: Super-admin (`system_admin`). Exploración read-only del repo `C:\Users\Lazar\Documents\github\TurnoGol` en el estado actual de `main` (commit `5cf0e75`).

## Setup común (aplica a TODOS los casos)

1. `pnpm seed:system-admin <email>` (`scripts/seed-system-admin.ts:1-141`) — crea/actualiza el auth user, la fila `system_admins` (`scripts/seed-system-admin.ts:95-118`) y el claim `app_metadata.is_system_admin=true` + `system_admin_id` (`scripts/seed-system-admin.ts:120-130`).
2. Env: `SYSTEM_ADMIN_EMAILS=<email>` (allowlist fail-closed, `src/modules/auth/system-admin.guards.ts:88-91`) e `IMPERSONATION_COOKIE_SECRET` ≥16 chars (`src/shared/security/impersonation-cookie.ts`, tira excepción si falta o es corto).
3. Triple guard en cada acceso a `/super-admin/*`: (a) claim JWT `is_system_admin` (`system-admin.guards.ts:64-65`), (b) fila `system_admins.status='active'` leída vía `withSystemAdminContext` (`system-admin.guards.ts:70-84`), (c) email de la FILA (no del JWT) en `SYSTEM_ADMIN_EMAILS` (`system-admin.guards.ts:88-91`). Cualquier fallo de los 3 es indistinguible: páginas → `redirect('/login')` (`system-admin.guards.ts:110`), Server Actions → `{ ok:false, error:'No autorizado.' }` (`system-admin.guards.ts:122`).
4. MFA TOTP: hay schema (`system_admins` tiene columnas TOTP según docs/tecnico/base-de-datos.md) pero el guard de arriba **no lo exige** — no hay `mfa`/`totp` en `resolveSystemAdmin()` (`system-admin.guards.ts:59-102`). Los HP de abajo NO dependen de MFA. Salvedad, no bug a arreglar acá.
5. **Fixture de suscripción.** El seed E2E inserta en `tenant_subscriptions` una fila del plan `complejo` para el tenant Demo (`seedSubscription`); los casos que necesitan otro estado la ajustan con `UPDATE`.
6. Login del super-admin: es el mismo `/login` del staff; con el claim `is_system_admin`, `loginAction` lleva directo a `/super-admin` (`src/app/(auth)/login/actions.ts`).

---

## TG-HP-301 — Login super-admin + acceso a `/super-admin` (triple guard)
- **Rol:** Super-admin (system_admin)
- **Prerrequisitos:** Setup común 1-3. Fila en `system_admins` con `status='active'`, claim JWT `is_system_admin=true` y email en `SYSTEM_ADMIN_EMAILS`. El super-admin necesita una password seteada (vía `SUPERADMIN_SEED_PASSWORD` al correr el seed, o flujo "¿Olvidaste tu contraseña?" — `scripts/seed-system-admin.ts:78-84`).
- **Flujo de navegación (UI steps):**
  1. Ir a `http://localhost:3000/login`.
  2. Completar `Email` y `Contraseña` (labels exactos, `src/app/(auth)/login/LoginCard.tsx:50,67`) con las credenciales del system admin. Click en botón `Ingresar` (`LoginCard.tsx:174`, cambia a `Ingresando…` en pending, `LoginCard.tsx:170`).
  3. Aterriza en `http://localhost:3000/super-admin`.
  4. El triple guard del layout (`src/app/(super-admin)/super-admin/layout.tsx:72`, `requireSystemAdmin()`) valida y renderiza `SuperAdminLayoutShell` (`layout.tsx:80-87`) con el email (`userEmail`) y nombre (`adminName = firstName + lastName`, `layout.tsx:76-77`) del system admin en el header.
- **Comportamiento de componentes:**
  - Loading: `SubmitButton` en `/login` deshabilita y muestra `Ingresando…` con spinner (`LoginCard.tsx:159-176`). Sin loading.tsx en `/super-admin/*` (Server Components, sin skeleton).
  - Confirmaciones destructivas: no aplica en este caso.
  - Feedback: sin toast; error de credenciales inválidas se muestra inline con `role="alert"` y texto `Email o contraseña incorrectos.` (mensaje genérico, `login/actions.ts:14,41,60`, `LoginCard.tsx:98-102`).
- **Validación de datos:**
  - DB: `system_admins.status='active'` (self-only vía `withSystemAdminContext`, `system-admin.guards.ts:70-84`). Side-effect: `recordLastLogin` actualiza `last_login_at`/`last_login_ip` con throttle de 15 min (`super-admin/layout.tsx:19-63`), dispara `system_admin.updated` en `audit_logs` vía trigger (comentario `layout.tsx:29-31`).
  - API/Action: `loginAction` (`login/actions.ts`) → `{status:'success', path:'/super-admin'}` y la card navega. Guard de página: `requireSystemAdmin()` (`system-admin.guards.ts:108-112`).
  - Externos: ninguno.
  - UI-sin-reload: no aplica (navegación con `redirect`/carga de página completa).
- **Evidencia (path:línea):** `src/app/(auth)/login/actions.ts:31-83`, `src/app/(auth)/login/LoginCard.tsx:47-105`, `src/modules/auth/auth.service.ts:191-219`, `src/modules/auth/system-admin.guards.ts:59-130`, `src/app/(super-admin)/super-admin/layout.tsx:65-88`.

---

## TG-HP-302 — Dashboard global `/super-admin`
- **Rol:** Super-admin.
- **Prerrequisitos:** sesión de super admin.
- **Flujo de navegación (UI steps):**
  1. `/super-admin`: título "Pulso", "Cómo viene la plataforma hoy y esta semana.".
  2. Secciones: actividad del período, "Pide atención", "Últimos 14 días", feed ("Reservas online", "Jugadores nuevos"), "Premios de referidos", "Plata", "Altas de la semana", el embudo del alta y la parte técnica (colas y "Últimos avisos de MercadoPago").
  3. Si una lectura falla o tarda, esa sección lo dice y el resto se ve.
- **Validación de datos:** solo lectura, salvo las acciones de premios de referidos.
- **Evidencia:** `src/app/(super-admin)/super-admin/page.tsx`, `_components/`.

---

## TG-HP-303 — Listado tenants `/super-admin/tenants` + filtros + paginación
- **Rol:** Super-admin.
- **Prerrequisitos:** al menos un complejo.
- **Flujo de navegación (UI steps):**
  1. `/super-admin/tenants`: título "Complejos", subtítulo "N complejos".
  2. "Buscar" (placeholder "Nombre o email") → "Filtrar".
  3. "Estado": `Todos`, `Prueba`, `Activo`, `Pago vencido`, `Suspendido`, `Bloqueado`, `Cancelado`, `Perdido`, `Eliminado`, `Plan no activo`, `Gratis (viejo)`, `Borrador`. No hay filtro de plan.
  4. "Limpiar" aparece con algún filtro.
  5. Columnas: Complejo, Estado, Última reserva, Reservas 7 días, Jugadores, Canchas facturadas, Ingreso mensual, Alta. Vacío: "No hay complejos que coincidan".
  6. Click en el nombre → detalle. Paginación de 20.
- **Validación de datos:** solo lectura (`listTenants`); navegación GET.
- **Evidencia:** `src/app/(super-admin)/super-admin/tenants/`, `src/modules/super-admin/tenants.service.ts`.

---

## TG-HP-304 — Detalle tenant `/super-admin/tenants/[id]`: 4 tabs
- **Rol:** Super-admin (system_admin)
- **Prerrequisitos:** Setup común 1-4. Tenant Demo (`00000000-0000-4000-8000-000000000001`).
- **Flujo de navegación (UI steps):**
  1. Desde `TG-HP-303`, click en el nombre del tenant, o ir directo a `/super-admin/tenants/00000000-0000-4000-8000-000000000001`.
  2. Header: link "Complejos" para volver, `h1` = nombre del complejo con su badge de estado y el email como subtítulo.
  3. Nav de 4 tabs vía querystring `?tab=`: `Resumen` (default), `Suscripción`, `Historial` (`?tab=actividad`), `Acciones` (`TAB_LABELS`, `page.tsx:43-48`, render condicional `page.tsx:125-130`).
  4. Tab **Resumen**: cards "Datos del complejo", "Actividad", "Soporte" (impersonar, TG-HP-313), "Ajustes de reservas", "Canchas (N)" y "Equipo (N)".
  5. Tab **Suscripción**: "Suscripción" o "Estado de la suscripción" y "Cobros y reintentos".
  6. Tab **Historial**: "Historial (N)" (25 por página) y "Últimas 10 reservas".
  7. Tab **Acciones**: forzar estado, reactivar, extender la prueba, canchas facturadas, ajustes, reset de contraseña y cancelar suscripción.
- **Comportamiento de componentes:**
  - Loading: `export const dynamic = 'force-dynamic'` (`page.tsx:36`); UUID inválido o tenant inexistente → `notFound()` (`page.tsx:71,73`).
  - Confirmaciones destructivas: no aplica en este caso (solo lectura de Resumen/Suscripción/Actividad).
  - Feedback: ninguno en estos 3 tabs (read-only).
- **Validación de datos:**
  - DB: `getTenantDetail()` (`tenants.service.ts:253-349`) — `tenants` vía `getDb()`, `tenant_subscriptions` vía `getWorkerDb()` (RLS+FORCE), `courts` vía `withTenantContext`, `staff` vía `listStaffRoster()`. `getTenantActivity()` solo se llama si `tab==='actividad'` (`page.tsx:78-84`), 100% dentro de `withTenantContext` sobre `audit_logs`/`bookings` (`tenants.service.ts:400-458`).
  - API/Action: ninguna en estos 3 tabs.
  - UI-sin-reload: NO — el cambio de tab y de página de actividad son `<Link>` con querystring (`?tab=`, `?actPage=`), navegación GET completa.
- **Evidencia (path:línea):** `src/app/(super-admin)/super-admin/tenants/[id]/page.tsx:38-133`, `.../_components/resumen-tab.tsx:12-157`, `.../_components/suscripcion-tab.tsx:11-82`, `.../_components/actividad-tab.tsx:12-140`, `src/modules/super-admin/tenants.service.ts:196-458`.

---

## TG-HP-305 — Forzar estado: SUSPENDER (`forceTenantStatusAction`, past_due→suspended)
- **Rol:** Super-admin (system_admin)
- **Prerrequisitos:**
  - Setup común 1-5 (incluye la fila en `tenant_subscriptions` del punto 5).
  - Tenant en estado `active` con transición previa a `past_due` **ya ejecutada** (vía este mismo panel, ver paso 1) y **gate temporal cumplido**: `transitionPastDueToSuspended` exige `dunning_started_at <= NOW() - 7 días` (`src/modules/billing/lifecycle.service.ts:150-160`, `PAST_DUE_TO_SUSPENDED_DAYS = 7` en `lifecycle.service.ts:21`). Forzar `active→past_due` deja `dunning_started_at = NOW()` (`lifecycle.service.ts:83`), así que suspender inmediatamente después FALLA. Fixture SQL previo (tras el paso 1 de abajo):
    ```sql
    UPDATE tenant_subscriptions SET dunning_started_at = NOW() - INTERVAL '8 days' WHERE tenant_id = '00000000-0000-4000-8000-000000000001';
    ```
- **Flujo de navegación (UI steps):**
  1. En el tenant Demo (`active`), tab `Acciones` → sección `Forzar transición de estado` (`ForceStatusSection.tsx:49-51`, descripción dinámica `Estado actual: Activo. Solo se ofrecen destinos válidos...`). Select `Estado destino` con opción `Pago vencido` (única disponible desde `active`, `FORCEABLE_TRANSITIONS.active = ['past_due']`, `support.service.ts:93`). Click `Forzar estado` (`ForceStatusSection.tsx:79-96`).
  2. Aplicar el fixture SQL de arriba sobre `tenant_subscriptions.dunning_started_at`.
  3. Recargar el tab `Acciones`. Select `Estado destino` ahora ofrece `Activo` y `Suspendido` (`FORCEABLE_TRANSITIONS.past_due = ['active','suspended']`, `support.service.ts:94`). Elegir `Suspendido` → click `Forzar estado`.
- **Comportamiento de componentes:**
  - Loading: botón `Forzar estado` deshabilitado mientras `pending` (único `pending` compartido de las 7 secciones, `support-actions-panel.tsx:61,63-73`).
  - Confirmaciones destructivas: NO aplica — `suspended` no está en `DESTRUCTIVE_TARGET_STATUSES = ['blocked','deleted']` (`support.schema.ts:13`), no exige escribir el nombre del tenant.
  - Feedback: NO hay toast global — texto inline `role="status"` dentro de la sección, verde en éxito / rojo en error (`FeedbackText.tsx:4-14`). Éxito: `` Estado forzado: 'past_due' → 'suspended'. `` (`actions.ts:135`).
- **Validación de datos:**
  - DB: `tenants.status` y `tenant_subscriptions.status` pasan a `'suspended'` (`lifecycle.service.ts:146-173`); `audit_logs` recibe DOS filas: `tenant.suspended` (`actorType='system'`, sin actor humano, `lifecycle.service.ts:166-172`) y `support.tenant.status_forced` con `actorId=<system_admin.id>`, `actorType='system'`, `before/after status` (`support.service.ts:273-276`).
  - API/Action: `forceTenantStatusAction` (`tenants/[id]/actions.ts:112-140`) → `{ success:true, message }`.
  - Externos: MP no se toca en esta transición (no cancela preapproval).
  - UI-sin-reload: `router.refresh()` tras éxito (`support-actions-panel.tsx:66-68`) — re-renderiza el Server Component sin recargar toda la página; además la action llama a `revalidateTenantPaths(tenantId)` → `revalidatePath('/super-admin/tenants')` + `revalidatePath('/super-admin/tenants/{id}')` (`actions.ts:71-74,132`).
- **Evidencia (path:línea):** `src/app/(super-admin)/super-admin/tenants/[id]/actions.ts:112-140`, `.../_components/support-actions/ForceStatusSection.tsx:33-118`, `src/modules/super-admin/support.service.ts:91-100,224-280`, `src/modules/billing/lifecycle.service.ts:75-104,146-173`.

---

## TG-HP-306 — Forzar estado: BLOQUEAR (destructiva — exige escribir nombre exacto)
`blocked` ya no es un destino forzable (nada nuevo cae ahí). El caso prueba la baja al plan no activo por mora vencida.

- **Rol:** Super-admin.
- **Prerrequisitos:** complejo `suspended` con `dunning_started_at` de 14 días o más:
  ```sql
  UPDATE tenant_subscriptions SET status='suspended', dunning_started_at = NOW() - INTERVAL '15 days' WHERE tenant_id = '00000000-0000-4000-8000-000000000001';
  UPDATE tenants SET status='suspended' WHERE id = '00000000-0000-4000-8000-000000000001';
  ```
- **Flujo de navegación (UI steps):**
  1. Tab `Acciones` → "Forzar transición de estado" ("Estado actual: Suspendido.").
  2. Elegir "Plan no activo" (`trial_expired`). No pide escribir el nombre.
  3. "Forzar estado" → "Estado forzado: 'suspended' → 'trial_expired'.".
- **Validación de datos:** `tenants.status` y `tenant_subscriptions.status` en `trial_expired`, `dunning_started_at` NULL, sin `scheduled_deletion_at`.
- **Evidencia:** `src/modules/super-admin/support.service.ts` (`FORCEABLE_TRANSITIONS`), `src/modules/billing/lifecycle.service.ts`, `tests/e2e/qa-happy-paths/super-admin/TG-HP-306.spec.ts`.

---

## TG-HP-307 — Reactivar tenant (`reactivateTenantAction`)
- **Rol:** Super-admin (system_admin)
- **Prerrequisitos:** Setup común 1-5. Tenant en un estado de `REACTIVATABLE_STATUSES = ['canceled','churned','blocked','past_due','suspended','trial_expired','free']` (`support.service.ts`) CON suscripción existente (`SubscriptionNotFoundError` si no, `support.service.ts:292`). Sirve como continuación de HP-306 (que deja `trial_expired`).
- **Flujo de navegación (UI steps):**
  1. Tab `Acciones`. La sección `Reactivar complejo` solo se renderiza si `canReactivate` (`subscription !== null && REACTIVATABLE_STATUSES.includes(tenant.status)`, `page.tsx:169-171`) — con el tenant `trial_expired` o `suspended` y suscripción presente, es visible.
  2. Título `Reactivar complejo`, descripción `Vuelve el tenant a 'active' (transitionToActiveFromAny): limpia dunning, cancelación y fecha de eliminación programada.` (`ReactivateSection.tsx:20-23`). Click botón `Reactivar` (`ReactivateSection.tsx:25-32`).
- **Comportamiento de componentes:**
  - Loading: botón deshabilitado durante `pending` compartido.
  - Confirmaciones destructivas: NO exige — es la acción "de rescate", sin confirmación de nombre.
  - Feedback: inline, texto `Complejo reactivado (estaba 'suspended').` (patrón `actions.ts:154`).
- **Validación de datos:**
  - DB: `tenants.status='active'`, `tenant_subscriptions.status='active'`, ventana de período nueva (`forcedPeriodWindow`: +30d mensual / +365d anual desde ahora, `support.service.ts:176-179`, `284-305`); `audit_logs`: `support.tenant.status_forced` con `metadata.reason='reactivated_by_support'` (`support.service.ts:297-301`) — mismo `action` que HP-305/306, se diferencia por `metadata.reason`.
  - API/Action: `reactivateTenantAction` (`tenants/[id]/actions.ts:144-158`).
  - Externos: ninguno (no toca MP).
  - UI-sin-reload: `router.refresh()` + `revalidatePath` lista/detalle (`actions.ts:153`).
- **Evidencia (path:línea):** `src/app/(super-admin)/super-admin/tenants/[id]/_components/support-actions/ReactivateSection.tsx:16-37`, `.../page.tsx:169-171`, `.../actions.ts:144-158`, `src/modules/super-admin/support.service.ts:102-109,282-305`.

---

## TG-HP-308 — Extender trial (`extendTrialAction`, 1–90 días)
- **Rol:** Super-admin (system_admin)
- **Prerrequisitos:**
  - Setup común 1-4. **El tenant Demo del seed E2E NO sirve tal cual**: se crea con `status='active'` (`scripts/seed-e2e.ts:164`), y la sección solo muestra el formulario con el complejo en `trialing` o `trial_expired`/`free` (en otro estado dice "Solo se puede extender con el complejo en trial o con la prueba vencida."). `'trialing'` tampoco es alcanzable como destino desde ningún estado vía `forceTenantStatusAction` (no aparece en ningún array de `FORCEABLE_TRANSITIONS`, `support.service.ts:91-100`) — no hay forma de llegar a `trialing` por UI. Fixture SQL directo requerido:
    ```sql
    UPDATE tenants SET status = 'trialing', trial_ends_at = NOW() + INTERVAL '3 days' WHERE id = '00000000-0000-4000-8000-000000000001';
    ```
- **Flujo de navegación (UI steps):**
  1. Tab `Acciones`, sección `Extender trial` (`ExtendTrialSection.tsx:22-24`). Con `canExtendTrial=true`, se ve el input `Días (1–90)` (default `7`, `ExtendTrialSection.tsx:18,33-44`).
  2. Cambiar el valor si se desea (ej. `14`) y click `Extender trial` y confirmar con `Extender`.
- **Comportamiento de componentes:**
  - Loading: botón deshabilitado durante `pending`.
  - Confirmaciones destructivas: no aplica.
  - Feedback: inline, éxito `` Trial extendido 14 días (vence AAAA-MM-DD). `` (`actions.ts:176`, fecha en formato `toISOString().slice(0,10)`).
- **Validación de datos:**
  - DB: `tenants.trial_ends_at = max(now, fin_actual) + days` (`support.service.ts:190-220`); `audit_logs`: `support.tenant.trial_extended` con `{days, before:{trialEndsAt}, after:{trialEndsAt}}` (`support.service.ts:212-216`).
  - API/Action: `extendTrialAction` (`tenants/[id]/actions.ts:162-181`); Zod `extendTrialInputSchema` = `{tenantId, days: int 1-90}` (`support.schema.ts:27-30`); fuera de rango → `{success:false, error}` con el mensaje del schema ("La extensión debe ser de al menos 1 día." o "La extensión no puede superar los 90 días.") (`actions.ts:167-169`).
  - Externos: ninguno.
  - UI-sin-reload: `router.refresh()` + `revalidatePath` (`actions.ts:173`).
- **Evidencia (path:línea):** `src/app/(super-admin)/super-admin/tenants/[id]/_components/support-actions/ExtendTrialSection.tsx:17-61`, `.../actions.ts:162-181`, `src/modules/super-admin/support.schema.ts:27-30`, `src/modules/super-admin/support.service.ts:190-220`.

---

## TG-HP-309 — Corregir canchas facturadas (`changeBilledCourtsAction`)
- **Rol:** Super-admin (system_admin). Complejo con suscripción `active`.
- **Flujo:** ficha del complejo, tab `Acciones` → sección `Corregir canchas facturadas` → cambiar `Canchas facturadas` → `Corregir canchas` → el diálogo muestra cantidad y monto de antes y después → `Confirmar cambio` → `Canchas facturadas corregidas, sin cobro.` No se puede bajar por debajo de las canchas online.
- **DB:** `tenant_subscriptions.billed_courts` + `audit_logs` (`support.tenant.plan_changed`). Con suscripción de Mercado Pago, actualiza el monto recurrente.
- **Reemplaza** al caso "Cambiar plan", que se retiró junto con los planes por tamaño.
- **Test:** `tests/e2e/qa-happy-paths/super-admin/TG-HP-309.spec.ts`.

---

## TG-HP-310 — Cancelar suscripción (`cancelSubscriptionAction`, destructiva: nombre + motivo 3–500)
- **Rol:** Super-admin (system_admin)
- **Prerrequisitos:** Setup común 1-5. Tenant con suscripción activa (ej. tras HP-307, tenant `active` con `tenant_subscriptions` presente).
- **Flujo de navegación (UI steps):**
  1. Tab `Acciones`, sección `Cancelar suscripción` (`CancelSection.tsx:27-29`, visible si `hasSubscription`).
  2. Completar textarea `Motivo (obligatorio)` (`CancelSection.tsx:38-47`), ej. `Solicitado por el dueño vía soporte telefónico.` (mín. 3 caracteres).
  3. Bloque rojo de confirmación: `Acción destructiva. Escribí el nombre exacto del complejo (<b>E2E Complejo Demo</b>) para confirmar:` (`CancelSection.tsx:49-52`). Escribir `E2E Complejo Demo`.
  4. Botón `Cancelar suscripción` (rojo) se habilita recién con motivo ≥3 chars Y nombre exacto (`CancelSection.tsx:64-66`). Click.
- **Comportamiento de componentes:**
  - Loading: mismo `pending` compartido.
  - Confirmaciones destructivas: SÍ — nombre exacto (re-validado server-side: `confirmNameMatches`, `actions.ts:220-222` → `CONFIRM_MISMATCH`) + motivo 3-500 chars (`cancelSubscriptionInputSchema`, `support.schema.ts:54-58`, errores "Contá el motivo de la cancelación (mínimo 3 caracteres)." y "Máximo 500 caracteres", `actions.ts:213-215`).
  - Feedback: inline, éxito `` Suscripción cancelada. Acceso hasta DD/MM/AAAA. `` (sin acceso por delante: `` Suscripción cancelada. El plan quedó no activo. ``) (`actions.ts:234`).
- **Validación de datos:**
  - DB: `tenants.status`/`tenant_subscriptions.status='canceled'`, `canceled_at=NOW()`, `cancellation_reason` seteado, período pagado se conserva intacto (`lifecycle.service.ts:271-302`); `audit_logs`: `support.tenant.status_forced` con `{reason, before:{status}, after:{status:'canceled'}}` (`support.service.ts:400-404`).
  - API/Action: `cancelSubscriptionAction` (`tenants/[id]/actions.ts:208-239`).
  - Externos (MP): `billingCancel()` llama `gateway.cancelPreapproval(mp_subscription_id)` SI existe (`billing.service.ts:430-443`) — con el tenant Demo del seed (`mp_subscription_id` NULL por defecto) esta rama no se ejerce salvo que se haya seteado en un paso anterior (ej. HP-309 con `mp_subscription_id` presente). Tolera "ya cancelado en MP" sin romper (`billing.service.ts:438-442`).
  - UI-sin-reload: `router.refresh()` + `revalidatePath` (`actions.ts:231`).
- **Evidencia (path:línea):** `src/app/(super-admin)/super-admin/tenants/[id]/_components/support-actions/CancelSection.tsx:17-88`, `.../actions.ts:68-69,208-239`, `src/modules/super-admin/support.schema.ts:54-58`, `src/modules/super-admin/support.service.ts:387-408`, `src/modules/billing/billing.service.ts:421-475`.

---

## TG-HP-311 — Editar settings de soporte (`updateTenantSettingsAction`, campos whitelisteados)
- **Rol:** Super-admin (system_admin)
- **Prerrequisitos:** Setup común 1-4 (no depende de `tenant_subscriptions`). Tenant Demo activo.
- **Flujo de navegación (UI steps):**
  1. Tab `Acciones`, sección `Editar settings del complejo`, descripción `Solo campos whitelisteados (los mismos que el admin edita en su panel). Nunca JSON libre.` (`SettingsSection.tsx:37-39`).
  2. Checkboxes: `Requiere seña`, `Acepta efectivo`, `Acepta transferencia`, `Acepta MercadoPago`, `Permite reserva online` (`SettingsSection.tsx:28-34,42-54`).
  3. Inputs numéricos: `% de seña (0–100)`, `Anticipación (días, 1–60)` (`SettingsSection.tsx:56-104`).
  4. Cambiar, ej., `Anticipación` de `6` a `10` → click `Guardar settings` (`SettingsSection.tsx:105-114`).
- **Comportamiento de componentes:**
  - Loading: botón deshabilitado durante `pending`.
  - Confirmaciones destructivas: no aplica.
  - Feedback: inline, éxito `Settings actualizados.` (`actions.ts:259`).
- **Validación de datos:**
  - DB: `settingsPatchSchema` es `z.strictObject` — SOLO acepta `requires_deposit`, `deposit_percentage` (0-100), `cancellation_policy`, `accepts_cash/transfer/mercadopago`, `allow_online_booking`, `booking_advance_days` (1-60); cualquier campo extra lo rechaza (`support.schema.ts:65-90`). `updateTenantSettingsForSupport` hace lee-mergea-escribe sobre `tenants.settings` (JSONB) vía `updateTenantSettings()` — NO ATÓMICO con el audit log siguiente (comentario explícito, `support.service.ts:428-430`); `audit_logs`: `support.tenant.settings_updated` con `{before, after}` por campo tocado (`support.service.ts:433-437`).
  - API/Action: `updateTenantSettingsAction` (`tenants/[id]/actions.ts:243-263`); patch vacío o campo no whitelisteado → `{success:false, error:'Datos inválidos: solo campos whitelisteados de settings.'}` (`actions.ts:247-249`).
  - Externos: ninguno.
  - UI-sin-reload: `router.refresh()` + `revalidatePath` (`actions.ts:258`).
- **Evidencia (path:línea):** `src/app/(super-admin)/super-admin/tenants/[id]/_components/support-actions/SettingsSection.tsx:24-119`, `.../actions.ts:243-263`, `src/modules/super-admin/support.schema.ts:65-90`, `src/modules/super-admin/support.service.ts:412-439`.

---

## TG-HP-312 — Reset password de un staff (`resetStaffPasswordAction`)
- **Rol:** Super-admin (system_admin)
- **Prerrequisitos:** Setup común 1-4. Un miembro de staff ACTIVO del tenant target (el seed E2E crea `E2E Admin` como admin activo, `scripts/seed-e2e.ts:228-235`; email en `E2E.adminEmail`).
- **Flujo de navegación (UI steps):**
  1. Tab `Acciones`, sección `Resetear contraseña de staff`, descripción `Genera una contraseña temporal para un miembro del complejo (soporte telefónico). El titular entra con la temporal y el sistema lo obliga a cambiarla. Solo staff activo de este complejo.` (`ResetPasswordSection.tsx:21-23`).
  2. Completar input `Email del staff` (placeholder `staff@complejo.com`, `ResetPasswordSection.tsx:27-38`) con el email del staff admin del tenant.
  3. Click `Resetear contraseña` (`ResetPasswordSection.tsx:39-51`, deshabilitado si el email está vacío).
- **Comportamiento de componentes:**
  - Loading: botón deshabilitado durante `pending` o email vacío.
  - Confirmaciones destructivas: no aplica.
  - Feedback: inline, éxito con la password en texto plano: `` Contraseña temporal: TG-xxxxxxxxxx — dictásela al titular. Deberá cambiarla al entrar. `` (`actions.ts:372`, formato `TG-<10 hex>`, `generateTempPassword`, `actions.ts:296-298`).
- **Validación de datos:**
  - DB: valida que el email sea miembro ACTIVO de ESE tenant (`tenant_staff_members.is_active=true` JOIN `staff_users.email`, `actions.ts:318-335`) → si no, `Ese email no es un miembro activo del complejo.` (`actions.ts:333-335`). Busca la cuenta auth por email vía `listUsers` paginado (`findAuthUserByEmail`, `actions.ts:278-293`) → si no existe, `No se encontró la cuenta de acceso para ese email.` (`actions.ts:339-341`). `audit_logs`: `support.user.password_reset` con `{staff_email, system_admin_email}` (`actions.ts:353-364`).
  - API/Action: `resetStaffPasswordAction` (`actions.ts:307-374`).
  - Externos: Supabase Admin API (`createAdminClient().auth.admin.updateUserById`) setea `password` + `app_metadata.force_password_change=true` (`actions.ts:337,343-351`). El staff con `force_password_change=true` es forzado a `/reset-password` en su próximo login (`login/actions.ts:76-79`) o dentro del layout admin (`admin/layout.tsx:52-55`).
  - UI-sin-reload: `router.refresh()` + `revalidatePath` (`actions.ts:369`).
- **Evidencia (path:línea):** `src/app/(super-admin)/super-admin/tenants/[id]/_components/support-actions/ResetPasswordSection.tsx:16-57`, `.../actions.ts:267-374`, `src/app/(auth)/login/actions.ts:76-79`, `src/app/(admin)/layout.tsx:52-55`.

---

## TG-HP-313 — Impersonar (`startImpersonationAction`) → `/dashboard` → detener (`stopImpersonationAction`)
- **Rol:** Super-admin (system_admin)
- **Prerrequisitos:** Setup común 1-4. Tenant con al menos un admin activo (proxy de FKs, `getFirstActiveAdminStaffUserId`) — el tenant Demo cumple (`E2E Admin`).
- **Flujo de navegación (UI steps):**
  1. Tab `Resumen` → `Card` `Soporte`. Botón `Entrar como este complejo` (ícono `LogIn`, `impersonate-button.tsx:49-59`).
  2. Se abre el diálogo `Entrar como "E2E Complejo Demo"` ("Vas a operar el panel del complejo como si fueras su staff.", "Todas tus acciones quedan auditadas a tu nombre de super admin.") → "Entrar".
  3. Redirect a `http://localhost:3000/dashboard`.
  4. En `/dashboard` aparece el banner rojo fijo (`role="alert"`): `` Impersonando a E2E Complejo Demo: todas las acciones se auditan como super admin. `` con botón `Salir de impersonación` (`impersonation-banner.tsx:15-41`).
  5. Click `Salir de impersonación` → `stopImpersonationAction` (form action, sin JS) → redirect a `/super-admin/tenants/{tenantId}` (`tenants/[id]/actions.ts:479`, vuelve al detalle del tenant que se estaba impersonando).
- **Comportamiento de componentes:**
  - Loading: el propio del `ConfirmDialog`.
  - Confirmaciones destructivas: `ConfirmDialog` sin frase (no es el patrón de nombre exacto); la action NO re-valida esta confirmación server-side (no hay campo `confirm` en el payload de `startImpersonationAction`, solo `tenantId`, `tenants/[id]/actions.ts:384-392`).
  - Feedback: solo en error (ej. sin admin activo) se muestra texto rojo bajo el botón (`impersonate-button.tsx:64`); en éxito no hay feedback visible porque `redirect()` interrumpe antes.
- **Validación de datos:**
  - DB: `getFirstActiveAdminStaffUserId(id)` — si no hay admin activo, `{success:false, error:'El complejo no tiene un administrador activo: no se puede impersonar.'}` SIN emitir cookie (`actions.ts:397-406`). `audit_logs`: `support.impersonation.started` con `{impersonated_tenant_id, system_admin_email}` (`actions.ts:408-422`) ANTES de emitir la cookie. Al salir: `support.impersonation.ended` (`actions.ts:455-475`, best-effort — un fallo de audit no bloquea el borrado de cookie).
  - API/Action: `startImpersonationAction(tenantId)` (`actions.ts:384-444`) — SIEMPRE `redirect('/dashboard')` en éxito (nunca retorna `{success:true}`, `actions.ts:443`). `stopImpersonationAction()` (`actions.ts:455-480`) — retorna `void`, siempre redirige.
  - Externos: cookie firmada `tg_sa_impersonate` (HMAC SHA-256, `httpOnly`, `sameSite:lax`, `maxAge = IMPERSONATION_TTL_MS/1000 = 3600s`, `actions.ts:427-440`, `impersonation-cookie.ts`). El layout admin (`src/app/(admin)/layout.tsx:21-47`) detecta la cookie y salta el hard-lock de billing (tenant suspendido/blocked igual entra impersonado, comentario `admin/layout.tsx:17-20`).
  - UI-sin-reload: NO — ambos pasos son `redirect()` de servidor (Server Action), navegación completa.
- **Evidencia (path:línea):** `src/app/(super-admin)/super-admin/tenants/[id]/_components/impersonate-button.tsx:21-67`, `src/components/layout/impersonation-banner.tsx:15-41`, `src/app/(super-admin)/super-admin/tenants/[id]/actions.ts:384-480`, `src/app/(admin)/layout.tsx:16-47`, `src/shared/security/impersonation-cookie.ts`.

---

## TG-HP-314 — Mostrar la demo de un borrador del modo venta, sin escribir nada
- **Rol:** Super-admin (system_admin)
- **Prerrequisitos:** Setup común 1-4. El spec siembra su propio borrador por SQL (`status='draft'`, sin canchas) y lo borra al terminar. `E2E_SUPERADMIN_EMAIL` pisa el super admin de la fixture para correrlo contra un dev server que tiene otro en `SYSTEM_ADMIN_EMAILS`.
- **Flujo de navegación (UI steps), a 390 px:**
  1. `/super-admin/venta/{id}/demo`. Barra de la demo: `Salir de la demo` (X), `Jugador` / `Dueño`, `Reiniciar`. Aviso: `Canchas y precios de ejemplo. Faltan en el borrador.`
  2. Jugador: ficha real del portal. Elegir mañana y la primera hora libre → `Reservar` en la barra `Tu turno` → pantalla `Confirmá tu turno` → `Tu nombre` → `Confirmar reserva` → `¡Reserva confirmada!`.
  3. `Ver cómo le llega al dueño` → aviso `Te llegó un mail` con el asunto real del mail al complejo, y el turno en la grilla de ese día.
  4. Navegación del panel → `Caja` → `Turnos y señas`.
  5. `Jugador` → `Cómo llegar`: no navega ni abre ventana; aviso `En la demo esto no se abre.` (debajo de la barra de la demo).
  6. `Reiniciar` → vuelve a la noche de ejemplo, sin la hora elegida en la URL.
- **Validación de datos:**
  - Red: mientras se usa la demo, el navegador solo pide archivos propios (`GET` a `/_next/…`, fuentes e imágenes del mismo origen). Ningún `/api`, POST ni otro dominio.
  - DB: el borrador sigue con 0 filas en `bookings`, `cash_flows` y `audit_logs`.
  - Negativo: una sesión de staff sin super admin va a `/login`.
- **Evidencia (path:línea):** `src/app/(super-admin)/super-admin/venta/[id]/demo/page.tsx`, `src/app/(super-admin)/super-admin/venta/_demo/DemoApp.tsx`, `src/app/(super-admin)/super-admin/venta/_demo/demo-guard.ts`, `src/modules/sales-demo/`.

---

## GAPS

1. **Login del super-admin: resuelto** (lleva a `/super-admin`).
2. **MFA TOTP no se exige** en `resolveSystemAdmin()`; los casos no dependen de eso.
3. **Fixture de suscripción: resuelto** (el seed inserta la fila).
4. **Borradores de complejos:** existe `/super-admin/tenants/nuevo`; no tiene caso propio acá.
