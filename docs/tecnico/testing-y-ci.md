---
tema: Testing y CI
verificado: 2026-12-26
codigo:
  - .github/workflows/
  - .github/actions/
  - package.json
  - vitest.config.ts
  - vitest.unit.config.ts
  - vitest.storybook.config.ts
  - vitest.mutation.config.ts
  - stryker.config.mjs
  - playwright.config.ts
  - tests/
  - .storybook/
  - src/test/
  - scripts/test-audit/
  - scripts/audit-campos/
  - scripts/seed-e2e.ts
  - scripts/replay-mp-webhook.ts
  - scripts/semgrep.mjs
  - scripts/verify-story-coverage.mjs
  - scripts/storybook-qa.mjs
  - .semgrep/rules/
  - .dependency-cruiser.mjs
  - src/modules/payments/mock-mp.ts
  - src/modules/payments/webhook-auth.ts
---

# Testing y CI

> Fuente de verdad sobre testing y CI. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

Es todo lo que protege al producto antes de que un cambio llegue a producción: los tests (unitarios, de integración, de aislamiento entre complejos, de navegador), Storybook como banco de pruebas de la UI, la regresión visual y los chequeos automáticos de GitHub que un PR tiene que pasar para mergear a `main`. Se testea lo que toca plata, datos o confianza (doble reserva, fuga entre complejos, cobro duplicado), con pocos tests de alta fidelidad antes que muchos frágiles.

## Cómo funciona hoy

### El candado de `main`

- Desde 2026-12-03 hay un ruleset de GitHub, "main: CI en verde", que exige seis checks por nombre: `Lint & Types`, `Unit Tests`, `Integration & Isolation (BLOCKING)`, `Stories (BLOCKING)`, `E2E Tests` y `Regresión visual`. No pide aprobaciones ni que la rama esté al día.
- El ruleset vive en GitHub, no en el repo: los nombres tienen que coincidir con los `name:` de los jobs en `.github/workflows/ci.yml`. Renombrar un job obliga a actualizar el ruleset o todos los PRs quedan esperando.
- Un admin podría saltearlo desde la pantalla del PR, pero **nunca se hace sin OK explícito del dueño** (ni `--admin`).
- Un job salteado cuenta como aprobado. Dos PRs verdes por separado pueden romper `main` al juntarse: cuando dos PRs tocan el mismo archivo en la misma ventana se lee el diff combinado, y en una tanda sobre la misma función hay que resolver el conflicto dejando las dos lecturas bajo el lock.
- Lo que se bloquea es el **merge**. El deploy a producción (web, worker y migraciones) sale al mergear y no espera al CI de `main`.
- Los PRs que abre `sentry-triage-pr.yml` usan `GITHUB_TOKEN` y GitHub no les dispara el CI: hay que cerrarlos y reabrirlos. Un PR cuya base no es `main` tampoco dispara `ci.yml`. Ningún workflow debe aprobar PRs (`security.yml` tiene un job que lo vigila).

### Los jobs de `ci.yml` (.github/workflows/ci.yml)

Dispara en push a `main` (y `claude-code`), en PRs a `main` y a mano. Sin `continue-on-error`, salvo el paso de instalar dependencias de sistema de Playwright.

| Job (nombre del check) | Qué corre |
|---|---|
| `Lint & Types` | `pnpm format:check`, `pnpm lint` (con 4 GB de memoria), `pnpm typecheck`, `pnpm knip` |
| `Unit Tests` | `pnpm test` (`vitest run --config vitest.unit.config.ts`: `tests/unit` y `src`, en paralelo) |
| `Stories (BLOCKING)` | Agrega 3 shards x 2 temas (claro/oscuro) de `pnpm test:storybook:ci`; falla si algún shard falla |
| `Integration & Isolation (BLOCKING)` | Postgres 17 con las migraciones aplicadas por `psql`; `pnpm test:integration`, `pnpm test:isolation` y `pnpm test:isolation:rol-real` |
| `E2E Tests` | Solo los `@critical` en chromium. Depende de lint, unit e integración |
| `Regresión visual` | Las 11 fotos (ver más abajo). Depende de lint y unit; corre en paralelo con integración y e2e |
| `Docs` (no obligatorio) | `scripts/docs/check-docs.mjs` (local: `pnpm docs:check`): falla si un doc cita archivos que no existen o vuelve a citar la documentación borrada; en PRs además avisa, sin fallar, qué docs cubren código que cambió |

Los otros workflows **no** son check obligatorio de `main`: `security.yml` (gitleaks y `pnpm audit --prod --audit-level=high`: corren pero no bloquean; un rojo que la rama no causó igual se mira, porque una ejecución remota de código sobre producción se arregla siempre), `semgrep.yml`, `dependency-cruiser.yml`, `react-doctor.yml`, `indexnow.yml`, `db-migrate.yml`. `mobile.yml` controla la app (`mobile/`): formato, lint, tipos y armado del JavaScript para iPhone y Android; corre solo si el PR toca `mobile/` o su contrato. `visual-baseline.yml` es manual.

Los checks obligatorios de `main` se leen del ruleset, no de la API de branch protection (que puede devolver vacío).

### Antes de dar por terminado un cambio

Los cuatro comandos del check `Lint & Types`:

- `pnpm format:check` (oxfmt; no `pnpm format`, que reescribe).
- `pnpm lint` (Oxlint + ESLint híbrido sobre `src/`, `tests/` y `scripts/`; ESLint guarda caché en `node_modules/.cache/eslint/`, así que desde la segunda corrida en el mismo checkout solo vuelve a mirar lo que cambió).
- `pnpm typecheck`.
- `pnpm knip` (un export usado solo en su propio archivo voltea el job).

Un bump de framework se verifica con `pnpm build`, no con la suite: los tests corren contra el código fuente y no ven el pipeline de build. Para un parche de seguridad se editan solo las restricciones necesarias y se corre `pnpm install` (no `pnpm update <paquete>`, que refresca todo el rango); se verifica con `pnpm why playwright-core` que haya una sola versión.

`scripts/audit-verify.sh` (juez inmutable de las auditorías) corre solo typecheck, lint y `pnpm test`: **no es una verificación completa** (no corre format, knip, integración, stories ni e2e).

### Comandos (package.json)

- Desarrollo: `pnpm dev` (localhost:3000), `pnpm supabase:start|stop|reset`, `pnpm jobs:start`, `pnpm db:studio`.
- Tests: `pnpm test` (unit, `tests/unit` y `src`, sin base), `test:integration`, `test:isolation`, `test:isolation:rol-real`, `test:e2e`, `test:e2e:ci`, `test:e2e:cross-browser`, `test:e2e:flake-detect`, `test:storybook` (y `:ci`, `:dark`), `qa:storybook`, `qa:coverage`.
- Utilitarios: `e2e:seed`, `webhook:replay`, `stress:bookings`, `docs:check`.
- `test:bot-bench` (`tests/bot-bench`) es un banco de pruebas del bot de WhatsApp que usa los clientes de OpenAI y Anthropic; no es parte de `pnpm test` ni del CI.
- No existen `test:unit`, `test:watch`, `test:coverage` ni `db:bootstrap`.
- Supabase local: base en :54322, API en :54331, Inbucket (mails) en :54324. Una migración nueva se aplica con `pnpm supabase:reset`.

### Vitest (vitest.config.ts, vitest.unit.config.ts, tests/setup.ts)

- Vitest `5.1.2`. `vitest.config.ts`: `pool: 'threads'`, `maxWorkers: 1` e `isolate: false`, un solo thread y archivos en serie, porque la integración y el aislamiento comparten Postgres y RLS. Cualquier `vitest run` que no diga otra config corre así. `unstubEnvs` y `unstubGlobals` en `true`. Excluye `tests/e2e`, worktrees y `.stryker-tmp`. No tiene bloque `coverage` ni umbrales: el 100 % de cobertura no garantiza que el software funcione.
- `pnpm test` usa `vitest.unit.config.ts`, que parte de la anterior: solo `tests/unit` y `src` (su `include` deja afuera la integración aunque se corra sin filtro), `maxWorkers: '50%'` (8 en una notebook de 16 hilos, 2 en el runner de CI) y `tests/environment-sequencer.ts`, que ordena la cola agrupando por entorno (`node` y `happy-dom`). Con `isolate: false` Vitest reusa un worker solo si el archivo siguiente pide el mismo entorno; con su orden por defecto, que los mezcla, tiraba el worker casi en cada archivo. Medido el 2026-12-19 en la notebook del dueño con la máquina tranquila: en serie 368 s; 8 workers con el orden de Vitest 351 s (y seis veces la CPU); 8 workers agrupados 124-158 s. 16 workers tardaba más que 8 y dejaba la máquina sin memoria.
- **Un test no mide con un reloj corto algo que se estira con la máquina ocupada.** En paralelo (o con otras sesiones cargando la máquina) la primera carga de un módulo pesado tarda segundos: un import grande dentro del primer `it` se come los 10 s del test, y un `next/dynamic` dentro de un `waitFor`/`findBy` se come su segundo. El módulo se precarga en un `beforeAll` (`await import(...)`), que corre contra el `hookTimeout` de 30 s, y el test mide solo lo suyo. Ejemplos: `impersonation-actions.test.ts`, `staff-actions.test.tsx`, `abonados-list.test.tsx`. Una espera fija ("dormir 20 ms y mirar") se cambia por la señal real de que terminó (por ejemplo `Sentry.flush()` en `sentry-early-errors.test.ts`). No se sube el timeout para taparlo: eso fue lo que hizo crecer el de `abonados-list` de 1 s a 25 s.
- `tests/setup.ts` hace `vi.resetModules()` por archivo y repone `process.env` al final de cada uno.
- La config de Storybook es aparte (`vitest.storybook.config.ts`); `vitest.config.ts` nunca tiene key `browser`.
- Los tests de componentes usan happy-dom `^21.0.4`. `form.requestSubmit()` sin botón arma el submitter con el form mismo (el estándar da `null`) y React 19.3 se cae: `tests/setup.ts` lo normaliza. Deuda conocida: los archivos de happy-dom comparten el `window`, y con `--sequence.shuffle.files` fallan 6 tests en 2 archivos (`court-list-photo-gaps.test.tsx`, `rival-voy-leave-component.test.tsx`); si aparece un rojo en CI que solo se explica por orden, mirar eso primero. El conteo de 6 no se re-midió en serie; con 8 workers y tres semillas (1111, 2222, 3333) no apareció ninguno (2026-12-19).
- Los unit no tocan una base real. La regla "nunca importan de `shared/db`" **no se cumple** al pie de la letra: unos 177 archivos de `tests/unit` importan `@/shared/db` (casi todos mockeando el módulo o importando solo tipos). Si un test necesita DB para ser válido, es de integración (PostgreSQL real con las mismas migraciones, RLS y triggers).
- Con Vitest 3 en adelante `typecheck` detecta lo que el runtime deja pasar (por ejemplo los genéricos de `vi.fn`): correr solo `pnpm test` no alcanza.
- Cantidad de tests: ronda unos 700 archivos entre `tests/unit` y `src`, unos 200 de integración y unos 100 specs e2e (60 en `qa-happy-paths`). Se mueve con cada PR: no copiar números, usar el comando.

### Integración y aislamiento entre complejos

- Los tests de aislamiento son **bloqueantes**: `tests/integration/isolation.test.ts` (SELECT, INSERT, UPDATE y DELETE cross-tenant, y el caso sin contexto da 0 filas) y `test:isolation:rol-real` (`isolation-app-role`, `mis-reservas-app-role`, `rival-db-app-role`, `rival-link-grid-app-role` y otros, con LOGIN real del rol `turnogol_app`). Si fallan es un incidente de seguridad: se bloquea el merge y se escala.
- `tests/integration/rival-link-grid-app-role.test.ts` es la prueba obligatoria de RIVAL Fase 1 con el rol real `turnogol_app`: comprueba que el `ON DELETE SET NULL` de `rival_matchdays.booking_id` funciona cuando el panel borra turnos vinculados a partidos (`cancelAbonado`, turnos cargados a mano). Corre con `pnpm test:isolation:rol-real`, no con `test:integration`. Si falla, la entrega no sale.
- `isolation.test.ts` también cubre `player_favorites` (fail-safe cross-tenant) y `feature_flags` y `reviews` (fail-safe de lectura global). Las tablas `push_subscriptions` y `push_send_log` siguen en la base aunque el push web se eliminó el 2026-12-01; el único código vivo es el barrido de retención. Se retiran con expand & contract (tarea técnica aparte).
- El DSN de los tests es superusuario: un SELECT de verificación ve filas que producción (rol `turnogol_app` con RLS) no vería. Por eso: seeds, fixtures y `TRUNCATE` con `adminSql()`; asserts por tenant con `asApp(tenantId, tx)` (siempre rollback); cuando el bug depende de atributos de sesión, LOGIN real más un tripwire de `current_user`. `withTenantContext` solo setea el GUC y hereda el rol de la conexión, así que un `SET LOCAL ROLE` no es el camino de producción: el arnés con LOGIN real es `isolation-app-role.test.ts` (bloqueante; usa `TEST_ADMIN_DATABASE_URL` para sembrar). Se quedan en `adminSql()` las lecturas cross-tenant a propósito, las tablas globales y las deny-all.
- Los permisos de `turnogol_app` salen únicamente de las migraciones. `ensureRoles` (`tests/helpers/tenant.ts`) solo crea los roles si faltan y da membresía al superusuario, USAGE sobre `public` y el otorgamiento masivo a `authenticated`. Si la base local no tiene las migraciones, el caso 0.2 del arnés del rol real se pone rojo. Un arnés de seguridad no puede derivar su criterio del sistema que audita, y toda suite de seguridad necesita su prueba de mutación antes de creerle al verde.
- Después de `pnpm supabase:reset`, `turnogol_app` y `turnogol_worker` quedan `NOLOGIN` a propósito (el error 28P01 parece contraseña mala; los tests siguen verdes porque entran como superusuario). Hay que restaurar los roles con `pnpm bootstrap:local-roles` antes de correr integración y aislamiento del rol real. Si la API local da 502 tras el reset: `docker restart supabase_kong_TurnoGol`. En Windows, si nada escucha en :543xx, WinNAT reservó el rango (`net stop winnat` en consola de administrador). Esto es de entorno local y no se verifica desde el repo.
- **Peligro: truncar la base local.** Correr integración, o vitest con un filtro de palabra como `rival`, sin las variables de una base descartable cae al default :54322 y `cleanupAll()` la trunca (`TRUNCATE CASCADE`): vació la base local el 2026-10-22, 2026-11-06, 2026-11-17 y 2026-12-05. Defensa: usar una base aparte (`CREATE DATABASE` más las migraciones de `src/shared/db/migrations`) apuntada con `TURNOGOL_TEST_ENV_FILE` (la lee `tests/setup.ts`); filtrar siempre por carpeta (`tests/unit/...`); en contratos de implementadores está prohibido correr `tests/integration/**`. En Windows, `TaskStop` sobre vitest o tsc deja vivo el proceso node (el de integración sigue truncando): cerrar solo el del propio worktree con `taskkill /PID <id> /T /F`. Esto último viene de la experiencia del dueño y de la herramienta, no se comprueba en el repo.
- `tests/unit/migrations-mirror-sync.test.ts` falla si los dos árboles de migraciones (`src/shared/db/migrations` y `supabase/migrations`) se separan: espejo faltante o huérfano, nombre fuera de convención, contenido distinto, hueco o duplicado en la numeración.
- `tests/integration/schema-drift.test.ts` compara Drizzle contra la base (tablas, columnas, enums, ausencia de índices de expresión no-leakproof bajo RLS, y que todo índice declarado en Drizzle exista en la DB; el chequeo de índices es en **una sola** dirección). Una migración con `DROP INDEX` debe borrar también su declaración en `src/shared/db/schema`. Un drift rojo por una columna que no está en ningún archivo es basura de la DB local (el CI aplica desde cero). Un `tuple concurrently updated` en integración es una carrera de GRANT en Supabase local: usar `--retry=3`.
- La garantía anti-doble-reserva la dan los tests de carrera del CI (`race-double-booking`, `race-double-payment`, `race-admin-vs-online`, `race-abonado-vs-individual`, `race-expiry-vs-confirm`, `booking-physical-overlap`, `concurrent-cancellation`, `mp-webhook`, `mp-webhook-idempotency-massive`, todos en `tests/integration/`), no el stress test manual (`pnpm stress:bookings`), que no es gate de deploy. El gate real es el job `Integration & Isolation` completo; los archivos que doc16 nombraba (`booking-concurrency`, `rls-policies`, `payment-webhook`, `booking-flow`, `abonado-flow`, `billing-lifecycle`) no existen con esos nombres.
- `tests/integration/pricing-sync.test.ts` compara los parámetros de `pricing.ts` y del catálogo web (`plans-data`) con los planes activos de la base, para detectar deriva conjunta de código y migración. Hoy asume un plan activo con `slug=turnogol`: es lo que dejan las migraciones en una base nueva, porque la 117 crea `turnogol-por-cantidad` inactivo. Los montos que afirma son los de ese catálogo anterior, no los del precio por cantidad (ver "No decidido").
- Para referidos tienen que existir tests de: soporte que fuerza `active` no da premio; webhook y reconcile sobre el mismo pago dan un solo premio; un referidor con suscripción en MP nunca se extiende solo; el tope de premios es `REFERRAL_REWARD_CAP` (6); un código vencido no se premia. Hay `tests/integration/referrals*.test.ts` y unit de `referral-reward` (no se comprobó escenario por escenario).

### Mercado Pago en tests y desarrollo

- Los servicios externos (MercadoPago, Resend, Supabase Auth) se acceden por interfaces con inyección de dependencias: `PaymentGateway` con `MercadoPagoGateway`, `LocalMockGateway` (entorno) y el `MockGateway` compartido de los tests.
- `MP_MOCK_MODE=1` activa `LocalMockGateway` (src/modules/payments/mock-mp.ts): checkout local en `/mock-mp/checkout` (botones aprobado, rechazado y cancelar) y webhook procesado inline, sin pg-boss. Está **hard-gateado**: `computeMpMockEnabled` exige `MP_MOCK_MODE=1` e `isNonProductionRuntime` (`NODE_ENV` distinto de production, o `VERCEL_ENV=preview`). Ese gate no se debe "arreglar".
- Los ids mock tienen forma `MOCK-APPROVED-<bookingId>` / `MOCK-REJECTED-<bookingId>`. `getPaymentStatus` lee `bookings.deposit_amount` con `getWorkerDb` (existe solo fuera de producción) y devuelve estado `pending` con monto 0 si el id no tiene formato mock.
- En mock, `verifyWebhookSignature` devuelve `true` sin verificar nada: ese modo no ejercita la firma ni el bypass secret, solo la lógica de negocio.
- Nunca se llama a la API real de MercadoPago desde tests ni dev.
- Firma real (src/modules/payments/webhook-auth.ts): valida contra `MP_WEBHOOK_SECRET` (app de Suscripciones) y `MP_WEBHOOK_SECRET_CHECKOUT` (app de Checkout Pro), HMAC timing-safe, con ventana de 6 horas sobre el `ts` del manifiesto. El bypass `MP_WEBHOOK_TEST_BYPASS_SECRET` solo funciona si `isNonProductionRuntime()` y sigue siendo un chequeo HMAC real. En producción toda firma inválida se rechaza; sin ninguna clave configurada solo es fail-open fuera de producción.
- Replay manual: `pnpm webhook:replay` (scripts/replay-mp-webhook.ts), bloqueado en los settings del agente. Se configura por **variables de entorno**, no flags: `MP_WEBHOOK_REPLAY_TENANT`, `MP_WEBHOOK_REPLAY_FIXTURE`, `MP_WEBHOOK_REPLAY_DATA_ID`, `MP_WEBHOOK_REPLAY_REPEAT` (máximo 100, para idempotencia), `MP_WEBHOOK_REPLAY_CROSS_TENANT_OWNER`, `MP_WEBHOOK_REPLAY_SCENARIO=invalid-signature`, `MP_WEBHOOK_REPLAY_VERIFY_DB` y `MP_WEBHOOK_REPLAY_CONFIRM`. Exige la allowlist `WEBHOOK_HARNESS_TENANT_ALLOWLIST` y es dry-run salvo `CONFIRM=1`. Fixtures en `tests/fixtures/mercadopago/` (`payment-approved`, `pending`, `refunded`, `invalid-signature`); la última se firma a propósito con un secret incorrecto para asertar 401.
- `/api/e2e/create-booking` (src/app/api/e2e/create-booking/route.ts, lo usa `pnpm stress:bookings`) exige un secreto server-only `E2E_ENDPOINT_SECRET` (mínimo 16 caracteres, header `x-e2e-secret`); sin él responde 404. `NODE_ENV=production` queda como segunda barrera.
- `scripts/bootstrap-test-db.mjs` aplica todas las migraciones sin registro y (inferido, no ejecutado) no es idempotente: solo sirve para bases frescas (CI). Apunta por defecto a `postgres://postgres:postgres@127.0.0.1:54322/postgres`.

### E2E con Playwright (playwright.config.ts)

- `testDir` es `tests/e2e`. Ocho projects: `chromium`, `mobile-chrome`, `axe-audit`, `webkit`, `firefox`, `mobile-safari`, `visual` y `visual-mobile`.
- En CI: `retries: 2`, `workers: 1`, timeout de 90 s por test (local: 30 s y sin retries). El `webServer` es `pnpm dev` esperando `/api/status` (240 s en CI, 120 s local), con `reuseExistingServer` fuera de CI, `MP_MOCK_MODE=1`, `NEXT_PUBLIC_E2E=1`, `UPSTASH_*` vacíos (sin rate limit en E2E) y placeholders para RESEND, SENTRY y MP. Si ya hay un dev server sin `MP_MOCK_MODE`, los specs de pago fallan de forma confusa; Next permite un solo dev server por carpeta.
- El gate de PR corre **solo** `@critical` en chromium (`--grep @critical`; hoy 18 tests con el tag en 12 archivos). La suite completa (mobile, axe, cross-browser) corre local con `pnpm test:e2e` / `test:e2e:ci` antes de un release, no en el CI estándar de 2 cores. El CI instala solo Chromium; webkit y firefox se instalan local con `pnpm exec playwright install`. `pnpm test:e2e:flake-detect` repite los `@critical` 10 veces con `retries=0`.
- Cross-browser (`tests/e2e/cross-browser/`): `public-smoke` y `login-smoke` en webkit, firefox y mobile-safari (iPhone 14), sin storage state ni seed; `webkit` y `mobile-safari` corren además `admin-login.spec.ts`. No cubre magic link con email real, checkout real de MercadoPago ni flujos de admin con auth: eso es smoke manual humano. Un browser está soportado si los flujos críticos completan (login, grilla, crear reserva admin, portal público, checkout MP), la UI no tiene texto cortado ni scroll horizontal accidental y las funciones no disponibles degradan sin romper.
- E2E cubre happy paths críticos de punta a punta; no testea styling ni layout.
- Seed (`pnpm e2e:seed`, scripts/seed-e2e.ts, idempotente: borra y recrea): dos complejos con UUIDs fijos, "Demo" (slug `e2e-complejo-demo`, sin seña, cancha `…0010`) y "Seña" (slug `e2e-complejo-sena`, seña del 50 %, `mp_access_token` mock, cancha `…0031`, sin staff). Usuarios: admin (staff `…0003`), admin 2 (`…0007`) y manager (`…0009`, rol `manager`) en Demo; un admin "fresh" sin complejo; el jugador e2e (`…0020`) ligado a ambos. Inserta además una suscripción del plan `complejo` para Demo (período de 30 días).
- Los tests de navegador no tipean contraseñas: las sesiones se mintean por cookie con `buildStorageState(email)` (tests/e2e/_helpers/auth-state.ts) y las fixtures `adminStorageState`, `playerStorageState`, `freshAdminStorageState` y `secondAdminStorageState`. El jugador es passwordless (magic link). Los mails salen a Inbucket (127.0.0.1:54324).
- La suite e2e se auto-contamina en paralelo (medido 2026-07-13: 48 pasan y 31 fallan con 6 workers, contra 81 y 0 en serie) porque los workers comparten una sola base y un seed con los mismos IDs: la única medición honesta es `--workers=1` (en CI ya lo es). Un spec que recorre el wizard de onboarding hasta el final consume la fixture `e2e-admin-fresh` y rompe `onboarding.spec.ts`: se limpia con `deleteFreshAdminTenants()` (tests/e2e/_helpers/fresh-tenant-cleanup.ts). `abonados-crud` falla en paralelo consigo mismo (correrlo solo). `agent-browser console` devuelve el log acumulado de la sesión: correr `console --clear` antes de cada navegación.
- Quedan sin arreglar: `test.fixme` (grilla Realtime multi-browser y estado vacío de `player-bookings`) y `test.skip`, así que no hay suite verde que respalde el SLA de actualización de grilla menor a 2 segundos; el chequeo de contraste (`color-contrast`) está desactivado en el axe de e2e (las stories son el único lugar que mide contraste). El conteo de 388 `toBeTruthy()` es de 2026-08-11 y no se re-midió.
- `docs/testing/HAPPY_PATHS_MASTER.md` es un catálogo de casos `TG-HP-NNN` (65 encabezados) que un agente delega a sub-agentes con navegador; no es una suite. Los casos `[REQUIERE MP REAL]` (OAuth del complejo y preapproval SaaS) necesitan sandbox real de MercadoPago, túnel y 2 usuarios de prueba: dependen de cuentas externas y no bloquean el resto.

### Regresión visual (docs/testing/VISUAL_REGRESSION.md)

- 11 fotos de pantalla completa que vigilan una sola clase de bug: un cambio en `globals.css`, un token de Tailwind o una fuente que rompe el layout de una pantalla que nadie abrió en semanas. 7 en el project `visual` (1440x900: login, landing, perfil público, reserva confirmada, admin grilla, admin canchas, admin settings reservas) y 4 en `visual-mobile` (393x851: home de noche, perfil público, reserva confirmada y admin grilla). Quedan fuera `/caja`, `/reportes` y `/dashboard` (dependen de "hoy" y de agregaciones). Se dice que el 70 % del tráfico público es mobile (dato de uso, no verificable desde el repo).
- El job `Regresión visual` corre en cada PR y push a `main`, sin `continue-on-error`, con su propio job (cuelga de `lint-and-types` y `unit-tests`; en paralelo con integración y e2e), y es check obligatorio desde 2026-12-03. Si un PR cambia una pantalla a propósito se pone rojo: se regeneran las fotos en la misma rama, se miran y se commitean en el mismo PR.
- Determinismo: la fecha de los Server Components se pinnea por URL (`/grilla?date=2030-06-17`) porque `page.clock` solo intercepta el browser; el cliente usa `page.clock.setFixedTime(FROZEN_NOW)`. `VISUAL_DATE` vale `2030-06-17` (absoluta): cuando sea pasado hay que moverla y regenerar las fotos. La línea roja de "ahora" no se dibuja si la fecha pinneada no es hoy (`useNowLine`). Seed propio e idempotente (tests/e2e/visual/_seed.ts) con UUIDs, horarios y fecha absolutos; animaciones apagadas con `reducedMotion: 'reduce'`; en el perfil público se enmascaran los bloques que dependen de "ahora". Las fotos de reserva confirmada usan la sesión del jugador `…0020`, dueño de la reserva `…0903` (confirmada, con seña paga, en `VISUAL_DATE`). Los projects declaran viewport, `deviceScaleFactor`, `colorScheme`, `locale` y `timezoneId` explícitos y usan el fixture `page` con `test.use({ storageState })`.
- El overlay de devtools de Next (siempre montado en `next dev`; `devIndicators: false` no lo evita) se oculta con CSS: `expect.toHaveScreenshot.stylePath` apunta a `tests/e2e/visual/screenshot.css` (`display: none`), no con `mask` de Playwright (pintaba una caja magenta). El `stylePath` va en el `expect` **global** porque el `expect` de un project se resuelve sin merge y descartaría el global entero. Tres guards: `tests/unit/playwright-visual-config.test.ts` (bloqueante en `pnpm test`), `tests/e2e/visual/stylepath-guard.spec.ts` y `assertDevOverlayHookExists(page)` en la foto de login. Timeouts de 180 s y `navigationTimeout` de 90 s en CI (30 s local) como margen para la compilación en frío. Se descartó aflojar `maxDiffPixelRatio`.
- Las fotos se generan **solo en Linux/CI** con `visual-baseline.yml` (`workflow_dispatch`, `ubuntu-latest`), nunca en Windows ni en el container de Playwright; `snapshotPathTemplate` incluye `{platform}` para que un run en Windows escriba en `win32/` y no pise las buenas. Se regeneran con `gh workflow run visual-baseline.yml --ref <rama>` (~10 min) y se baja el artifact con `gh run download --name visual-baselines --dir tests/e2e/visual/__screenshots__` (sin `--name` o desde la UI crea un nivel extra). El workflow usa `--update-snapshots=all`: sin valor el flag toma el preset `changed` y deja intacta la foto vieja con diferencia bajo el umbral (verde falso). En Windows `gh run download` no pisa archivos: bajar a una carpeta vacía, copiar con `cp -r` y revertir las fotos que no son de la rama (el workflow reescribe las 11). En las fotos mobile (`deviceScaleFactor` 2) solo se re-bendice la foto si el cambio se ve, no por bytes. Pasos completos en `docs/testing/VISUAL_REGRESSION.md` (lo cita `ci.yml`).
- Umbrales: `threshold` 0.2 (por pixel, YIQ) y `maxDiffPixelRatio` 0.01; el ratio es relativo y no se retoca al cambiar el viewport. Se apretaría a 0.002 tras 3 semanas sin falsas alarmas.
- `tests/e2e/capture-screenshots.spec.ts` no es regresión visual: es un capturador manual para auditoría UX (corre dentro del project `mobile-chrome`) y no compara nada. Ya no hay banner de push que ocultar en los specs visuales.

### Storybook (docs/storybook/)

- Framework `@storybook/nextjs-vite` con el runner `@storybook/addon-vitest` en browser mode (Playwright/chromium) y `@storybook/addon-a11y` con `test: 'error'`: una violación de axe hace fallar `pnpm test:storybook` (no el build de Storybook). Storybook y sus addons en la versión 10.6.5, y vitest `5.1.2`. Config de tests: `vitest.storybook.config.ts`. Si el plugin de Next se rompe, el fallback documentado es cambiar `framework.name` a `@storybook/nextjs` (webpack5).
- Sin MSW: `window.fetch` se mockea con una tabla de rutas (`.storybook/decorators/with-fetch.tsx`) vía `parameters.fetchMock`; un array en `json` es una secuencia. Chrome headless con `--disable-dev-shm-usage` y `reducedMotion: 'reduce'` (no es cosmético: hace determinista el scan de axe).
- Mocks: en Storybook 10.5.0 `sb.mock()` es un no-op y no hoistea (no se re-midió en 10.6.5); se usa `vi.mock()` de vitest (los hooks que abren WebSockets se mockean así). Las Server Actions entran a los componentes client **por prop** (`import type` de `./actions`), nunca por import de valor (arrastraría drizzle, postgres y `node:async_hooks` al browser); una regla `no-restricted-imports` de ESLint sobre `src/**/*.stories.tsx` y `src/test/**` prohíbe importar como valor `postgres`, `drizzle-orm`, `@/shared/db/*`, `@/modules/*/*.service` o cualquier `**/actions`. La `page.tsx` pasa la action real. Un `fn().mockResolvedValue` pierde su respuesta porque Storybook restaura mocks antes de cada story: usar `fn(async () => ...)`.
- Tema: dos mecanismos a la vez (clase `.dark` en `<html>` y en un wrapper, y el contexto de next-themes), elegido con `STORYBOOK_THEME`. `pnpm test:storybook:dark` corre la suite en oscuro; el CI corre la matriz de 3 shards por claro y oscuro (el axe por defecto mide solo el tema claro).
- Reloj congelado en `FROZEN_NOW = 2026-03-14T18:30:00Z` (sábado 15:30 ART), solo `Date.now()` y `new Date()` sin argumentos; los timers quedan reales; los timestamps de fixture son relativos (`src/test/fixtures/clock.ts`). Las fuentes salen de los woff2 de `.design-sync/fonts`, servidos en `/sb-fonts` (la app usa Inter y Archivo). Fixtures a mano (sin faker), sin snapshots de DOM. Las stories viven junto al componente en `src/` como `<Componente>.stories.tsx`.
- axe no puede medir contraste contra un `linear-gradient` o imagen: lo reporta como `incomplete`, y `test: 'error'` solo falla con `violations`, así que un gradiente detrás de un elemento apaga el check en esa story. Si la superficie real es un gradiente, el decorator usa el color sólido compuesto (el punto de menor contraste) con la cuenta en un comentario. Una story debe reproducir el contenedor real del componente. La regla `label-content-name-mismatch` (WCAG 2.5.3) está prendida y los componentes se corrigieron. Nunca se desactiva una regla de axe para que pase.
- Cobertura: `pnpm qa:coverage` (`scripts/verify-story-coverage.mjs`) hace **un** chequeo: cada componente que `docs/storybook/storybook-coverage.json` declara cubierto debe tener un `.stories.tsx` que lo **importe** (un comentario no cuenta; para una `page.tsx` alcanza una story en su directorio). No controla que el inventario liste todos los archivos de `src/`, y no corre en el CI. El inventario está **desactualizado** (ver "No decidido"). Los Server Components que solo fetchean y componen se excluyen como "server wrapper"; providers, hooks, reporters y generadores de imagen son "no visual".
- `pnpm qa:storybook` (`scripts/storybook-qa.mjs`) hace un sweep visual con agent-browser (story x viewport: screenshots, consola, excepciones, requests escapados, overflow, targets táctiles, imágenes rotas). Necesita Storybook corriendo y deja el resultado en `artifacts/storybook-qa/` (gitignored). Un baseline se actualiza solo tras revisar el screenshot a ojo. Chromatic no está configurado.
- Cómo se escriben: `await` en todo `userEvent` y `expect` de `play` (`no-floating-promises` es error), aserciones sobre lo observable (rol, texto, `disabled`), helpers desde `storybook/test`.
- Estabilidad: el flake de `ExplorarSplitView` en el shard 1/3 tuvo dos causas: contención de CPU en el runner (4 núcleos) y que el mouse real de `@vitest/browser` es uno para toda la página y no se recarga entre archivos (en las stories de hover se hace `unhover` al arrancar). La suite se estabilizó con `testTimeout` 30000, `configure({ asyncUtilTimeout: 15000 })`, `findByRole` en vez de `getByRole('dialog')` y `reducedMotion`. Para correr con un patrón: `pnpm exec vitest run --config vitest.storybook.config.ts <patrón>` (`pnpm test:storybook -- <patrón>` corre todo). Si un check solo se reproduce en CI, primero hacer que el mensaje muestre el valor (`toHaveStyle` no imprime "Received": comparar `getComputedStyle(...)` con `toBe`).
- En la máquina del dueño `pnpm test:storybook` falla porque el Playwright del repo pide `chromium_headless_shell-1248` y está instalado el 1255 (se cae en RIVAL): se corre con una copia temporal de `vitest.storybook.config.ts` con `executablePath` al Chrome instalado. No correr las stories con un `storybook dev` del mismo worktree abierto (EPERM en `node_modules/.cache/storybook`): cerrar el dev y agregar `optimizeDeps: { force: true }` a la copia. Depende del entorno local.
- El reporte de QA de Storybook (julio-agosto 2026) es histórico: ver "Lo que ya no es así".

### Calidad de los tests (docs/testing/AUDITORIA_TESTS.md)

Tres capas:

1. **Inventario**: `pnpm test:health --check` es un ratchet por archivo contra `docs/testing/test-health-baseline.json`. Bloquea `sin-aserciones`, `only` y `salteado` (`.skip`, `.todo`, `.fixme`) nuevos; solo avisa `solo-llamadas` y `muchos-mocks` (8 o más módulos con dobles).
2. **Mutación** (Stryker): cubre por defecto 24 archivos de lógica pura de plata y tiempo (`stryker.config.mjs`), corre solo tests unitarios (`vitest.mutation.config.ts`), trabaja sobre una copia en `.stryker-tmp`, y `pnpm test:mutation:check` falla si el puntaje de algún archivo baja respecto de `docs/testing/mutation-baseline.json`. No hay umbral global (`break: null`). Se corre al tocar un archivo del alcance.
3. **Juicio con agentes** (skill `/test-audit`, 9 agentes): audita los mutantes no detectados, otro modelo intenta refutar cada hallazgo y un tercero propone archivos vecinos. No edita nada; arreglar es un paso aparte con OK del dueño. Se corre una vez por mes, antes de un release o al cerrar una feature de plata. El archivo del workflow (`.claude/workflows/test-audit.js`) no está versionado en el repo. Primera corrida (2026-11-29): 19 archivos, 805 cambios, 20 hallazgos confirmados (0 altos, 7 medios, 13 bajos); los 7 medios se cerraron con tests el 2026-11-30.

Ninguna de las tres corre en el CI. Reglas: no se borra un test, no se le pone `.skip` ni se le debilita una aserción para subir un número; un test duplicado o que prueba al mock se propone borrar o reescribir y lo decide el dueño. Cada test debe tener al menos una aserción sobre un valor de negocio. Un test que no puede fallar es el modo de falla más peligroso, y una medición verde hecha a mano una vez no es un gate: solo existe si un job de CI la corre en cada PR.

`pnpm audit:campos` inventaría los campos de formulario de `src/` con la API del compilador de TypeScript; `pnpm audit:campos:check` compara contra `docs/testing/campos-baseline.json` y falla si aparece una señal bloqueante nueva (`crudo-select`, `crudo-textarea`, `crudo-input:<tipo>`, `dinero-sin-money-input`, `email-sin-tipo`/`tel-sin-tipo`, `sin-etiqueta`, `numero-sin-borrador`, `fuente-menor-16`, `coerce-number`); las señales `info:*` solo avisan. No ve `className` armado con constantes o `cn()` desde otra variable, `onChange` con handler definido aparte ni campos hechos con otro elemento; Torneos queda fuera por estar detrás de un flag. El mismo chequeo corre dentro de `pnpm test` (`tests/unit/campos-guard.test.ts`), no como paso aparte del CI.

### Análisis estático

- **Semgrep** (invariantes del dominio que ESLint y el compilador no ven): local corre en Docker con la imagen pinneada `semgrep/semgrep:1.145.0`; el CI instala la misma versión (1.145.0) con `pip`. Comandos: `pnpm semgrep`, `semgrep:all` (suma `p/nextjs`, `p/github-actions`, `p/docker`), `semgrep:test` y `semgrep:diff` (contra `origin/main`). Cuatro reglas propias, todas `ERROR` (en `.semgrep/rules/`): `turnogol-set-config-session-scope`, `turnogol-enum-cancelled-doble-l`, `turnogol-money-not-integer` y `turnogol-jsonb-stringify-en-sql`. Para agregar una: un `.yml` con una sola regla, un `.ts` al lado con casos `ruleid`/`ok`, `semgrep:test` en verde y semgrep sobre el repo sin hallazgos. `ERROR` es para invariantes que corrompen datos, pierden plata o filtran entre tenants (cero falsos positivos); `WARNING` para patrones sospechosos a veces legítimos. Un pack entra solo si no lo cubre otra herramienta y su ruido estimado es menor a 5 hallazgos. Se descartaron a propósito `p/sql-injection`, `p/typescript`, `p/react`, `p/secrets` (gitleaks ya corre en `security.yml`) y `p/security-audit`.
- El workflow de Semgrep es **advisory**: el scan tiene `continue-on-error`; solo `semgrep --test` de las reglas propias es bloqueante. No es check obligatorio de `main`. Las cifras de los README (23 hallazgos de `p/github-actions` por `uses` con tag mutable en vez de SHA, deuda consciente; 0 hallazgos de las reglas propias) son de 2026-07-29.
- **dependency-cruiser** (`.dependency-cruiser.mjs`) corre en el CI con todas las reglas en severity `warn` (advisory).
- **Formato**: desde 2026-12-18 es oxfmt (proyecto oxc, en Rust), versión exacta (hoy 0.84.0), con `.oxfmtrc.json` migrado del `.prettierrc` con `oxfmt --migrate prettier` (mismas 5 opciones y los patrones del `.prettierignore` en `ignorePatterns`). Revisa los ~3.000 archivos en ~1 s contra 63-81 s de Prettier en la notebook de desarrollo. Única diferencia de estilo con Prettier: un tipo unión que entra en una línea se parte un miembro por línea (cambió 59 archivos al migrar). La versión va fija porque oxfmt todavía no es 1.0 y un salto puede cambiar el formato: subirla es un PR aparte con su `pnpm format`.
- **Lint**: el lint híbrido (`eslint.hybrid.config.mjs`) deriva desde 2026-11-01 las reglas que Oxlint ya cubre con `eslint-plugin-oxlint` 1.90.0 (misma versión exacta que `oxlint`) leyendo `.oxlintrc.json`, en vez de apagar 82 reglas a mano. Dos deudas conocidas: `money-input.tsx` sincroniza el display con `setDisplay` dentro de un efecto (patrón que `react-hooks/set-state-in-effect` manda evitar; Oxlint lo marca con directiva de disable y ESLint no lo ve) y `src/test/storybook/with-geolocation.tsx` usa `setReady(true)` en un efecto (decorador de Storybook, sin impacto en producción).

### Lecciones de estabilidad

- Un `finally` que revierte un DDL no debe tragarse el error con `.catch(() => {})`.
- Los tests no fijan fechas absolutas futuras (time bomb): `concurrent-cancellation.test.ts` calcula el turno a 30 días vista. En e2e nada de fechas hardcodeadas (`tomorrowDateIsoArt()`; hoy es `artTodayStr()`, nunca `toISOString().slice(0,10)`).
- Los helpers no generan datos de unicidad con faker sobre la misma cancha (`insertAbonado` chocaba 1 de cada 7-8 corridas).
- No dejar `process.env.*` pisado sin restaurar (un `UPSTASH_*` filtrado colgó suites contra Redis real); los tests que mutan configuración del tenant guardan y restauran el estado en `afterAll`.
- Antes de agregar un botón de cobro en un diálogo de plata, revisar `grep -rn 'name: /^' src/ tests/`: `SplitPaymentFields` dibuja el atajo "Cobrar todo en efectivo — $X" y las queries `/^Cobrar/` pasan a matchear dos botones.
- Un `mockRejectedValue` pelado sobre el colaborador que falló hace fallar también el camino de recuperación: el mock debe imitar la regla con `mockImplementation` que rechaza solo mientras no venga el flag de escape.
- El status HTTP se mide con `fetch(url, { redirect: 'manual' })` repetido y con control negativo: un cuerpo que dice "no encontrado" no prueba un 404. Un experimento que no puede fallar no prueba nada.
- La verificación de cada fase de un rediseño del portal es: `format:check`, `lint`, `typecheck` y `knip`; `pnpm test` y stories en claro y oscuro; pantalla corriendo a 390 y 1440 px en los dos temas; sin desborde horizontal, targets de 44 px y contraste AA medido.

### Rendimiento y carga

La auditoría de rendimiento de 2026-08 midió 16 caminos calientes con `EXPLAIN ANALYZE` bajo rol real: 15 de 16 por debajo de 3 ms; el único problema real fue `/deudas`. No existe un script `test:concurrency`; sí `audit:loadsmoke` y `stress:bookings`. La carga HTTP con k6 (el p95 del doc5) no se corrió, y un ambiente de staging real no está provisionado (depende de infraestructura externa). Estas medidas no se repitieron.

## Por qué

- **2026-12-19, unit en paralelo con config propia**: `pnpm test` tardaba unos 6 minutos en la notebook del dueño (en CI, Linux, un minuto y medio). La integración sigue en serie y con la config de siempre porque comparte una base; los unit no tocan base, disco ni puertos. El paralelo va en un archivo aparte para que ninguna corrida de integración lo herede por error.
- **2026-12-03, e2e y regresión visual en cada PR y obligatorios**: antes (desde 2026-08-10) no corrían en PRs por costo de minutos y porque se creía que el deploy esperaba al CI de `main`. Ninguna de las dos razones se sostenía (el repo es público, los runners estándar no se cobran, y Vercel publica sin esperar al CI), y `main` quedó rojo por cambios que nadie vio antes de mergear.
- **2026-07-29, la regresión visual en su propio job**: como step del job de e2e sobre el mismo runner de 2 cores no podía terminar (las fotos de admin morían por timeout en `page.goto`); `visual-baseline.yml` corre los mismos tests sobre un runner fresco en unos 2 minutos, sin problema.
- **Stories dentro de `src/`**: ahí ya aplican Tailwind, el lint tipado, `no-restricted-imports` y el formato (oxfmt), sin config extra.
- **`@storybook/nextjs-vite`**: replica el alias de `react-dom` de Next, para que las stories corran contra el mismo React DOM que la app.
- **No se testean** UI pixel-perfect por componente (snapshots frágiles), internals de shadcn/ui, de MercadoPago ni de Supabase Auth, CSS responsive (validación manual) ni benchmarks de performance. La excepción acotada es el canario de regresión visual de pantalla completa, con datos y fecha congelados.
- **Alternativas descartadas para la regresión visual** (para que no se re-propongan): Chromatic (864 stories reventaban la cuota; nunca se configuró), snapshots por componente de Storybook, fotos generadas en Docker local o en el container de Playwright (otro set de fuentes que el runner de GitHub), y `page.clock` como única solución de determinismo (no alcanza para Server Components). Costo aceptado original: unos 70 s de reloj, 1,6 MB de fotos, unos 10 min por regenerar.
- **Semgrep en modo advisory**: pasaría a bloqueante (solo las `ERROR` propias) tras 2 semanas seguidas sin un falso positivo.
- **Repo público**: se evaluó un runner self-hosted de GitHub Actions (el estándar `ubuntu-latest` tiene 2 cores y 7 GB) y nunca se implementó. Si el repo vuelve a privado hay que recortar el CI primero (Lint & Types en PRs; Semgrep, React Doctor, dependency-cruiser y security semanales o a mano).

## Lo que ya no es así

- **El deploy se cancela si falla el aislamiento**: doc5, doc12 y doc16 lo dicen; hoy lo que se bloquea es el merge y la producción sale al mergear sin esperar al CI.
- **El gate "solo dinero, aislamiento y concurrencia" (decisión del 2026-07-21)**: hoy bloquea toda la integración.
- **Canario de regresión visual advisory de 8 fotos (decisión del 2026-07-29)**: superado desde 2026-12-03; hoy son 11 fotos y el job es bloqueante sin haber pasado por el endurecimiento gradual.
- **"Las baselines no corren en PRs"** (2026-09-19): superado, corren en cada PR.
- **`e2e` y `visual-regression` fuera de los PRs** (2026-08-10 a 2026-12-03): superado.
- **Banner de push en los specs visuales** y el spec e2e `push`: el push web se eliminó entero el 2026-12-01.
- **El helper `visibleGridView(page)`** (`tests/e2e/_helpers/grid.ts` hoy solo exporta `openCreateModal`): ya no existe.
- **El mock de MP con monto fijo (`amount: 1`)** y la decisión del 2026-07-17 de aceptar ese riesgo: `getPaymentStatus` ahora lee `bookings.deposit_amount`.
- **`-x storage` en `e2e-stack`** que no excluía nada: hoy arranca con `supabase start -x studio,imgproxy,edge-runtime,logflare,vector,storage-api` y reintento si falla.
- **Vitest 3 con `poolOptions.threads.singleThread`**: hoy es Vitest 5 sin `poolOptions`.
- **Unit en serie por "una carrera real" en `staff-actions`** (2026-08-10 a 2026-12-19): no era una carrera de estado sino la primera carga de un `next/dynamic` dentro de un `waitFor` de 1 s, que se pasaba con la CPU repartida. Hoy ese tipo de test precarga el módulo y `pnpm test` corre en paralelo.
- **Prettier fuera del CI y tests de `src/` que nunca corrían** (auditoría de 2026-08-11: `prettier --check .` reportaba 1748 archivos, `format:check` cubría solo `src/` y 14 guards `if (!dbAvailable)` hacían pasar la integración en verde sin base): hoy `format:check` cubre `src`, `tests` y `scripts` y corre primero en CI, `pnpm test` colecta `tests/unit` y `src`, y `knip` corre en CI.
- **Prettier como formateador** (hasta 2026-12-18): `format:check` y `format` usaban `prettier`; se cambió a oxfmt porque el chequeo tardaba más de un minuto en Windows y es el comando que más corren los agentes. Prettier sigue en `node_modules` solo como dependencia interna de Storybook.
- **Reporte de QA de Storybook (julio-agosto 2026)**: histórico. El 2026-08-05 la suite tenía 66 tests rojos en 23 archivos sobre 1024 (el 864/864 de julio dejó de ser cierto porque la suite nunca estuvo en el CI); los números de ese reporte (unit, integración, aislamiento, build y e2e de julio) quedan reemplazados por el CI actual.
- **Protocolo de lanzamiento de junio 2026**, su auditoría (dev server con `NEXT_PUBLIC_E2E=1`, `tests/e2e` con solo `.gitkeep`) y la pirámide de tests de junio y de 2026-08-27: planes históricos, no usarlos como estado actual. Los E2E existen, la regresión visual y el candado de `main` están hechos.
- **`docs/testing/PROMPTS_TESTEO_VISTAS.md`** (2026-10-16): describe Next.js 14, 7 fases por sesión, el PIN (ya eliminado) y las rutas `/privacy` y `/terms` (hoy `/privacidad` y `/terminos`). Sirven aún las reglas de montos en centavos, UTC en DB y ART en pantalla y `canceled` con una L (`cancelled` solo en strings de la API de MercadoPago). `docs/qa/vistas_inventario.md` ya no existe.
- **Hacer el repo público para tener Actions gratis**, que se descartó en su momento: hoy el repo es público.

## No decidido

- **Inventario de Storybook**: `storybook-coverage.json` es del 2026-12-12; al 2026-12-26, 55 de sus 326 entradas apuntan a archivos que ya no existen (51 declaradas cubiertas) y `src/` tiene 806 `.tsx` sin contar stories. Falta decidir si se regenera o se borra.
- **Precio por cantidad y `pricing-sync`**: el test `pricing-sync.test.ts` asume un único plan activo con `slug=turnogol` y su comentario todavía habla de "precio uniforme decidido el 20/10"; el precio por cantidad exacta de canchas (decisión del 2026-11-23) está activo en producción. Hay que alinear el test y el comentario con el modelo vigente.
- **Pasar Semgrep a bloqueante**: la regla es 2 semanas sin falsos positivos; no se sabe si ya se cumplió, el workflow sigue advisory.
- **dependency-cruiser**: el primer scan (2026-08-28) dio 72 violaciones sin triagear (31 `no-components-to-modules-app-server`, 32 `no-circular`, 8 `no-lib-to-modules`, 1 `no-shared-to-domain-server-app`). El plan es triagear y subir a `error` cuando una de las 6 zonas quede limpia. El conteo no se re-midió.
- **Simulacro trimestral de backup**: restaurar un backup de 7 días a un proyecto temporal, correr `DATABASE_URL=<url> pnpm test:isolation`, confirmar que pasa y borrar el proyecto. Es manual y no hay evidencia de que se haya hecho. (Hoy no hay recuperación a un punto en el tiempo: backup diario, se puede perder hasta 24 h.)
- **Pruebas manuales en iPhone** de la auditoría de campos (zoom al tocar campos, teclado sobre listas): pendientes.
- **Retirar las tablas `push_subscriptions` y `push_send_log`** (residuo del push web): tarea técnica aparte, con expand & contract.
- **Sumar test:health, mutación o `audit:campos` al CI como check requerido**: cambia qué bloquea un merge y es decisión del dueño.
- **Apretar el umbral visual a 0.002**: pendiente de 3 semanas sin falsas alarmas.
- **Contingencia si el repo vuelve a privado**: recortar el CI (ver "Por qué"); no está definido quién lo decide ni cuándo.
