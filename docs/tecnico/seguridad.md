---
tema: Seguridad
verificado: 2026-12-26
codigo:
  - src/modules/payments/webhook-auth.ts
  - src/lib/crypto/encrypt.ts
  - src/shared/env.ts
  - next.config.ts
  - middleware.ts
  - src/shared/security/
  - src/shared/rate-limit/
  - src/server/middleware/with-tenant.ts
  - src/modules/staff/guards.ts
  - src/modules/auth/
  - src/app/api/auth/
  - src/app/api/mp/
  - src/app/api/webhooks/
  - src/app/api/mobile/
  - src/server/middleware/with-player-app.ts
  - src/server/middleware/with-public-app.ts
  - src/lib/kapso/signature.ts
  - src/lib/supabase/
  - src/shared/observability/csp-report.ts
  - src/shared/lib/logger.ts
  - src/shared/lib/redact-query-params.ts
  - src/lib/sentry-pii-scrub.ts
  - src/shared/db/schema/audit-logs.ts
  - src/shared/runtime-env.ts
  - scripts/launch-check.ts
  - supabase/config.toml
  - .github/workflows/security.yml
---
# Seguridad

> Fuente de verdad sobre seguridad. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Las defensas de TurnoGol: cómo se prueba que un webhook es de MercadoPago, cómo se cuidan los tokens de cada complejo, cómo se loguea la gente (staff y jugadores), qué cabeceras y límites de uso hay, y cómo se evita que un complejo vea datos de otro. El aislamiento por RLS en sí está en `docs/tecnico/multi-tenancy-y-rls.md`.

## Cómo funciona hoy

### Baseline
- Queries parametrizadas con el ORM y validación con Zod, HTTPS, auth en los endpoints, RLS con tests de aislamiento, secretos en variables de entorno, CSP, CSRF por SameSite + Fetch Metadata y rate limiting en auth y búsqueda.
- Los datos de tarjeta nunca se guardan: los maneja MercadoPago.
- Capas de aislamiento (defensa en profundidad): JWT con `tenant_id`, `SET LOCAL`, RLS, rol sin BYPASSRLS, doble filtro `WHERE tenant_id` y tests en CI (`pnpm test:isolation` y `test:isolation:rol-real`) (package.json).
- No existe un "Feature Gate" ni un "Audit Logger" como middleware universal: los feature flags se chequean a mano (src/shared/feature-flags.ts) y `audit_logs` se escribe dentro de cada service.
- Gate de CI `pnpm-audit`: ante una vulnerabilidad crítica o alta se actualizan solo los parches necesarios, sin tocar el gate. El workflow `security.yml` escanea secretos con gitleaks e incluye el job "Ningún workflow aprueba PRs" (patrones en `.github/no-aprobar-pr.grep`), porque GitHub Actions puede crear y aprobar PRs desde 2026-09-08 (.github/workflows/security.yml).

### Webhook de MercadoPago
- Verifica firma HMAC-SHA256 contra dos claves: `MP_WEBHOOK_SECRET` (app Suscripciones) y `MP_WEBHOOK_SECRET_CHECKOUT` (app Checkout Pro), porque cada aplicación de MP tiene su propia clave. El `data.id` va en minúsculas en el manifest. Sin ninguna clave configurada solo pasa fuera de producción (src/modules/payments/webhook-auth.ts). Fuera de producción también vale `MP_WEBHOOK_TEST_BYPASS_SECRET` (la misma cuenta HMAC, para los scripts de replay).
- Un aviso con forma de MercadoPago que no pasa la firma recibe 401 y además sale un mail a los super admins, como mucho uno por hora (si la firma está bien hecha pero es vieja, no sale mail) (src/app/api/webhooks/mercadopago/route.ts).
- El `ts` del manifest tiene una ventana de 6 horas (`WEBHOOK_TS_TOLERANCE_MS`). Se normaliza a milisegundos (si es menor a 1e12 se multiplica por 1000, porque los scripts replay/probe firman en segundos). Falla abierta a propósito: un `ts` ilegible o futuro pasa; solo rechaza con certeza de vejez y lo loguea. Por eso ningún fixture puede firmar con un `ts` congelado.
- El webhook no tiene rate limit ni pasa por Fetch Metadata.
- El webhook de WhatsApp (Kapso) verifica HMAC-SHA256 del body crudo con `KAPSO_WEBHOOK_SECRET`; sin la variable rechaza en producción (src/lib/kapso/signature.ts).
- El `state` del OAuth de MP (conexión del complejo) va firmado con HMAC (clave `MP_CLIENT_SECRET`) y vive 10 minutos (`STATE_TTL_MS`). Un state vencido o con `ts` futuro redirige con `mp_invalid_state`; cambiar las credenciales deja los OAuth a medio camino fallando (src/app/api/mp/callback/route.ts). `launch:check --probe-only` usa a propósito un intercambio OAuth inválido.

### Secretos y cifrado
- `tenants.mp_access_token` y `mp_refresh_token` se guardan cifrados (AES-256-GCM). `tenants` es global y sin RLS: el cifrado es la única barrera, y jamás se loguean ni se devuelven (src/lib/crypto/encrypt.ts).
- `tenants.mp_user_id` tiene índice único (`uq_tenants_mp_user_id`, migración 069): una cuenta de MP cobra para un solo complejo.
- `ENCRYPTION_KEY` tiene que ser exactamente 64 caracteres hex (32 bytes); el schema de env del boot lo exige (`^[0-9a-fA-F]{64}$`, no "mayor o igual a 32"). Los workers también la necesitan. Es una sola clave, sin versionado (src/shared/env.ts).
- Rotarla exige poner en NULL los tokens de MP de todos los tenants y que cada complejo reconecte MercadoPago. No existe tabla `encryption_keys` ni re-cifrado gradual.
- `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `RESEND_API_KEY` y `SENTRY_AUTH_TOKEN` nunca llevan prefijo `NEXT_PUBLIC_`. `.gitignore` excluye `.env`, `.env.local`, `.env.production` y `.env*`. El schema real está en src/shared/env.ts (Zod 4): valida `ENCRYPTION_KEY`, `MP_CLIENT_ID`/`MP_CLIENT_SECRET`, `MP_WEBHOOK_SECRET` (obligatoria en prod), `MP_WEBHOOK_SECRET_CHECKOUT` (opcional), `IMPERSONATION_COOKIE_SECRET`, etc.
- Rotar `SUPABASE_SERVICE_ROLE_KEY` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Settings > API > Rotate keys, env de Vercel y redeploy), por filtración o de forma preventiva anual, invalida todas las sesiones y hay que avisar antes. Es procedimiento del proveedor, no se prueba desde el código.
- Las credenciales de `launch:check` y del entorno: nunca hardcodear tokens ni URLs de producción.

### Logs y Sentry sin datos personales
- `DrizzleQueryError.message` incluye los parámetros enlazados (credenciales cifradas, datos personales, montos). El logger recorta los params de toda cadena (`redactQueryParams`) y el tapado previo a Sentry (`scrubEvent`) mira el contenido además de los nombres de clave. No armar el mensaje a mano por fuera del logger (src/shared/lib/redact-query-params.ts, src/shared/lib/logger.ts, src/lib/sentry-pii-scrub.ts).

### Cabeceras y CSP
- Configuradas en next.config.ts: CSP condicional dev/prod, HSTS `max-age=63072000; includeSubDomains; preload`, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy y Permissions-Policy.
- La CSP usa `script-src 'self' 'unsafe-inline'` (más `'unsafe-eval'` solo en dev). Se probó nonce + `strict-dynamic` y se revirtió: rompe la hidratación de las páginas estáticas, porque Next solo inyecta el nonce en SSR dinámico. Se decidió no usar nonce.
- `connect-src` incluye `*.supabase.co` y `wss://*.supabase.co` explícito (si no, se bloquea el WebSocket de Realtime) , `*.mercadopago.com` y `tiles.openfreemap.org` (estilo, tiles y fuentes del mapa). `img-src` incluye unsplash, `tile.openstreetmap.org` (respaldo del mapa) y R2. `worker-src` sigue en `'self'`: el worker de MapLibre se sirve desde nuestro dominio.
- Los reportes de violación van a `POST /api/csp-report` (rate limit `cspReport`, 20 por minuto por IP). Se deduplican por (directiva, URI bloqueada) con un mapa acotado y se loguean a Sentry en nivel warning (src/shared/observability/csp-report.ts).
- `/monitoring` es el túnel de Sentry del navegador (`tunnelRoute`) y no debe bloquearse en proxies ni WAF.
- Un `backdrop-filter` crea bloque contenedor: un `position: fixed` dentro de un vidrio se ubica contra el vidrio. Menú de cuenta, hojas y avisos van en portal de Radix fuera del vidrio (src/components/ui/glass-sheet.tsx).

### CSRF
- Fetch Metadata (src/shared/security/fetch-metadata.ts, cableado en middleware.ts) rechaza con 403 `CROSS_SITE_FORBIDDEN` solo los métodos mutantes (POST/PUT/PATCH/DELETE) con `Sec-Fetch-Site: cross-site`. Sin header, `same-origin`, `same-site` y `none` pasan. Cubre `/api/billing`, `/api/bookings` y `/api/player/bookings`; no cubre el webhook de MP ni los callbacks de MP y auth. Corre antes del rate limit.
- No hay tokens anti-CSRF propios: el riesgo está aceptado porque lo cubren las Server Actions de Next (rechazan Origin distinto del Host), las cookies de sesión `SameSite=Lax`, la auth obligatoria en route handlers y Sec-Fetch-*.

### Rate limiting (Upstash)
Políticas en src/shared/rate-limit/policies.ts. "Cerrada" = si Upstash cae, se deniega; "abierta" = se permite.
- Magic link y recuperar contraseña: 5 por 60 s por email (cerrada). Login de staff: 8 cada 5 min por email (cerrada). Registro: 5 cada 10 min por IP (cerrada). Verify y `/api/auth/*`: 10 por 60 s por IP (cerrada). Mail de verificación del dueño: 3 cada 10 min (cerrada).
- `/api/public/*` (availability, etc.): 30 por 60 s por IP, abierta. El request 31 desde la misma IP da 429. La home gasta del mismo balde: cada búsqueda pide `/api/public/search` y hasta tres disponibilidades.
- Admin CRUD: 100 por 60 s por tenant. Reservas del jugador: 20 por 60 s por jugador. Crear reserva pública: 5 por 60 s por IP + complejo. Webhooks de MP: sin límite.
- API de la app (`/api/mobile/v1`), con límites propios: buscar, ficha y horarios 300 por 60 s por IP (`mobileCatalog`); mis reservas y favoritos 120 por 60 s por jugador (`mobilePlayer`). Las dos abiertas. Pedir el código de ingreso: 20 cada 10 min por IP, cerrada, más `authMagicLink` por mail (`mobileAuthCode`). Alta de sesión: 30 por 60 s por cuenta, abierta (`mobileSession`).
- Hay además políticas para RIVAL (`rival*`), geo, story, `profileViewed`, `expiredContactClick`, `adminAvailabilityCheck` y `superAdminAction`.
- Con credenciales dummy de Upstash las políticas cerradas (`authMagicLink`, `authVerify`, `authPassword`, `authRegister`, `authEmailVerify`, `mobileAuthCode`, `rivalLinkGuess`) bloquean en producción login, magic link, registro, el código de la app y el resto de lo que cubren. Con un `SENTRY_DSN` dummy la app corre pero pierde los errores. `launch:check` exige `UPSTASH_REDIS_REST_URL`/`TOKEN` (scripts/launch-check.ts).
- Contra denial of inventory (alguien que retiene turnos sin pagar) la protección real es `publicBookingCreate` más el vencimiento del hold a los 6 minutos (src/shared/jobs/definitions.ts).

### Autenticación
- Jugadores: Google OAuth (`signInWithOAuth`) o Magic Link por email (`signInWithOtp`), sin contraseñas. Staff: email + contraseña (ADR-013, que reemplazó a ADR-002 para staff; el magic link quedó deprecado para staff) (src/modules/auth/auth.service.ts).
- "Sin contraseñas" lo hace cumplir el primer ingreso por mail o Google: la cuenta que todavía no tiene un rol grabado pierde la contraseña y el segundo factor que traiga, con la sesión de quien está entrando (así esa sesión sigue y las demás se cierran; con la llave de administrador se cerrarían todas). `provisionPlayer` además no da de alta desde una sesión abierta con contraseña (src/modules/auth/unclaimed-account.ts, src/lib/supabase/own-session.ts). La regla no toca las cuentas que ya tienen un rol. Depende de que el proyecto de Supabase no exija la contraseña actual para cambiarla: si se prende, el alta de jugadores falla.
- Sesión Supabase: `jwt_expiry = 3600` (1 h) y `enable_refresh_token_rotation = true` (supabase/config.toml). El refresh de 30 días es el default de Supabase, no está en el repo. El magic link expira a la hora (`otp_expiry = 3600`) y es de un solo uso.
- Casi todo el login son Server Actions (`playerLoginAction`/ingresar, `loginAction` de staff, `forgotPasswordAction`, register). Las route handlers de auth de la web son `GET /api/auth/callback` y `/api/auth/verify-email`; la app usa `/api/mobile/v1/auth/code` y `/session`.
- Recuperar contraseña es solo para staff, responde siempre igual sin revelar si el email existe y reusa el bucket `authMagicLink` por email (src/app/(auth)/forgot-password/actions.ts).
- `playerLoginAction` responde siempre `sent` aunque el email no tenga cuenta (el texto no afirma que salió el mail). El reenvío espera 60 segundos medidos contra el reloj. En `/ingresar` un corte de red deja un breadcrumb de Sentry, y una pestaña desactualizada (`UnrecognizedActionError`) muestra "La página quedó desactualizada" (src/app/(auth)/ingresar/actions.ts).
- Callback `/api/auth/callback`: tiene dos ramas, `token_hash` + `verifyOtp` (magic link, robusto a prefetch de scanners de mail) y `code` + `exchangeCodeForSession` (Google OAuth, PKCE). Por eso los templates de `supabase/templates/` (confirmation, recovery, magic_link, invite) deben pegarse en producción. Rechaza con `account_conflict` una cuenta con permisos de complejo o de super admin que entra como jugador (defensa del 2026-08-14) (src/app/api/auth/callback/route.ts).
- API de la app (`/api/mobile/v1`, en construcción): solo para jugadores y nunca con cookies. Buscar, ficha, horarios y ciudades se ven sin cuenta. Lo propio del jugador va con `Authorization: Bearer`: el token se comprueba con `auth.getUser` en cada pedido y el rol sale de `app_metadata` (src/server/middleware/with-player-app.ts). Escribir exige términos aceptados, salvo aceptarlos; la decisión del 2026-12-13 deja afuera también cancelar una reserva y dar de baja la cuenta, que la API todavía no tiene. El ingreso es con un código de 6 dígitos por mail; la respuesta al pedirlo es la misma exista o no la cuenta.
- En producción, las plantillas `magic_link` y `confirmation` y el redirect `turnogol://ingreso` (en Redirect URLs) se cargan a mano en el panel de Supabase, el redirect primero, **antes** de publicar la ruta `auth/code`. Sin el redirect, Supabase lo reemplaza por la Site URL y a la app le llega un enlace roto en vez del código.
- `user_metadata.is_player` lo puede editar el propio usuario, así que solo cuenta mientras `app_metadata` no tenga claims de staff o super admin (`isPlayerAccount`); lo usan el middleware, el login de staff y el callback (src/modules/auth/account-kind.ts). Invitar a staff a un email que ya es cuenta de jugador se rechaza con mensaje claro; las identidades quedan separadas.
- Invitar al equipo o reenviar la invitación (y `seed:system-admin`) no le da acceso a una cuenta de Auth que ya existía sin ningún rol: la borra y crea una nueva antes de seguir. Si no la puede identificar, no invita. Las cuentas con rol no se tocan (src/modules/auth/invitee-account.ts).
- La cookie de términos del ingreso con Google vence a los 10 minutos; pasado ese tiempo el jugador cae en `/aceptar-terminos`. `LoginGate` no muestra "Continuar con Google" dentro del navegador interno de Instagram, Facebook o TikTok y muestra `InAppBrowserNotice`.
- No hay PIN de administrador: el gating de acciones sensibles es por rol (ver abajo).
- Existe una contraseña fija de staff para los usuarios del seed E2E (`E2E_TEST_PASSWORD`), solo para entornos no productivos; los tests no la tipean sino que usan el mint de cookie (scripts/seed-e2e.ts).
- Deuda conocida: `findAuthUserByEmail` (src/lib/supabase/find-auth-user.ts, con copias en `scripts/seed-system-admin.ts` y en el seed de staging) pagina `listUsers` de a 1.000 hasta 10 páginas y compara el email en memoria; con más de 10.000 usuarios no encuentra a los que quedan después.

### Sesión SSR y cookies
- `@supabase/ssr` está en 0.12.7 con pin exacto (en 0.x el caret congela la minor) y `supabase-js` en 2.121.0. La versión 0.3 vieja no borraba fragmentos de cookie sobrantes y armaba credenciales corruptas (login que rebotaba) (package.json).
- El `cookieAdapter` (src/lib/supabase/server.ts) envuelve el lote entero de cookies en un solo try. El refresco de sesión vive en src/lib/supabase/middleware.ts: solo refresca cookies (no lee roles, no autoriza, no redirige); si falla reporta a Sentry con `captureMessage` y sigue; muta el request además de la respuesta (los valores vacíos se borran del request).
- El matcher del middleware es una lista explícita de rutas de UI (más rutas de API que solo piden rate limit o Fetch Metadata), con `needsSessionRefresh` como segunda barrera. Toda ruta de UI que llame a `extractAuthUser` debe estar en `SESSION_REFRESH_PREFIXES`. `/login` e `/ingresar` entran a propósito; las fichas `/[slug]` no (middleware.ts).
- Las cookies de sesión de Supabase llevan `httpOnly: false` a propósito (default de `@supabase/ssr`), porque el navegador las lee para autorizar el canal en vivo de la grilla. El test de cookie flags lo exime (tests/integration/cookie-flags.test.ts).
- Diagnóstico de cookies huérfanas (lección del 2026-09-04): `POST /login` 200 seguido de `GET /login` 200 con `last_sign_in_at` actualizado y nada en Sentry; se confirma contando cookies `sb-` en DevTools. Detalle en decisión del 2026-09-04.

### Quién puede hacer qué (guards)
- `withTenant()` (src/server/middleware/with-tenant.ts): 401 sin usuario; 403 `STAFF_REQUIRED` si no es staff; 403 si falta `tenant_id`. Relee el rol y el estado de `tenant_staff_members` con `getStaffRole` (exige `is_active = true`). El claim `role` del JWT nunca se confía (viene hardcodeado a `admin`); un staff dado de baja queda rechazado en su próximo request. El `tenant_id` vive solo en `app_metadata`.
- Por estado del complejo: `blocked`, `churned` y `deleted` dan 403 `TENANT_BLOCKED`; `draft` y `suspended` son solo lectura (GET/HEAD/OPTIONS); `trial_expired` y `free` dan `PLAN_REQUIRED` en escrituras salvo `allowExpired` (src/modules/tenants/tenant.lifecycle.ts).
- `withBillingTenant` deja pasar `canceled`, `churned` y `blocked` (para poder reactivar) y bloquea solo `deleted` y los estados no listados.
- El código Postgres 55P03 (`lock_not_available`; el rol web corta de esperar locks a los 3 s por `lock_timeout`, migración 055) se traduce en `withTenant`/`withBillingTenant` como 409 `CONCURRENT_OPERATION` en vez de 500 y no se reporta a Sentry.
- No existe `withPublicTenant`: las rutas `/api/public/*` no tienen wrapper, solo rate limit en el middleware.
- Rutas de staff: la mayoría usa `withTenant`/`withBillingTenant`, con estas excepciones de auth manual (`extractAuthUser` + `getStaffRole`): `/api/mp/oauth-start`, `/api/mp/callback`, `/api/whatsapp/connect/callback`. `/api/admin/jobs` usa `resolveSystemAdmin`, `/api/admin/system-status` usa `withAuth`, `/api/player/session` usa `extractAuthUser`. Sin wrapper: los webhooks de MP y de WhatsApp (`/api/webhooks/whatsapp`) y `/api/e2e/create-booking` (secreto `x-e2e-secret`). El export CSV `api/reports/revenue` pasa por `withTenant` (antes no revalidaba rol ni estado), y lo cierra un test de cadena de guards.
- Guards por tipo de ruta (src/modules/staff/guards.ts): `requireAdminStaff` (pages de configuración), `requireOperatorStaff` y `requireAdminStaffAction` (Server Actions); el jugador usa la auth de jugador en sus endpoints. El super admin pasa un triple check: claim del JWT + fila activa en `system_admins` + email en `SYSTEM_ADMIN_EMAILS` (src/modules/auth/system-admin.guards.ts).
- MFA TOTP del super admin: el schema existe (`mfa_secret`, `mfa_verified_at`) pero no se exige. Solo se rechaza si hay secreto sin verificar (src/modules/auth/system-admin.guards.ts).
- Las Server Actions que mutan credenciales (cambiar el email de login, cambiar la contraseña, reenviar la confirmación del mail) se bloquean con `getImpersonationSession()`: `supabase.auth.updateUser` actúa sobre la sesión real de las cookies y, bajo impersonación, escribiría sobre la cuenta del super admin (`settings/perfil/actions.ts`, `reset-password/actions.ts`, `actions/email-verification.ts`).

### Roles de base de datos
- La web usa `turnogol_app` (con RLS) y los workers `turnogol_worker` (BYPASSRLS). La web nunca debe conectarse como owner ni como `postgres`: bypassa RLS y esconde queries que confían solo en RLS y devuelven de más. Hasta 2026-07-27 prod entraba como `postgres`; se corrigió con contraseña y rol propios (src/shared/db/client.ts, supabase/migrations/20260424000055_role_timeouts.sql).
- `launch:check` rechaza un `DATABASE_URL` con `rolsuper`/`rolbypassrls` o que sea el owner de las tablas, y espera HSTS `max-age=63072000; includeSubDomains; preload` (scripts/launch-check.ts). Las tablas con RLS son muchas más que las 13 que decía el playbook viejo: ver `.claude/rules/tablas-y-rls.md`.

### Entornos no productivos
- `isNonProductionRuntime` (src/shared/runtime-env.ts: `NODE_ENV !== production` o `VERCEL_ENV === preview`) es la definición común del gate de `MP_MOCK_MODE` y del bypass de rate limit `NEXT_PUBLIC_E2E=1`. `launch:check` falla si `NEXT_PUBLIC_E2E` vale 1.
- `/api/e2e/create-booking` ya no depende de `NEXT_PUBLIC_E2E`: exige `E2E_ENDPOINT_SECRET` (header `x-e2e-secret`) y `NODE_ENV` distinto de production (src/app/api/e2e/create-booking/route.ts).

### Auditoría y retención
- `audit_logs` es INSERT ONLY: `REVOKE UPDATE, DELETE` al rol `turnogol_app` (migraciones 008/037); la purga corre con `turnogol_worker`. Columnas: `actor_id`, `actor_type` (staff|player|system), `action`, `resource_type`, `resource_id`, `before_state`, `after_state`, `metadata`, `created_at`. No existen `entity_type`, `event`, `occurred_at` ni `ip_address` (src/shared/db/schema/audit-logs.ts).
- Retención efectiva: 24 meses (`purgeOldAuditLogs`, decisión D5 del 2026-07-23) (src/shared/jobs/workers/data-retention-cleanup.worker.ts).
- Nivel de seguridad declarado ante la Disposición 11/2006: MEDIO (email, teléfono, historial, datos financieros; sin datos sensibles). Medidas declaradas: RLS, JWT con refresh rotativo, `audit_logs` inmutable, HTTPS y backups. Es una declaración legal: no se puede comprobar desde el código (`docs/legal/privacidad.md`).

### Robots y noindex
- `/ingresar`, `/login`, `/register` y `/mis-reservas` están bajo `Disallow` en src/app/robots.ts. No se confirmó que las cuatro manden `noindex`: las únicas páginas de auth con `index: false` son entrega, `register/finalizar` y `sin-acceso`. El comentario de "defensa en profundidad" de robots.ts es sobre `/r/`.

### RIVAL: anti-hijacking
- Vincular un turno de la grilla a una cuenta solo se hace por email autenticado, link firmado del bot oficial de WhatsApp o teléfono verificado por OTP. Está prohibido vincular por teléfono tipeado.
- Hay un tope de 5 búsquedas por día por persona (`rival_link_attempts`, migración 131) y una política `rivalLinkGuess` de 10 cada 10 min, cerrada (supabase/migrations/20260424000131_rival_link_grid.sql). Que el OTP/bot oficial sea el único camino automático no se comprobó completo en el código.

### Repo público
- El repo es público: commits y PRs sin nombres de clientes, precios especiales ni números de un cliente (los PRs indexados llegaron a exponer el precio de Plus y un precio especial). Pasarlo a privado queda en el radar.

## Por qué
- 2026-06 (ADR-013): staff con email + contraseña; jugadores sin contraseña. El rol sale siempre de `tenant_staff_members`, nunca del JWT.
- 2026-07-23 (D5): `audit_logs` se conserva 24 meses.
- 2026-08-14: el callback rechaza cuentas de staff o super admin que entran como jugador (`account_conflict`).
- 2026-09-04: `@supabase/ssr` pinneado exacto por el bug de cookies corruptas.
- 2026-10-31: el repo queda público; se decidió prender secret scanning y push protection.
- 2026-11-13: portal de vidrio; overlays en portal de Radix.
- 2026-11-30 (vendedores): riesgos aceptados del flujo de entrega de un complejo armado por un vendedor. Quien intercepte el link de entrega puede quedarse con el complejo; lo acotan 48 h de vigencia, uso único, y que una cuenta con mail sin confirmar no active el plan ni invite al equipo. El vendedor ve nombres de clientes en Hoy y Grilla durante 7 días. La cuenta del vendedor no tiene segundo factor (src/modules/sales/handoff.service.ts, src/modules/sales/handoff-purge.ts, decisión del 2026-11-30).
- 2026-12-12: anti-hijacking de RIVAL (ver arriba).
- 2026-12-23: las cuentas de jugador no conservan contraseña, y una invitación al equipo nunca reusa una cuenta sin ningún rol.
- Sin CSRF propio ni nonce en la CSP: decisiones registradas en este doc. Se reevalúan si aparecen route handlers que muten solo con cookies, una cookie `SameSite=None` o un caso cross-site legítimo.

## Lo que ya no es así
- El sistema de PIN de administrador (PinGate, `pin.ts`, cookie `tg_pin_session`, `staff_pin_hash`, `/settings/pin`, header `x-pin-code`) se eliminó. `PIN_COOKIE_SECRET` pasó a `IMPERSONATION_COOKIE_SECRET` para la cookie de impersonación del super admin. La auditoría de junio 2026 sobre ese PIN (scrypt, 30 min, lockout) describe un sistema que ya no existe. Residuo: la política `pinAttempts` (5 por 5 min) sigue declarada en policies.ts sin ninguna ruta que la use.
- La autenticación del plan de sistema original (admins con bcrypt y JWT con `complex_id`/`member_role`) quedó superada: el rol sale de `tenant_staff_members`.
- La propuesta de límite de magic link por email por hora ya no está abierta: existe `authMagicLink` (5 por minuto por email).
- "Toda ruta de `src/app/api` que toca datos de staff pasa por `withTenant`" es falso (ver excepciones arriba), y `withPublicTenant` no existe.
- El playbook decía que el zod del boot pedía `ENCRYPTION_KEY` de 32 o más caracteres y un hard-gate `NODE_ENV !== production`: hoy son 64 hex exactos e `isNonProductionRuntime`. También decía que la rama PKCE `code` del callback se había eliminado: sigue viva para Google.
- `audit_logs` con retención mínima de 12 meses y columnas `entity_type`/`event`/`occurred_at`/`ip_address`: era doc vieja, no coincide con la base.

## No decidido
- Rotación de `ENCRYPTION_KEY` en v1.5 (tabla `encryption_keys` con `mp_access_token_key_id`/`mp_refresh_token_key_id` y migración lazy sin reconexión): nunca se construyó ni se decidió.
- Cuándo revisar ADR-002 (más de 10% de magic links fallando, Apple Sign-In con app iOS, tiempo a primera acción mayor a 3 minutos): es una condición de revisión sin medición ni decisión posterior.
- Valores propuestos contra denial of inventory (máx. 2 holds pendientes por IP y por teléfono por complejo, 5 intentos por IP cada 10 min, TTL 6 min): no están implementados como tales.
- Secret scanning y push protection del repo: decididos el 2026-10-31 (tarea VIS-000), pero según `gh api` siguen en `disabled`. Hay que prenderlos.
- MFA TOTP del super admin: tiene schema, falta exigirlo.
- Residuo técnico: la política `pinAttempts` sin usos se puede borrar de policies.ts.
