---
tema: Base de datos, migraciones y convenciones de datos
verificado: 2026-12-26
codigo:
  - src/shared/db/
  - src/shared/db/migrations/
  - supabase/migrations/
  - supabase/config.toml
  - supabase/roles.sql
  - src/shared/time/
  - src/shared/jobs/workers/data-retention-cleanup.worker.ts
  - src/modules/billing/pricing.ts
  - .github/workflows/db-migrate.yml
  - .github/workflows/ci.yml
  - tests/unit/migrations-mirror-sync.test.ts
  - tests/unit/raw-sql-row-shape.test.ts
---
# Base de datos, migraciones y convenciones de datos

> Fuente de verdad sobre la base de datos. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

TurnoGol guarda todo en una base PostgreSQL (Supabase), que se maneja con Drizzle. Casi todo el diseño de datos busca dos cosas: que un complejo nunca vea datos de otro, y que no se pueda reservar dos veces la misma cancha a la misma hora. Los cambios de estructura se hacen con migraciones escritas a mano. Las tablas, el aislamiento por RLS y el contexto de tenant se explican en sus propios docs; acá van las convenciones y las trampas.

## Cómo funciona hoy

Al 2026-12-26 hay 149 migraciones (001 a 149), 74 tablas y 35 enums (contados sobre las migraciones; coinciden con `src/shared/db/schema/`).

### Convenciones de datos

- **Montos**: centavos de ARS en `integer`, nunca decimal ni float. Ej.: $8.000 se guarda como 800000 (src/shared/db/schema/plans.ts, src/shared/db/schema/tenants.ts).
- **Fechas**: todo en UTC (`timestamptz`). La conversión a hora argentina se hace solo en el frontend. Argentina no tiene cambio de horario; `tenants.timezone` default `America/Argentina/Buenos_Aires`. El turno de las 23 y los de madrugada pertenecen al día operativo en que arrancó la jornada (src/shared/time/art-date.ts).
- **Claves**: UUID con `gen_random_uuid()`, nunca autoincrementales. En las tablas aisladas `tenant_id` va primero después del PK. Nombres de tablas y columnas en `snake_case`.
- **TypeScript strict**, sin `any`.
- **`canceled` con una L** en todo lo propio: `booking_status` tiene `canceled_refunded` y `canceled_no_refund`; igual `abonado_status` (active, paused, canceled), `canteen_tab_status` y `payment_status`; columnas `canceled_reason`, `canceled_by`, `canceled_at`. Excepción: los strings de la API de MercadoPago son `cancelled` (dos L) y no se corrigen (src/shared/db/schema/enums.ts).
- **Sin soft-delete** en general: los registros se eliminan o se archivan y los estados finales son inmutables. Excepción: `canteen_products.is_active`, porque el ledger la referencia. Tenants y jugadores no se borran: pasan por estados `churned` / `deleted` / `anonymized`.
- **Modelado**: lo propio se guarda; lo derivado se calcula en runtime y no se guarda, salvo los denormalizados que mantiene un trigger (como `from_price_cents`).
- **Índices**: los compuestos de tablas aisladas suelen llevar `tenant_id` primero (ej. `idx_bookings_tenant_court_date`), pero es la norma, no una garantía: hay índices parciales de una sola columna como `idx_bookings_player(player_id)` (src/shared/db/schema/bookings.ts).
- **Extensiones**: `uuid-ossp`, `btree_gist` (el freno anti doble reserva) y `pg_trgm` (búsqueda de texto). `pg_trgm` y `btree_gist` pertenecen a `supabase_admin` y una migración no puede alterarlas (depende de Supabase); las migraciones solo hacen `CREATE EXTENSION IF NOT EXISTS` (src/shared/db/migrations/001_extensions.sql).

### Tablas y columnas con reglas propias

- **`bookings`**:
  - `booking_type` tiene cuatro valores: `spontaneous`, `fixed` (turno de abonado), `block` (bloqueo de cancha) y `tournament` (horas que posee un torneo, migración 062, con `price_snapshot` 0). No existe un tipo `event`: los eventos del staff son `spontaneous`.
  - La constraint `no_overlapping_bookings` es `EXCLUDE USING gist (court_id WITH =, tstzrange(starts_at, ends_at) WITH &&)` solo para `status IN ('pending_payment','confirmed')`. Es el freno contra pisar un horario (src/shared/db/migrations/041_booking_physical_instants_enforce.sql).
  - El trigger `enforce_booking_invariants_fn` mantiene `price_snapshot` inmutable, con dos excepciones: una reprogramación (turno `confirmed` o `pending_payment` al que le cambian `starts_at` o `court_id`) y un turno `confirmed` dentro de una transacción que marcó `app.booking_edit = 'on'` con `SET LOCAL` (edición de abonados, migración 089). En un turno terminado, `settlement_id` solo cambia con `app.booking_settlement` (migración 121) (la definición vigente está en src/shared/db/migrations/126_player_removal_guest_data.sql; src/modules/abonados/abonado.service.ts).
  - Cualquier limpieza de turnos terminales tiene que pasar ese trigger y conservar `updated_at` (el trigger `set_updated_at` lo pisa con `NOW()`): `revertNoShowStrike` usa `MAX(updated_at)` para fechar la última ausencia y reabrir la ventana de 24 h (src/modules/relationships/ptr.service.ts).
  - `bookings.payment_id` existe como `uuid`. La referencia circular con `payments` se resolvió creando `bookings` sin FK, luego `payments` con FK a `bookings`, y al final la columna.
- **`tenants`**: global y sin RLS. Slug único, `status` default `trialing`, `trial_ends_at`, `trial_warning_days_sent` (último umbral de aviso de fin de prueba enviado; es la traba de idempotencia del cron, migración 068), `opening_hours` JSONB por día, `closed_dates`, y los denormalizados `from_price_cents`, `from_price_per_player_cents`, `court_surfaces` y `court_formats`. `marketplace_visible` (migración 082, default true) saca los complejos de prueba del buscador público, la disponibilidad y el sitemap; tiene un toggle en el super admin (pestaña Resumen del tenant) (src/shared/db/schema/tenants.ts).
- **`courts`**:
  - `surface_type` describe solo el piso (`synthetic_grass`, `natural_grass`, `cement`, `tile`). La cobertura y la iluminación son booleanas aparte (`is_covered` default false, `has_lighting` default true). Es un enum para poder filtrar en el buscador (src/shared/db/schema/enums.ts, src/shared/db/schema/courts.ts).
  - El precio vive en `courts.pricing` (JSONB con puntos de corte). **Cambiar la forma de ese JSONB exige una migración**: lo leen el trigger de denormalización (`rule->>'price'`) y el DEFAULT de la columna, que los tipos de TypeScript no ven.
  - El trigger `courts_recalc_from_price` es `AFTER INSERT OR DELETE OR UPDATE OF pricing, status, tenant_id, surface_type, capacity, format`. Escucha `format` desde la migración 087. Un `UPDATE OF` no se dispara por columnas fuera de su lista: al agregar una columna que alimente un denormalizado hay que revisar esos `UPDATE OF` y cubrirlo con un test de integración que actualice solo esa columna (src/shared/db/migrations/087_tenant_from_price_per_player.sql).
  - Los mínimos denormalizados salen del mismo trigger y pueden venir de canchas distintas: un dato compuesto no se deriva en el cliente, es su propia agregación. Invariante: `from_price_per_player_cents` es NULL si y solo si `from_price_cents` es NULL.
- **`players`**: la migración 115 reemplazó `players_zone_check` por `players_zone_len_check` (`char_length(zone) <= 120`); los valores viejos siguen en la base (src/shared/db/migrations/115_players_zone_libre.sql).
- **`canteen_tabs.booking_id`** (migración 116): uuid NULL, FK a `bookings` ON DELETE SET NULL, con índice parcial `(tenant_id, booking_id) WHERE status = 'open' AND booking_id IS NOT NULL`. La columna sigue en uso. Caja Rápida (2026-12-04) solo dejó sin efecto que "Cobrar ahora" conviva con "Anotar al turno" (src/shared/db/schema/canteen-tabs.ts).
- **`cash_flows`** (migración 125, Caja Rápida): agrega `booking_player_count` (1 a 22, solo cobros de turno) y `reverses_cash_flow_id` (una anulación es una fila con monto negativo espejo exacto; índice único parcial, se anula una sola vez; trigger de guarda). `booking_team` ya existía (migración 092). Si el cobro fue completo o parcial no se guarda: sale de la cuenta (src/shared/db/migrations/125_cash_flows_jugadores_y_anulacion.sql).
- **`booking_settlements`**: una fila por mes, pack o lote, con `bookings.settlement_id`, `abonados.billing_mode` (`per_session`, `monthly`, `pack`), `abonados.agreed_amount` y `cash_flows.settlement_id`. Un turno con `settlement_id` no debe nada. Es aislada por tenant, sin texto libre, y el wipe de retención la borra después de `bookings` (src/shared/db/schema/abonados.ts, src/shared/db/schema/cash-flows.ts, src/shared/jobs/workers/data-retention-cleanup.worker.ts).
- **RIVAL v1**: la migración 099 creó 6 tablas con triggers y funciones (incluida `rival_my_matches()`); la 101 agregó `rival_board_match` y `rival_board_tenants`; la 106 `offline_count`. La FK de partido a reserva es ON DELETE SET NULL (src/shared/db/migrations/099_rival_v1.sql). Las migraciones 130 a 149 (salvo la 132) suman el modelo de Fase 1 (partido del grupo, Fijos, clubes, búsquedas, carta, bloqueos y denuncias, perfil) en tablas nuevas; detalle en `docs/producto/rival.md`.
- **Vendedores** (migración 132): `sellers` y `tenant_sellers` (src/shared/db/migrations/132_sellers.sql; los links de entrega `tenant_handoffs` son la 128; `docs/producto/vendedores-y-referidos.md`).
- **Notificaciones al staff** (migración 107): `notifications` suma `event_key`, `available_at` y `expires_at`, y se creó `staff_agenda_state` (una fila por tenant, PK `tenant_id`, con RLS). La parte push quedó superada (ver "Lo que ya no es así") (src/shared/db/migrations/107_staff_notifications.sql).
- **Auditoría y retención**: la migración 008 hace `REVOKE UPDATE, DELETE` sobre `audit_logs` y `daily_cash_closes` al rol `turnogol_app` (quedan append-only), así que ese rol tiene que existir antes de aplicarla (el CI lo crea NOLOGIN si falta). El worker semanal `data-retention-cleanup` purga `processed_webhooks` de más de 30 días y borra de `audit_logs` las filas de más de 24 meses (decisión del dueño 2026-07-23): no se archivan, se purgan (src/shared/db/migrations/008_revokes.sql, src/shared/jobs/workers/data-retention-cleanup.worker.ts). Las estimaciones de volumen del diseño viejo (bookings ~2,4 millones por año, audit_logs ~3 millones) son proyecciones sin medición.
- **Wipe de retención**: borra manualmente en orden de FKs y no usa `session_replication_role`, porque en Supabase el rol `postgres` no es superusuario real (`GRANT SET ON PARAMETER` falla incluso como postgres) (decisión del 2026-07-23).

### Roles de base de datos

- `turnogol_app` tiene DML pero **no es dueño** de las tablas (a propósito, migraciones 037-039): no puede hacer DDL como `ALTER TABLE ... RENAME`. Las policies referencian `turnogol_app` y `authenticated` (este último lo da Supabase).
- `turnogol_app` **no** se crea en `008_revokes.sql` (ahí solo hay un comentario). Se crea en `supabase/roles.sql`, `scripts/bootstrap-test-db.mjs` y en el CI.
- En local, `turnogol_app` y `turnogol_worker` se crean NOLOGIN (migraciones 037 y 038): hay que darles LOGIN con contraseña a mano, una vez por entorno (`scripts/bootstrap-local-roles.mjs`). `supabase db reset` los vuelve a dejar NOLOGIN, y los tests de integración no lo detectan porque se conectan como `postgres` y usan `SET LOCAL ROLE`.

### Cómo se escriben las migraciones

- **SQL a mano** en `src/shared/db/migrations/NNN_nombre.sql` (fuente de verdad; incluyen RLS, triggers y grants que drizzle-kit no genera; el CI las aplica con psql), **copiado idéntico** a `supabase/migrations/20260424<NNN en 6 dígitos>_nombre.sql` (espejo que usan `supabase db reset` local y `supabase db push` a producción). La divergencia entre las dos carpetas la atrapa `tests/unit/migrations-mirror-sync.test.ts`.
- **Nunca se modifica una migración existente.** Única excepción: la 001 se editó el 2026-10-30 con OK del dueño para crear `auth.jwt()` solo si no existe (desde la imagen Postgres 15.19 de Supabase, `postgres` solo tiene USAGE en el schema `auth`, así que una migración no crea objetos ahí). Producción no cambia porque `supabase db push` compara versiones y no contenido (src/shared/db/migrations/001_extensions.sql).
- **Son append-only**: nunca se edita ni se borra una `.sql` ya aplicada en producción. Para revertir se escribe una migración nueva (roll-forward). Los valores de ENUM agregados son irreversibles pero aditivos. Si el deploy de una migración falla, el workflow queda rojo y la base conserva el schema viejo: se arregla con un PR nuevo y Run workflow.
- **Número de la próxima migración**: se calcula sobre el árbol que se va a mergear (`git fetch origin` y mirar `origin/main`), porque dos migraciones con el mismo número traban el deploy para todos. Con varias sesiones en paralelo, los números se reparten antes de crearlas (la numeración 001-149 no tiene repetidos).
- **Producción**: al mergear a `main`, el workflow `db-migrate.yml` corre `supabase db push --linked` solo. Supabase aplica cada migración en una transacción y hace rollback si falla (comportamiento de la herramienta) (.github/workflows/db-migrate.yml).
- **Comandos**: `pnpm db:push` y `pnpm db:migrate` (los dos ejecutan `drizzle-kit push`) y `pnpm db:sync-supabase` están denegados para agentes (`.claude/settings.json`). `drizzle-kit push` difunde el schema Drizzle por introspección y no aplica el SQL de las migraciones (se perderían policies RLS, triggers, FORCE RLS y seeds): nunca contra producción, solo para iterar en local. El espejo no se regenera con `db:sync-supabase`: se copia a mano.
- **Sin romper la ventana de deploy** (expand and contract): renombrar o dropear columna o tabla, cambiar un tipo, `NOT NULL` sin default o achicar un CHECK se hacen en dos releases (Drizzle nombra todas las columnas en cada select/insert/returning). Un índice nuevo sobre tabla con datos va con `CREATE INDEX CONCURRENTLY IF NOT EXISTS` en su propio archivo y sin `BEGIN`. Las migraciones deben ser idempotentes (`IF NOT EXISTS`, `DROP ... IF EXISTS` antes de `CREATE`, policies en `DO` con chequeo de `pg_policies`) y probarse dos veces seguidas. Ejemplos vivos de contracción pendiente: `plans.price_monthly` / `price_annual` siguen `NOT NULL` como referencia heredada, y `bookings.notes_internal` sigue en el schema (`docs/guias/migraciones.md`).
- **Deploy de la 125**: la migración 125 va sola y se mergea antes que el código, porque el código nuevo escribe `cash_flows` con columnas que la base vieja no tiene (decisión del 2026-12-04).
- **Si una migración falla a medias**: no revertir a ciegas. Si es idempotente, corregir y re-correr; si no, aplicar a mano lo que falta y registrarla con `supabase migration repair`; si hay filas con valores nuevos de enum, apagar la feature vía `feature_flags`.

### Trampas de SQL y Drizzle

- **jsonb**: se importa de `src/shared/db/jsonb.ts`, nunca de `drizzle-orm/pg-core`. Al hacer merge de jsonb dentro de `sql```, se pasa el objeto crudo (nunca `JSON.stringify`, que doble-codifica); el operador `||` sobre un array concatena en vez de reemplazar. Con drizzle 0.45 el arreglo vive en `client.ts`, que restaura los serializers nativos de postgres-js después de construir drizzle (src/shared/db/jsonb.ts, src/shared/db/client.ts).
- **Subquery correlacionado** dentro de `sql``` en un `.select()` de Drizzle no califica las columnas de la tabla externa: la regla del repo es usar `LEFT JOIN` con tabla derivada (comportamiento de la librería, no verificable leyendo el repo).
- **`numeric` sin `mode`** entra y sale como string. Patrón: destructurar la columna fuera del spread, agregarla solo si `valor !== undefined` y convertir con `.toFixed(escala)` en el service (`tenants.latitude/longitude` usan `toFixed(7)`) (src/modules/tenants/tenant.service.ts).
- **Errores**: Drizzle 0.45 envuelve todo error de postgres-js en `DrizzleQueryError`; `code` y `constraint_name` viajan en `err.cause`. Usar `isUniqueViolation` / `isForeignKeyViolation` de `src/shared/db/pg-errors.ts`, que caminan la cadena de `cause` (hasta 5 saltos).
- **Dos APIs de lectura que no parsean igual**: por `tx.execute(sql```)` un `timestamptz`/`date` llega como string; por el template de postgres-js llega como `Date`. El SQL crudo devuelve claves `snake_case` mientras `$inferSelect` es camelCase. La tabla de tipos está en `client.ts` y el candado es `tests/unit/raw-sql-row-shape.test.ts`.
- **`CREATE OR REPLACE FUNCTION` borra `proconfig`**: hay que repetir `SET search_path` en la definición para no perder el hardening hecho con `ALTER FUNCTION` (migraciones 056 y 060; la 125 ya lo repite).
- **Enum recién agregado**: no se puede usar en la misma transacción (error 55P04); se compara por `::text`, como en la 025.
- **Índices de expresión bajo RLS**: no se usan si la función no es LEAKPROOF (`AT TIME ZONE` no lo es). Por eso el día ART se filtra por rango UTC con `artDayRangeUtc()`, y los `EXPLAIN` se corren con el rol real. La 054 dropeó dos índices así y la 063 movió un `lower()` a columna generada. `CURRENT_DATE` se evalúa en la zona de la sesión (UTC en CI y Supabase), así que no sirve para sembrar "ayer en Argentina" (src/shared/time/art-date.ts).
- **`current_setting()` en policies** va envuelto en `(SELECT ...)` (migración 052).
- **`psql -c` con varias sentencias** corre como una sola transacción: si falla la última se deshacen las anteriores aunque hayan impreso `UPDATE n` (comportamiento del cliente psql).

### Conexión y pool

- `client.ts` abre `postgres()` con `max = DATABASE_POOL_MAX` (default **3** por instancia, pensado para serverless; subirlo solo en Railway y tests de integración), `idle_timeout` 20 s, `max_lifetime` 30 min y `prepare: false`. El TLS lo fija `src/shared/db/ssl.ts`; el `sslmode` del DSN no decide nada (src/shared/db/client.ts, src/shared/db/ssl.ts).
- El idle timeout y el max lifetime existen porque Fluid Compute de Vercel retenía conexiones ociosas y producción se quedaba sin conexiones (`EMAXCONNSESSION`).
- Web (Vercel) y workers (Railway) deben conectarse al pooler de Supabase (Supavisor) en transaction mode, puerto 6543, no a la conexión directa 5432 (`db.<ref>.supabase.co` ya no resuelve). El código es compatible (`prepare: false` más `SET LOCAL` dentro de transacciones). La configuración real de las variables de producción no se puede comprobar desde el repo.
- El usuario en `DATABASE_URL` tiene la forma `turnogol_app.<project-ref>`; `WORKER_DATABASE_URL` usa `turnogol_worker`. Cambiar una variable exige redeploy en Vercel y reinicio en Railway. Después de un `ALTER ROLE ... PASSWORD`, el pooler sigue sirviendo la credencial vieja unos 10 minutos (error 28P01): esperar y reintentar (depende del pooler de Supabase).
- Producción corre **Postgres 17**, y local y CI también (`supabase/config.toml` tiene `major_version = 17`; el job de integración usa `postgres:17-alpine`).

### Backups y recuperación

- El proyecto Supabase de producción (plan Pro) **no tiene Point in Time Recovery contratado**. Hay un backup físico diario (~03:45 UTC) con 8 días de retención: el RPO real es de **hasta 24 horas** de pérdida. Depende de la cuenta de Supabase; `docs/guias/runbook.md` dice lo mismo.
- Drill de restauración del 2026-08-24 (Restore to new project): RTO de base menor a 5 min con 35 MB, y conteos, policies, roles y extensiones idénticos. El runbook pide repetirlo cada trimestre y cada vez que cambia el plan de Supabase, contra un proyecto nuevo, con objetivo RPO < 24 h y RTO < 1 h.
- `pg_dump` manual: `--format=custom --no-owner --no-acl`, excluyendo el schema congelado `pgboss` de pg-boss 9. El schema `pgboss_v12` va en el backup porque lo crea la migración 104.
- Si la base está inaccesible: revisar el status de Supabase, el pool de conexiones (más de 90% sugiere un leak) y las queries bloqueantes en `pg_stat_activity`. Nunca ejecutar SQL directo en producción sin backup verificado, dentro de una transacción y registrándolo en `audit_logs` (`docs/guias/runbook.md`).

### Precio del plan en la base

- El monto del plan **no es una columna**: lo calcula `src/modules/billing/pricing.ts` sobre `billed_courts`. El catálogo vigente (slug `turnogol-por-cantidad`, migración 117, que lo inserta inactivo: activarlo es un paso aparte) cobra por cantidad exacta de canchas: 1 a 7 = $45.000, $65.000, $80.000, $95.000, $110.000, $125.000 y $135.000 por mes, con 20% de descuento anual; 8 o más es por cotización. `plans.price_monthly` / `price_annual` son referencia heredada sin uso.
- Las suscripciones viejas conservan su catálogo (`catalogPricing`): la regla lineal "primera + (n-1) x extra" con 10% anual.
- `price_versions` solo existe como schema: no se lee en ningún lugar de `src/` (el precio sale de `plans` y de `pricing.ts`). Sus `price_monthly` / `price_annual` se conservan como histórico insert-only de las bandas, sin borrar, para no romper la trazabilidad. `tenant_subscriptions.price_locked_until` solo aparece en el schema; nunca se lee ni escribe.
- Los tests de precio son `tests/unit/pricing-por-cancha.test.ts`, `tests/unit/pricing-plus.test.ts` y `tests/integration/pricing-sync.test.ts`; este último compara `plans-data.ts` (todavía con la lista plana anterior) contra la fila activa de una base armada solo con migraciones (slug `turnogol`). Detalle del modelo comercial en `docs/producto/plan-y-suscripcion.md`.

### Performance

- La auditoría de performance agregó `idx_audit_logs_created` sobre `audit_logs(created_at)` (migración 081; no `(action, created_at)`, porque la purga de retención no filtra por `action`). La 081 dropeó 4 índices (`payments_mp_id`, `tournament_stages`, `tournaments_public`, `notifications_tenant`). Las migraciones 053 y 054 dropearon muchos más (unos 22 en la 053 y 2 en la 054) (src/shared/db/migrations/081_perf_indexes.sql).

## Por qué

- **SQL a mano y espejo idéntico** (vigente): el SQL incluye RLS, triggers y grants que drizzle-kit no genera, y un test atrapa la divergencia del espejo.
- **Append-only y roll-forward** (vigente): producción se aplica sola al mergear a `main`; editar una migración aplicada no cambiaría nada y confundiría.
- **Edición única de la 001** (2026-10-30, OK del dueño): hacía falta para que corra en la imagen nueva de Supabase.
- **Expand and contract** (vigente): web y base se despliegan en momentos distintos; sacar una columna en el mismo release rompe la ventana.
- **Wipe sin replica role** (2026-07-23): Supabase no da superusuario real.
- **Purga de `audit_logs` a 24 meses** (2026-07-23, dueño): se purga, no se archiva.
- **Sin PITR hoy** (verificado 2026-08-24): se acepta hasta 24 h de pérdida; contratar PITR no está decidido (ver "No decidido").

## Lo que ya no es así

- **`complex_id`, `court_prices` y `fixed_bookings`** del Plan de Sistema v1.0 (junio 2026) ya no existen: la clave de aislamiento es `tenant_id`, el precio vive en `courts.pricing` y los turnos de abonado son `bookings` tipo `fixed`. Sigue vigente que los montos son centavos enteros y que los jugadores son cross-tenant.
- **Push web** (decisión 2026-12-01): `push_subscriptions`, `player_push_subscriptions`, `push_send_log` y `player_reminder_sends` quedaron sin escritores. Siguen en el schema como residuo, y `notifications` mantiene `channel 'push'` en el enum. Se bajan en una migración aparte con expand and contract (no existe todavía; es tarea técnica pendiente). `staff_agenda_state` se conserva.
- **Migración 095** (precio uniforme $30.000 por cancha, 10% anual): superada por el plan `turnogol-por-cantidad` de la migración 117; el catálogo lineal solo queda para suscripciones viejas.
- **Fotos históricas de migraciones** (26 al 2026-06-12, 35 al 2026-07-07, 103 en producción al 2026-10-30, reparación de `schema_migrations` el 2026-07-26, migraciones 002 a 007 no idempotentes): datos viejos. El número vivo es el del árbol de migraciones (hoy 149; la 104 creó `pgboss_v12`).
- **Aplicar migraciones a mano con `supabase link` + `db push`** o regenerar el espejo con `pnpm db:sync-supabase`: ya no. Hoy se aplica sola al mergear a `main` y el espejo se copia a mano.
- **Postgres 15 en `config.toml` y CI**: se llevaron a 17.
- **`max: 10` fijo del pool**: el default real es 3.
- **"Última defensa PITR de Supabase Pro"**: no existe porque el PITR no está contratado.
- **Toda tabla aislada tiene índice simple en `tenant_id`** (afirmación vieja de doc12): es la norma, no una garantía.

## No decidido

- **Import `shared` → `modules`**: `src/shared/db/audit.ts` importa en forma dinámica `@/modules/auth/auth.middleware`, contra la regla de capas. Deuda sin urgencia (ver `docs/tecnico/arquitectura.md`).
- **Canchas divisibles** (`courts.parent_court_id` de un solo nivel y tabla `booking_court_claims` con EXCLUDE por hoja): diseño pausado por el dueño el 2026-11-10. No se implementó nada; no existen esas columnas ni tabla (decisión del 2026-11-10).
- **Cuándo contratar PITR**: sin decidir. Hoy no hay PITR, hay backup diario y se puede perder hasta 24 h.
- **`pricing-sync.test.ts` y el catálogo por cantidad**: el test sigue atado al catálogo plano anterior (`plans-data.ts`, slug `turnogol`); no hay un test que compare la fila `turnogol-por-cantidad` de la base con `COURT_COUNT_PRICES`. Pendiente técnico.
- **Retirar las tablas muertas de push** (migración aparte, expand and contract): decidido el 2026-12-01, todavía no construido.
