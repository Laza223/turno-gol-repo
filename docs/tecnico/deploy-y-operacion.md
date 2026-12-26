---
tema: Deploy y operación (cómo sale a producción, entornos, variables, infraestructura)
verificado: 2026-12-26
codigo:
  - .github/workflows/ci.yml
  - .github/workflows/db-migrate.yml
  - .github/workflows/security.yml
  - .github/workflows/indexnow.yml
  - .github/workflows/mobile.yml
  - scripts/launch-check.helpers.ts
  - railway.toml
  - Dockerfile.worker
  - vercel.json
  - src/shared/env.ts
  - instrumentation.ts
  - src/shared/db/client.ts
  - src/shared/db/ssl.ts
  - src/app/api/status/route.ts
  - src/shared/kill-switch.ts
  - scripts/launch-check.ts
  - package.json
  - pnpm-workspace.yaml
---
# Deploy y operación

> Fuente de verdad sobre deploy y operación. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
TurnoGol son tres piezas que se publican juntas al mergear a `main`: la web (Vercel), el worker de tareas de fondo (Railway) y la base de datos (Supabase). No hay paso manual de deploy: lo único que frena un cambio malo es el pull request con los seis checks en verde. Hay complejos reales usando la app, así que todo lo que llega a producción se avisa y se espera el OK del dueño.

## Cómo funciona hoy

### Las piezas
- **Web**: Next.js en Vercel, región `gru1` (vercel.json). Producción sale de la rama `main` del repo `Laza223/turno-gol-repo`.
- **Worker**: pg-boss en Railway con `Dockerfile.worker` (railway.toml). Detalle de las colas en `docs/tecnico/jobs-y-workers.md`.
- **Base**: PostgreSQL + Auth + Realtime en Supabase Pro, región sa-east-1 (São Paulo).
- **Fotos**: Cloudflare R2 (src/shared/storage/r2.ts), no Supabase Storage.
- **Apoyo**: MercadoPago (cobros), Resend (mails), Upstash (rate limit y cache), Sentry (errores). Son cuentas externas: no se pueden comprobar desde el repo.

### Cómo sale un cambio
1. PR contra `main` con seis checks obligatorios, por nombre de job: *Lint & Types*, *Unit Tests*, *Integration & Isolation (BLOCKING)*, *Stories (BLOCKING)*, *E2E Tests* y *Regresión visual* (.github/workflows/ci.yml). El ruleset "main: CI en verde" (desde 2026-12-03) se configura a mano en GitHub: no pide approvals ni rama al día, y el rol admin puede saltearlo solo desde un PR. Esa configuración vive en GitHub y no se comprueba desde el repo.
2. También corren, sin ser obligatorios: `gitleaks`, `pnpm-audit` y el control de que ningún workflow apruebe PRs (.github/workflows/security.yml), y el job *Docs* de `ci.yml` (falla si un doc cita archivos que no existen). La app de celular tiene su propio workflow (.github/workflows/mobile.yml), que solo corre en los PRs que tocan `mobile/`, `src/shared/mobile-api/` o ese workflow (o a mano).
3. Al mergear, **sale todo solo**: Vercel publica la web y Railway el worker por integración Git, y `db-migrate.yml` aplica las migraciones. Ninguno espera al CI de `main` y no existe un workflow `deploy-production.yml`. El único freno es el PR. Cuando Vercel termina un deploy de producción, `indexnow.yml` le avisa a Bing qué páginas cambiaron (si falla, no rompe nada).
4. **Regla del dueño: nunca `--admin` ni saltear checks sin su OK.**

### Migraciones en el deploy
Detalle en `docs/guias/migraciones.md`. Resumen: `db-migrate.yml` se dispara con push a `main` solo si cambió `supabase/migrations/**` (o a mano con `workflow_dispatch`). Hay una carrera conocida: Vercel puede dejar el código nuevo arriba unos segundos antes de que termine la migración; por eso las migraciones tienen que ser compatibles hacia atrás (expand & contract).

### Entornos
- Hay **producción** y **local** (Docker + Supabase local). Nada más.
- **Preview de Vercel: apagado.** `vercel.json` tiene un `ignoreCommand` que omite el build cuando `VERCEL_ENV` es `preview`, porque corría con las variables de producción (decisión del 2026-08-26). Para volver a prenderlo hay que darle entorno propio (base aparte con migraciones, sandbox de MercadoPago, bucket de dev, Resend aparte) y recién ahí sacar el `ignoreCommand`.
- **No hay staging dedicado.** Cuando exista, tiene que tener su propia base Supabase (no compartida con producción), MercadoPago en sandbox, webhook y variables propias. El dueño lo difirió hasta tener unos 10 clientes activos (costo estimado ~US$10/mes). Existen `pnpm staging:seed` y `pnpm staging:check`.
- Los jobs corren en Railway (no hay crons de Vercel) y los tests en GitHub Actions.

### Variables de entorno
Se cargan en los dashboards de Vercel y Railway, nunca en archivos del repo. Los secrets del workflow de migraciones viven en GitHub Actions (`SUPABASE_PROJECT_ID`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`).
- **Web**: `validateServerEnv` (src/shared/env.ts) corre al arrancar el server vía `instrumentation.ts`: si falta una obligatoria, loguea, reporta a Sentry y tira error. Obligatorias en producción: `DATABASE_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `IMPERSONATION_COOKIE_SECRET`, `ENCRYPTION_KEY` (exactamente 64 hex), `MP_CLIENT_ID`, `MP_CLIENT_SECRET`, `MP_WEBHOOK_SECRET`, `RESEND_API_KEY`, `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`, y las cinco de R2 (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL`).
- **Web, fuera de ese chequeo de arranque pero necesarias** (las exige `pnpm launch:check`, scripts/launch-check.helpers.ts): `WORKER_DATABASE_URL` (sin ella las lecturas entre complejos devuelven cero filas y `/api/status` da 503), `MP_TURNOGOL_ACCESS_TOKEN` (sin ella no se puede pagar el plan), `APP_URL` (arma las URLs de retorno y de aviso de la suscripción; sin ella apuntan a `localhost`), `SENTRY_DSN` y `NEXT_PUBLIC_SENTRY_DSN`.
- **Opcionales a propósito** (si fueran obligatorias, un deploy que le gane a la carga de la variable tiraría la app entera): `MP_WEBHOOK_SECRET_CHECKOUT`, las del bot (`KAPSO_*`, `OPENAI_*`, `GROQ_API_KEY`, `WHATSAPP_*`), `SYSTEM_ADMIN_EMAILS` (sin ella nadie entra a super-admin) y `RIVAL_V2_ALLOWLIST`. `pnpm launch:check` sí exige `MP_WEBHOOK_SECRET_CHECKOUT`: que no frene el arranque no significa que se pueda omitir, porque sin ella los avisos de la app Checkout Pro se rechazan.
- **Worker (Railway)**: `NODE_ENV=production`, `DATABASE_URL`, `WORKER_DATABASE_URL` (rol `turnogol_worker`), `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_APP_URL`, `APP_URL`, `ENCRYPTION_KEY`, `MP_CLIENT_ID`, `MP_CLIENT_SECRET`, `MP_TURNOGOL_ACCESS_TOKEN`, `RESEND_API_KEY` y `SENTRY_DSN`. El turno del bot también corre acá, así que necesita las variables del bot (`KAPSO_*`, `OPENAI_*`, `GROQ_API_KEY`, `WHATSAPP_*`), y la limpieza semanal solo borra fotos si están las de R2. `LAUNCH_CHECK_RUNTIME=worker` hace que `launch:check` no exija las que son solo de la web. **El proceso de workers no valida el entorno al arrancar** (src/shared/jobs/run-workers.ts): con variables incompletas arranca igual y falla después. Las claves VAPID ya no hacen falta (push web eliminado el 2026-12-01).
- `STATUS_TOKEN` habilita el detalle de `/api/status` en producción (ver `docs/guias/runbook.md`).
- `NEXT_PUBLIC_SERVICE_DEGRADED='true'` muestra un banner de incidente a los admins (src/components/layout/status-banner.tsx). Al ser `NEXT_PUBLIC` se incrusta en el build: cambiarla exige un redeploy de la web, no es instantáneo.
- `DATABASE_POOL_MAX` ajusta el pool (default 3).
- Vercel necesita `ENABLE_EXPERIMENTAL_COREPACK=1` en Production y un corepack reciente para instalar con el pnpm de `packageManager`. Es una variable de la cuenta de Vercel: no se pudo comprobar desde el repo.
- El remitente de mails está fijo en código: `TurnoGol <no-reply@turnogol.app>` (src/modules/notifications/email.provider.ts). El dominio tiene que estar verificado en Resend (SPF + DKIM + DMARC); cambiar el remitente requiere deploy.

### Base de datos: conexión y roles
- `DATABASE_URL` va por el pooler de Supabase (Supavisor, puerto 6543), tanto en la web como en el worker: el host directo `db.<ref>.supabase.co` ya no resuelve. El `?sslmode=` del DSN no decide nada: el SSL lo fija el código (src/shared/db/ssl.ts).
- Pool de 3 conexiones por default (`DEFAULT_POOL_MAX`, src/shared/db/client.ts); los clientes usan `prepare: false`.
- La web entra con el rol `turnogol_app` (con RLS) y el worker de negocio con `turnogol_worker` (BYPASSRLS, por diseño: barre todos los complejos). Ninguno entra como `postgres`.
- Las migraciones crean esos roles sin login: el `ALTER ROLE ... LOGIN PASSWORD` se hace a mano una vez por entorno (nunca una contraseña en un archivo versionado). En local, si `pnpm build` o los e2e fallan con "password authentication failed for user turnogol_app", casi seguro es el rol sin login: Postgres da el mismo mensaje que con una contraseña mala. Se arregla corriendo ese `ALTER ROLE` dentro del contenedor de Supabase local con la contraseña que está en `.env.local`.
- Después de cambiar una contraseña con `ALTER ROLE`, el pooler puede seguir sirviendo la credencial vieja unos minutos (`28P01`). Esperar y reintentar antes de buscar otro error.
- **Nunca pegar una cadena de conexión en un chat**: lleva la contraseña.

### Worker en Railway
- Arranca con `node --import tsx src/shared/jobs/run-workers.ts` (railway.toml y CMD del Dockerfile), no con `pnpm jobs:start`: con pnpm el SIGTERM no llegaba y `stopBoss()` nunca corría.
- `drainingSeconds = 10` (Railway espera 0 por defecto; `stopBoss` espera hasta 5 s), healthcheck `/health` en cada deploy (si falla, el deploy anterior sigue corriendo), reinicio `ON_FAILURE` con 10 reintentos, y **una réplica** en us-east4 (Railway no tiene región en Sudamérica). Una réplica con auto-restart alcanza el primer año; para alta disponibilidad se suben a 2, porque pg-boss hace locking y no duplica jobs.
- El healthcheck es un candado de deploy, no un monitor continuo: si el worker muere después, lo detecta `/api/status` (un latido de más de 30 minutos devuelve 503) y el monitor externo.

### Herramientas y versiones
- Node 24 (`engines.node` `24.x`), pnpm con versión exacta en `packageManager` (pnpm 12), Docker para Supabase local. `engineStrict` no está prendido. Dockerfile.worker y CI usan Node 24.
- Con pnpm 11+ la config va en `pnpm-workspace.yaml` (overrides, packageExtensions, `allowBuilds`); `verifyDepsBeforeRun` está en false y `minimumReleaseAge` queda en el default de 1 día. `pnpm/action-setup` está fijado a v6.1.0.
- TypeScript: el alias `typescript` es TS 6 (`npm:@typescript/typescript6`) para Next, typescript-eslint y knip; `@typescript/native` es TS 7 y `pnpm typecheck` corre con TS 7. Solo se bloquea TS 7 como librería programática hasta que esas herramientas lo soporten.
- `pnpm launch:check` (scripts/launch-check.ts) corre 28 pasos con las variables de producción: variables presentes, bypass de e2e apagado, roles sin BYPASSRLS en la app y con BYPASSRLS en el worker, SSL, mock de MP apagado, fuerza de `ENCRYPTION_KEY`, sondas de credenciales (MP, Resend, R2, Supabase, Upstash), typecheck, lint, tests, build, e2e, stress y `/api/status`. **No** verifica que el restore drill esté en ventana de 90 días ni que las migraciones estén en los dos árboles.

### Respaldos
- **No hay PITR contratado** en Supabase (es un add-on pago). El respaldo es un backup físico diario (~03:45 UTC, 00:45 ART): **se puede perder hasta 24 horas de datos.**
- Retención medida el 2026-08-24: 8 días. Es un parámetro del plan de Supabase y no se verifica desde el repo.
- Restore drill RESTORE-001 (2026-08-24): se restauró con "Restore to new project" a un proyecto efímero. La base (35 MB) volvió en menos de 5 minutos, con las 101 policies RLS, 2 roles, 7 extensiones y 5 usuarios idénticos a lo predicho. Quedó sin cronometrar el tramo de repuntar Vercel y Railway al proyecto restaurado.
- Cadencia de la prueba de restore: una vez por trimestre, a un proyecto de prueba.

### Infraestructura y costos (referencia, cambian)
Son números de planes de terceros, sin verificar desde el repo: Vercel Pro ~US$20/mes, Supabase Pro ~US$25/mes, Railway Hobby ~US$5 a 10/mes más uso; Resend, Upstash, R2 y Sentry en planes gratis (límites citados: Upstash 10.000 comandos/día, Resend 3.000 mails/mes, R2 10 GB, Sentry 5.000 errores/mes). Total del orden de US$50 a 85/mes con pocos complejos, creciendo con la escala. Confirmá en cada proveedor antes de decidir.

### DNS y correo (cuentas externas, no verificable desde el repo)
- DNS de turnogol.app en Cloudflare: apex y `www` hacia Vercel sin proxy; registros SPF, DKIM y DMARC de Resend sobre Amazon SES sa-east-1. Se movió a Cloudflare para usar `media.turnogol.app` como dominio público de R2. Para verificar un host proxeado usar `nslookup -type=A` o `curl -I`, nunca `-type=CNAME`.
- Correo entrante por Cloudflare Email Routing. Casillas confirmadas: `hola@` (src/lib/contact.ts) y `privacidad@`; el catch-all está apagado a propósito. Si se publica otra dirección, crear antes su regla en Cloudflare. Las casillas `soporte@`, `equipo@` y `legal@` que nombran docs viejos no figuran entre las confirmadas.
- Soporte dentro del sistema: `turnogol@gmail.com` y WhatsApp +54 9 2323 34-6976 (src/shared/constants.ts y src/lib/contact.ts), enlazados en los banners de suspensión y en las páginas de reactivación y ayuda.
- Las plantillas de mail de Supabase Auth (`supabase/templates/`, enlazadas en `supabase/config.toml`) valen solo en local: en producción se cargan a mano, con el mismo asunto y texto, en el panel de Supabase. Cambiar el archivo del repo no cambia el mail de producción.
- Las páginas legales están en `/privacidad` y `/terminos` (`/privacy` y `/terms` redirigen con 308); `/suspended` existe.

## Por qué
- **Deploy sin esperar al CI de `main`** (2026-12-03): el candado de seis checks en el PR es el freno real. Antes de que existiera `db-migrate.yml` (julio 2026) las migraciones no llegaban a producción y pasaron tres veces código nuevo contra schema viejo.
- **Worker en Railway** (2026-10-29): Vercel es serverless y no corre tareas de fondo; el ADR-009 (Vercel + Supabase sin Railway) quedó superado.
- **Preview apagado** (2026-08-26): corría con variables de producción.
- **Sin botón de pánico global** (2026-10-30): no existe `DISABLE_PUBLIC_BOOKING` ni similar y el dueño aceptó operar sin él. Solo existe el interruptor por complejo (src/shared/kill-switch.ts, flag `suspended`).
- **Prueba de restore trimestral** (2026-12-03), en lugar de mensual.

## Lo que ya no es así
- Push web y claves VAPID: eliminados el 2026-12-01; ya no hay variables ni service worker.
- Previews de Vercel por PR con base de Supabase propia: apagados desde 2026-08-26.
- "Backup PITR de 7 días": nunca estuvo contratado.
- Worker con conexión directa `:5432` y pooler "pendiente": ya va por el pooler.
- "Worker pendiente de decidir entre Railway, Fly.io o VPS": decidido y desplegado en Railway.
- Reembolso automático por la API de MercadoPago: no existe; la devolución la hace el complejo.
- El pedido de actualizar todas las dependencias (nueve tandas del 2026-10-28/30: pnpm 12, Node 24, pg-boss 12, etc.): ya mergeado, historia cerrada.
- Consejos de ventana de deploy pensados para avisos de push demorados: ya no aplican.

## No decidido
- **Cuándo contratar PITR.** Hay decisiones del dueño que chocan: reabrirlo con el primer cliente que cobre de verdad (2026-08-24), diferirlo hasta 10 clientes activos (~US$25/mes, 2026-08-30), o hacerlo a los 5 complejos (2026-08-28). Hoy no está contratado y hay complejos reales en producción.
- **Objetivos de disponibilidad** (99,5% mensual; mantenimiento los lunes 03:00 a 06:00 ART, nunca viernes y sábados 17:00 a 23:00) y RTO/RPO del RNF: son objetivos de diseño y nada en el repo los mide.
- **Limpiar las variables de producción del entorno Preview de Vercel**: paso manual pendiente, no comprobable desde el repo.
- **Deuda de pagos**: ningún circuito de pagos tuvo una pasada completa en el sandbox de MercadoPago (cobro diferido al fin de la prueba, recurrente por webhook, mora y recuperación, cambio de monto, seña por Checkout Pro). El dueño la difirió hasta que el primer complejo vaya a pagar el plan (~1 jornada).
- **Deuda técnica**: los cambios del débito del plan (cambio de canchas al cerrar el período, alta y baja de Plus, acreditación de Plus anual, suscribir, reactivar, cancelar y los ajustes de soporte) todavía llaman a MercadoPago con la transacción abierta y la fila de la suscripción tomada, contra la convención. Sacarlo pide marcar el cambio en curso (columna nueva) y deshacer si MercadoPago falla.
