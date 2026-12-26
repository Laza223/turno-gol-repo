---
tema: Multi-tenancy y aislamiento por RLS
verificado: 2026-12-26
codigo:
  - src/shared/db/client.ts
  - src/shared/db/migrations
  - supabase/migrations
  - src/server/middleware/
  - src/modules/bookings/booking.checkout.ts
  - middleware.ts
  - src/modules/relationships/ptr.service.ts
  - src/modules/tenants/tenant.service.ts
  - src/shared/jobs/workers/data-retention-cleanup.worker.ts
  - tests/integration/isolation.test.ts
  - tests/integration/isolation-app-role.test.ts
  - scripts/launch-check.ts
---
# Multi-tenancy y aislamiento por RLS

> Fuente de verdad sobre cómo se aíslan los datos de cada complejo. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Todos los complejos comparten una sola base de datos. Para que uno no pueda ver los datos de otro, cada tabla con datos de un complejo lleva su `tenant_id` y la propia base (PostgreSQL, "RLS" = seguridad a nivel de fila) filtra las filas según el complejo que está haciendo el pedido. Una fuga entre complejos no es un bug común: es una brecha de seguridad (Ley 25.326).

## Cómo funciona hoy

### Un solo schema, RLS con `tenant_id`
- Un único schema de PostgreSQL con `tenant_id` en cada tabla aislada (ADR-001; se descartaron schema por tenant y base por tenant).
- Cada tabla aislada tiene `ENABLE` y `FORCE ROW LEVEL SECURITY` y policies separadas `tenant_isolation_select/insert/update/delete` sobre `NULLIF(current_setting('app.current_tenant_id', true), '')::uuid`, envueltas en `(SELECT ...)` desde la migración 052 (src/shared/db/migrations/006_rls_policies.sql, 052_rls_initplan_wrap.sql).
- Sin contexto seteado, `current_setting` da NULL y no matchea ninguna fila (falla cerrado). Un INSERT con otro `tenant_id` lo rechaza el `WITH CHECK`.
- Un test de aislamiento falla si una tabla con RLS no tiene FORCE (migraciones 021 y 036; tests/integration/isolation.test.ts).
- Un staff solo ve datos de su complejo. Del jugador ve solo lo que pasa en su complejo (reservas, abonados, relación: nombre, teléfono, no-shows y ban propios). Nunca ve reservas, plata ni bans del jugador en otros complejos.

### Contexto por request
- El contexto se fija con `set_config(..., true)` (equivale a `SET LOCAL`, nunca `SET` sin `LOCAL`) dentro de una transacción (src/shared/db/client.ts):
  - `withTenantContext(tenantId)` para staff (`app.current_tenant_id`).
  - `withPlayerContext(playerId)` para el jugador, que es cross-tenant (`app.current_player_id`, sin `tenant_id`).
  - `withSystemAdminContext(id)` para `/super-admin` (`app.current_system_admin_id`).
- Un request es de uno solo de los tres, salvo el modo "jugador dentro de un complejo": no existe un helper `withPlayerInTenantContext`; se arma a mano con `withPlayerContext` más `set_config('app.current_tenant_id', id, true)` en la misma transacción (src/modules/bookings/booking.checkout.ts, lo llama `createBookingAndCheckout`). El `tenantId` sale siempre del slug validado en el servidor, nunca de un valor del cliente. `withContext({playerId, tenantId})` setea ambas variables pero solo lo usan los tests.
- La API de la app (`/api/mobile/v1`) toma al jugador del header `Authorization: Bearer`, nunca de cookies (`withPlayerApp`, src/server/middleware/with-player-app.ts). Ese wrapper no abre transacción: la abre con `withPlayerContext` cada service, o el handler si consulta la base directo. Las lecturas sin cuenta (`withPublicApp`) no identifican a nadie, porque la respuesta la comparte el CDN.
- El JWT del admin trae `tenant_id` (en `app_metadata`); el del jugador trae `player_id` sin `tenant_id` (src/modules/auth/auth.middleware.ts).
- Nunca se hardcodean credenciales, tokens ni URLs de producción.

### Orden real de `withTenant()` (src/server/middleware/with-tenant.ts)
1. `extractAuthUser`; tiene que ser staff y traer `tenantId`.
2. Rol releído de `tenant_staff_members` (`getStaffRole`): el claim `role` del JWT no se confía.
3. Estado del complejo: bloqueado, borrador (solo lectura hasta que el dueño lo reclama), suspendido (solo lectura), plan vencido.
4. Rate-limit opcional.
5. Recién ahí `withTenantContext` envuelve el handler.
- `middleware.ts` (edge) corre anti-CSRF por Fetch-Metadata, rate-limit y request-id. Su matcher incluye las rutas de API (`/api/public`, `/api/auth`, `/verify`, `/api/billing`, `/api/bookings`, `/api/player/bookings`) y también rutas de UI del panel (`/dashboard`, `/grilla`, etc.) para refrescar la sesión. No es el middleware el que setea el contexto de tenant: lo hace `withTenant()`.

### Dos roles de base y defensa en profundidad
- `getDb()` usa el rol `turnogol_app`: con RLS, sin superuser ni BYPASSRLS. `scripts/launch-check.ts` verifica que no tenga BYPASSRLS.
- `getWorkerDb()` / `getWorkerSql()` usan `turnogol_worker` (NOLOGIN BYPASSRLS, migración 038, `WORKER_DATABASE_URL`, pool propio). Solo para workers pg-boss, super-admin y resolución previa al tenant (por ejemplo `getStaffTenant`, que corre antes de conocer el tenant). **Nunca para requests HTTP de usuarios.** Los crons cross-tenant (dunning, expiración de pruebas, retención, reconciliación, métricas de super-admin) lo necesitan; si la app corriera como superuser el RLS no existiría.
- Además de RLS va **siempre** un filtro explícito `WHERE tenant_id = ...` (o `player_id = ...`), obligatorio en tablas sensibles (bookings, payments, cash_flows). En el entorno de tests la base entra con un rol BYPASSRLS (postgres): ahí el filtro explícito es la única barrera, y un query sin contexto bajo RLS devuelve 0 filas. Caso típico: `INSERT ... ON CONFLICT (client_idempotency_key)` + `SELECT` de fallback sin `AND tenant_id`, porque ese índice único es global.
- Un `player_id` que llega del cliente se valida con `playerBelongsToTenant` antes de escribirlo, y el guard vive en el service, no en la Server Action (src/modules/relationships/ptr.service.ts; usado en abonados, bookings y bans). Sin eso un complejo podría ganar acceso a nombre, correo y teléfono de alguien que nunca fue su cliente. `ensurePTR` y `applyNoShowStrike` crean `player_tenant_relationships` sin esa precondición.
- Para un jugador, las rutas que joinean tablas por tenant necesitan una policy de jugador: `player_read_court` (migración 027) deja leer solo las canchas donde el jugador tiene al menos una reserva propia (sin ella "Mis reservas" quedaba vacío). La view `public_courts_summary` nunca se implementó. Un test IDOR necesita control positivo.
- Quién es el staff "preferido": `getStaffTenant(staffUserId, preferredTenantId)` toma el `tenant_id` del JWT si el staff tiene membresía activa ahí y, si no, cae a la membresía activa más antigua. La suplantación del super admin pasa el tenant impersonado como preferido (src/modules/tenants/tenant.service.ts).

### Inventario de tablas por régimen
La lista mantenida vive en `.claude/rules/tablas-y-rls.md`; se contrasta con las migraciones. Resumen:
- **Aisladas (`tenant_id` + RLS):** courts, bookings, abonados, payments, cash_flows, daily_cash_opens, daily_cash_closes, tenant_subscriptions, notifications, audit_logs, tenant_player_bans, tenant_staff_members, analytics_events (con `tenant_id` nullable), canteen_products, canteen_tabs, stock_movements, las 6 `tournament_*`, booking_write_offs, booking_settlements, staff_agenda_state, whatsapp_connections, whatsapp_chats, whatsapp_messages. `push_subscriptions` sigue existiendo pero sin escritores desde el 2026-12-01.
- **Globales sin RLS** (sin policies): `tenants`, `plans`, `price_versions`, `processed_webhooks`. El rol web no puede borrar `tenants`, `players`, `staff_users` ni `processed_webhooks`, y no escribe el catálogo comercial (`plans` y `price_versions` son de solo lectura, migración 085). La baja de un complejo es un estado, no un DELETE.
- **Globales con RLS relacional y FORCE** (sin `tenant_id`): `players` (un admin solo ve jugadores con una `player_tenant_relationships` en su complejo; el jugador ve y actualiza solo su perfil) y `staff_users` (solo staff del mismo tenant).
- **Híbridas** (`tenant_id` + RLS de jugador): `player_tenant_relationships` (dual staff/jugador), `reviews` (lectura pública `USING (true)` + INSERT del jugador dueño de un booking `completed`) y `player_favorites` (por `app.current_player_id`).
- **Operacionales:** `feature_flags` (`tenant_id` NULL = default global; con valor = override por complejo) y `system_admins` (self-scoped por `app.current_system_admin_id`).
- **Del sistema, denegadas para la app** (RLS + FORCE sin policies y cero permisos para `turnogol_app`; las escribe solo el pool de workers): `push_send_log` (059), `ops_alerts` (097), `rival_alert_sends` (099), `player_reminder_sends` (114), `tenant_handoffs` (128), `sellers` y `tenant_sellers` (132).
- **RIVAL:** en v1 (099) las tablas van con RLS solo por `app.current_player_id` (`rival_matches`, `rival_participants` y `rival_alert_subscriptions` tienen `tenant_id`; `rival_match_contacts` y `rival_reports`, no). Todo lo posterior (migraciones 130 a 147) es deny-all para la app, tenga o no `tenant_id`: `rival_matchdays`, `rival_matchday_entries`, `rival_matchday_results`, `rival_fijos`, `rival_fijo_members`, `rival_player_cards`, `rival_link_attempts`, `rival_venue_requests`, `rival_clubs`, `rival_club_members`, `rival_club_matches`, `rival_club_results`, `rival_searches`, `rival_search_contacts`, `rival_search_applications`, `rival_search_reports`, `rival_blocks`, `rival_person_reports`, `rival_suspensions`, `rival_link_vetoes` y `rival_card_awards`. La app llega solo por funciones `SECURITY DEFINER` con `SET search_path`; el worker recibe permisos puntuales por tabla. Detalle en `.claude/rules/tablas-y-rls.md`.
- **RLS dual** en `bookings` y `player_tenant_relationships`: policy de admin por `app.current_tenant_id` y de jugador por `app.current_player_id`. La policy Realtime `realtime_tenant_select` existe solo en `bookings`, es `TO authenticated` y lee `auth.jwt() -> app_metadata.tenant_id`. El único acceso directo con JWT es el Realtime de la grilla admin (el storage es Cloudflare R2). `turnogol_app` queda sujeto solo a las policies de `current_setting`.

### Casos particulares
- **`reviews`** es la única tabla con permisos por columna: el rol web no puede leer `player_id` (`GRANT SELECT` solo de id, tenant_id, booking_id, rating, comment, created_at; migración 084). Una columna nueva no es legible hasta que una migración la agrega al GRANT, y un `.returning()` pelado sobre `reviews` rompe en runtime. La lectura es `USING (true)` porque el portal público muestra reseñas sin sesión y RLS es por fila.
- **`analytics_events`** (072): SELECT y DELETE exigen `tenant_id` propio, INSERT acepta el propio o NULL (hay tráfico sin complejo), append-only (REVOKE UPDATE) y no guarda identificadores de persona.
- **`staff_users` y `players`** solo tienen policy de lectura para el rol de app (y UPDATE del propio perfil en `players`): toda escritura pasa por el pool worker (`upsertStaffUser` en src/modules/staff/staff.service.ts; `getOrCreatePlayer` en src/modules/players/player.service.ts). `inviteStaffAction` se separa en preflight bajo `withTenantContext`, upsert por pool worker y vínculo a `tenant_staff_members`.
- **Límite conocido:** `tenants` no tiene RLS (ninguna migración la habilita), así que la app puede modificar la fila de otro complejo y el filtro explícito por `tenant_id` es la única barrera ahí.
- **Linter de Supabase:** los avisos `auth_rls_initplan` son falso positivo (la 052 ya envolvió las policies); los `multiple_permissive_policies` se dejan porque son la RLS dual. La única fuente válida del estado de las policies es `pg_policies` en la base viva, no el SQL de las migraciones.

### Checklist para una tabla nueva aislada
1. Columna `tenant_id UUID NOT NULL REFERENCES tenants(id)` con índice.
2. Policy RLS más `FORCE ROW LEVEL SECURITY`.
3. `DELETE` manual en src/shared/jobs/workers/data-retention-cleanup.worker.ts (el wipe de un complejo no cascadea).
4. Caso en tests/integration/isolation.test.ts y entrada en la lista declarada de tests/integration/isolation-app-role.test.ts.
5. Si lleva endpoint nuevo: contexto de tenant + filtro explícito + test de no fuga. Si lleva job nuevo: contexto explícito y `audit_logs` con el `tenant_id` correcto.
- Las migraciones se numeran sobre `origin/main` y se copian idénticas al espejo de `supabase/migrations/`.

### Tests y CI
- El aislamiento tiene suite propia que corre en CI como job bloqueante "Integration & Isolation (BLOCKING)": `pnpm test:isolation` (tests/integration/isolation.test.ts: unos 20 bloques y 77 casos) y `pnpm test:isolation:rol-real` (17 archivos con el rol real de la app).
- `scripts/launch-check.ts` verifica que `turnogol_app` no tenga BYPASSRLS.

### Si hay una posible fuga (runbook)
Una posible fuga cross-tenant es SEV-1: contención en menos de 5 minutos (rollback, deshabilitar el endpoint o parar la app entera), evaluación en menos de 30, verificar RLS con `SET LOCAL` como rol app (no superuser), avisar a los complejos afectados en menos de 48 horas y un post-mortem que agregue el caso a la suite de isolation (`docs/guias/runbook.md`). Es mejor que la app esté caída a que filtre datos.

## Por qué
- Una sola base con RLS: costo mínimo, un solo schema para migraciones y backups, soporte nativo de Supabase y RLS maduro (ADR-001, 2026-04-17).
- `SET LOCAL` y nunca `SET`: con el pooler de Supabase en transaction mode, un `SET` sin `LOCAL` dejaría el tenant seteado al reusar la conexión para otro complejo.
- Filtro explícito además de RLS (2026-09-03): la campaña de mutación encontró 6 queries de idempotencia sin `AND tenant_id`.
- `players` y `staff_users` con RLS (2026-08-24): sin eso un staff podría leer datos personales de jugadores de otros complejos.
- Ante la duda, una tabla con datos que puedan exponer información de un complejo a otro lleva `tenant_id` y RLS (2026-10-13).
- `staff_users`/`players` escriben por el pool worker porque sin policies de escritura fallaban invitaciones y todo login/signup de jugador (2026-08-24).

## Lo que ya no es así
- Las listas de tablas de doc5, doc6, doc12, doc13, ADR-001 y el protocolo de lanzamiento ("12", "13", "18" o "34 tablas") son fotos viejas (junio a octubre 2026): no valen. Vale `.claude/rules/tablas-y-rls.md` contrastada con las migraciones.
- "84 tests de aislamiento en 9 categorías" (protocolo del 2026-06-09): hoy son unos 77 casos en isolation.test.ts más la suite de rol real, y siguen siendo bloqueantes.
- El middleware de edge no setea el contexto de tenant (como decía doc12 §9): lo hace `withTenant()`. Tampoco es cierto que `auth.jwt()` cubra storage o queries del frontend.
- `products` (migración 046) ya no existe; la 021 aplicó FORCE a 13 tablas incluyendo esa.
- `withPlayerInTenantContext` no existe (ver arriba).
- El riesgo de que `getStaffTenant` devolviera a ciegas la membresía más antigua (tech-debt del 2026-09-07) está resuelto en el código. Si se invita a la misma persona a dos complejos igual conviene correr la sonda de la fase 2A.
- Push web: `push_subscriptions` y `push_send_log` son residuo desde el 2026-12-01 (fin del push web); las rutas de push subscribe/unsubscribe ya no existen.

## No decidido
- Tablas muertas del push web (`push_subscriptions`, `push_send_log`, `player_push_subscriptions`, `player_reminder_sends`): hay que retirarlas con expand & contract en una tarea técnica aparte; hoy siguen en la base.
- Hoy no hay PITR: el backup es diario y se puede perder hasta 24 h de datos. Cuándo contratar PITR no está decidido (relevante para el runbook de fuga).
