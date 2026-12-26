---
tema: Observabilidad (errores, logs, uptime, analítica y alertas)
verificado: 2026-12-26
codigo:
  - src/shared/observability/
  - src/lib/sentry.ts
  - src/lib/sentry-pii-scrub.ts
  - instrumentation.ts
  - instrumentation-client.ts
  - sentry.edge.config.ts
  - sentry.server.config.ts
  - next.config.ts
  - src/shared/lib/logger.ts
  - src/shared/lib/request-id.ts
  - src/app/api/status/route.ts
  - src/app/api/health/route.ts
  - src/shared/jobs/workers/health-ping.worker.ts
  - src/shared/jobs/workers/data-retention-cleanup.worker.ts
  - src/components/analytics/SiteAnalytics.tsx
  - src/components/perf/WebVitalsReporter.tsx
  - src/modules/super-admin/ops-alerts.service.ts
  - src/modules/super-admin/whatsapp-ops-alerts.service.ts
  - src/shared/db/schema/ops-alerts.ts
  - scripts/sentry-issues.ts
  - .github/workflows/sentry-triage-pr.yml
---
# Observabilidad

> Fuente de verdad sobre observabilidad. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es

Cómo nos enteramos de que algo se rompió o se cayó: errores en Sentry, logs propios, un semáforo de salud (`/api/status`), un monitor externo que mira desde afuera y eventos de uso del sitio. El principio: pocas alertas y todas accionables; no se agrega infraestructura de observabilidad que cueste más que lo que observa (se descartaron Datadog, New Relic y Grafana). El stack es Sentry + Vercel + logs propios + UptimeRobot + Resend. En v1 no hay APM dedicado, dashboards propios ni guardia (on-call) formal.

## Cómo funciona hoy

### Qué avisa de errores hoy
- **UptimeRobot** (plan gratuito): dos monitores, `https://turnogol.app` y `/api/status`, cada 5 minutos, con aviso por mail (la alerta se probó el 2026-08-24). No hay monitor a `/api/auth/me` ni chequeo cada 1 minuto. Es configuración de una cuenta externa: el repo no la prueba.
- **Sentry**: la regla por defecto "Send a notification for high priority issues" (ID 3673416, mail a los miembros activos de la org). Verificada contra la API de Sentry el 2026-09-04; el estado actual de la cuenta no se puede comprobar desde el repo. **No existe** la alerta de tasa de errores (CRIT-03, "error rate > 5% en 5 min") como metric alert rule. Un endpoint que falla siempre con el mismo error dispara la regla una vez y después se calla.
- **Routine diaria de Claude** (tarea programada, 11:00 ART): lee Sentry, separa ruido de error real y deja el resultado como pull request. Una sesión automática no tiene acceso a GitHub; solo hace `git push` de una rama `sentry-fix/...` y el workflow `.github/workflows/sentry-triage-pr.yml` abre el PR (el título y la descripción son los del commit). Nada se mergea solo. La rutina vive en el panel de Routines de Claude, no en el repo.
- No hay canal Slack. Las alertas llegan por mail (Sentry, UptimeRobot) y los avisos de operaciones por mail a los `system_admins` activos.
- A pedido: `pnpm sentry:issues [24h|14d|todo]` (scripts/sentry-issues.ts). Necesita `SENTRY_READ_TOKEN` con scope `event:read`; el `SENTRY_AUTH_TOKEN` del build devuelve 403.
- Las issues `web-vital:*` (LCP, TTFB, INP, FCP, CLS, FID) en Sentry no son errores: `WebVitalsReporter` manda cada métrica, buena o mala (tag `rating`), en una muestra del 25% (src/components/perf/WebVitalsReporter.tsx). `health.ping.degraded` es la sonda del worker avisando que una dependencia está degradada. Hay que filtrarlas antes de leer el resto.

### Alertas de plata o riesgo serio
Devolución, contracargo, pago con monto distinto o débito que no refleja el monto deben llegar al dueño por **mail o WhatsApp, no solo a Sentry**. El patrón a reusar es `sendOpsAlerts` (mail a los `system_admins` activos, con dedupe en la tabla `ops_alerts`) (src/modules/super-admin/ops-alerts.service.ts, src/shared/db/schema/ops-alerts.ts).
Hoy lo usan: la firma rechazada de un aviso de MercadoPago (como mucho uno por hora, src/app/api/webhooks/mercadopago/route.ts); devolución, contracargo o monto que no coincide del Plus (src/modules/billing/plus.service.ts); débito que no refleja el Plus y complejo que opera más canchas de las que paga (src/shared/jobs/workers/reconcile-subscriptions.worker.ts); el bot de WhatsApp (cupo de Kapso, número caído o mudo, mensajes sin contestar, webhook rechazando); y en RIVAL, la denuncia de una persona (las de partido y de aviso no mandan mail) y el "Pedido de cancha en RIVAL".

### Sentry en el código
- Se integra con `withSentryConfig` y `tunnelRoute` `/monitoring`; los sourcemaps se suben y se borran después (next.config.ts). `@sentry/nextjs` está en 11.29.0.
- `SENTRY_DSN` y `NEXT_PUBLIC_SENTRY_DSN` no se validan al arrancar: si faltan, Sentry no inicializa y no avisa. `SENTRY_ORG`/`PROJECT`/`AUTH_TOKEN` solo afectan la subida de sourcemaps. Las alert rules no son código.
- `instrumentation.ts` se bundlea en otro layer: lo que se registra ahí no lo ve el grafo de la app. Por eso el Sentry web se inicializa desde el grafo de la app (`ensureWebSentry`, antes de cada captura) y el worker usa `initWorkerSentry` (src/shared/observability/sentry-web-init.ts, src/shared/observability/sentry-worker.ts, src/lib/sentry.ts).
- `captureException` / `captureMessage` de `@/lib/sentry` fuerzan `Sentry.flush()` vía `after()` (Next 16); sin eso las capturas no llegaban. Un `return { success: false }` es invisible para Sentry: si la rama puede dejar a un complejo sin operar, emitir señal con `captureMessage` del lado servidor o `Sentry.captureMessage` de `@sentry/nextjs` del lado cliente.
- Muestreo de trazas (web, producción): 0 fuera de producción y para `/api/health` y `/api/status`; 0.5 para `/api/webhooks`; 0.3 para `/api/bookings`; 0.1 el resto. Navegador: 0.1, solo inicializa en producción, sin Replay. Edge: 0.1. El worker no traza. No hay `profilesSampleRate` ni `replaysOnErrorSampleRate`. Nunca nombrar un span raíz con una URL con query.
- Con `@sentry/nextjs` 11 los spans viajan de a uno: el tapado de token, `booking_intent` y email se hace con `scrubStreamedSpan` en `beforeSendSpan` (web, edge, worker y cliente). `attachStacktrace` va en `false` porque `error-sink.ts` agrupa los `logger.error` por mensaje (src/lib/sentry-pii-scrub.ts).
- Los errores de negocio (`BusinessError`: `SlotUnavailableError` 409, `PlanLimitError` 403) se devuelven al cliente y se loguean como info sin ir a Sentry; los de sistema sí (`isDroppableDomainError` en los `beforeSend`).
- Release tracking por `VERCEL_GIT_COMMIT_SHA` (sentry-web-init.ts).
- El SDK del cliente se carga diferido (`import()` en `requestIdleCallback`) pero el chunk pesa unos 140 KB transferidos; los errores que pasan antes de que cargue (hidratación incluida) se guardan y se entregan al iniciar (instrumentation-client.ts, src/lib/sentry-early-errors.ts).

### Logs y request id
- Logs JSON de una línea por `console.log`/`console.error` (nunca `process.stdout`, por el edge runtime), con contexto de `getRequestContext()`; niveles debug/info/warn/error (src/shared/lib/logger.ts). Los eventos de negocio con nombre (`booking.created`, `payment.approved`…) son convención.
- Cada request tiene un `request_id` (12 caracteres, generador propio edge-safe, sin nanoid): el middleware lo reusa o crea, lo devuelve en `x-request-id` y lo propaga a logs y a Sentry como tag (src/shared/lib/request-id.ts, middleware.ts).
- Los mensajes de error visibles deben ser traducidos y logueados, no genéricos ni técnicos.

### Semáforo de salud (`/api/status`)
- Responde 200/503 público. El detalle por subsistema exige el header `x-status-token` (`STATUS_TOKEN`) cuando `NODE_ENV=production` (también en previews); fuera de producción el detalle sale sin token. `/api/health` es un alias del mismo handler (src/app/api/status/route.ts, src/app/api/health/route.ts).
- Chequea: database, worker-pool, pg-boss, worker-heartbeat, upstash, encryption-key (solo formato válido), storage (R2) y la **presencia** (no la validez) de `MP_CLIENT_ID`/`MP_CLIENT_SECRET`, `RESEND_API_KEY` y `SENTRY_DSN`.
- `worker-heartbeat`: mira el último health-ping en `pgboss_v12.job`. El worker late cada 5 minutos y el semáforo pasa a 503 con 6 latidos perdidos (30 minutos). Fuera de producción no se chequea. Un 200 solo prueba que la web puede conectarse a pg-boss, no que el worker esté vivo.
- Si UptimeRobot avisa caída: 1) mirar el sitio; 2) mirar Sentry (`pnpm sentry:issues 24h`, texto `worker heartbeat stale`); 3) mirar Railway: si el worker está "offline" o sin deployment activo, Redeploy del último. Un worker caído retrasa trabajo, no lo pierde (los jobs quedan en la base); lo que duele es que no salen mails, no expiran reservas impagas y no corre la conciliación de pagos.
- La sonda `health-ping` (cada 5 min; base, pg-boss, Supabase Auth, Resend y MercadoPago) confirma un fallo de **red** con reintentos antes de declarar un proveedor caído (Resend pierde ~3% de conexiones desde el worker); un status HTTP de error de Supabase Auth o Resend alerta en el acto (de MercadoPago, cualquier respuesta cuenta como arriba; el 429 de Resend también). Si algo está degradado emite `Sentry.captureMessage("Health ping degraded")` y `logger.error health.ping.degraded` (src/shared/jobs/workers/health-ping.worker.ts).

### Presupuestos de latencia
Contrato del negocio para las operaciones que hacen esperar a alguien. Están copiados en `src/shared/observability/latency-budgets.ts` y `tests/unit/latency-budgets.test.ts` exige que esta tabla y el código coincidan: si un número cambia, cambia acá primero. No hay medición automática de p95/p99 en producción ni alertas que los apliquen.

| Operación | Límite p95 | Límite p99 | Justificación |
|---|---|---|---|
| Cargar grilla de disponibilidad | 500ms | 800ms | El recepcionista la consulta 20-30 veces por turno |
| Confirmar reserva manual (admin) | 1.500ms | 2.500ms | Hay alguien esperando en el mostrador |
| Confirmar reserva online (jugador) | 2.000ms | 3.500ms | Incluye llamada a MercadoPago |
| Cargar dashboard admin | 800ms | 1.500ms | Se ve al inicio de cada turno |
| Búsqueda de canchas (app jugador) | 600ms | 1.000ms | Expectativa de app nativa |
| Carga de reportes | 2.000ms | 4.000ms | No es tiempo real, puede ser un poco más lento |
| Envío de email (async) | N/A (background) | — | No bloquea el flujo principal nunca |

Los targets de navegador (FCP, LCP, error rate) son metas de diseño sin alertas ni dashboards (dependen de afuera).

### Analítica de uso
- `analytics_events` (migración 072) es el destino durable de `track.*`: `tenant_id` nullable (tráfico público sin complejo), append-only, escrita por el pool BYPASSRLS vía `after()`, sin identificadores de persona (`PII_KEYS` = `playerId`, `staffUserId`, `endpoint`), por lo que queda fuera del régimen de datos personales. Se purga a los 12 meses (src/shared/observability/pii-keys.ts, src/shared/jobs/workers/data-retention-cleanup.worker.ts).
- La ficha pública dispara `trackProfileViewedAction` (evento `profile.viewed`) tras la primera carga de horas, una vez por pestaña y complejo. Los clics de contacto de fichas vencidas van a `analytics_events` sin datos personales (política `expiredContactClick`), sin PostHog (src/app/(public)/[slug]/(perfil)/actions.ts).
- Vercel Web Analytics está solo en las páginas públicas (`SiteAnalytics` excluye panel, super-admin y las rutas de acceso con token) y se les quitan los query strings porque los links de acceso llevan tokens (src/components/analytics/SiteAnalytics.tsx).
- Hay links con el secreto en el path: entrega de un complejo (`/entrega/<token>`), fichar en un club (`/rival/fichar/<token>`) partido de RIVAL (`/rival/p/<código>`) y el aviso de quien pidió rival (`/<slug>/se-busca/<id>/mio/<token>`). En Vercel la visita se mide con el último tramo reemplazado por `:token`; en Sentry ese tramo va tapado, también cuando viaja codificado dentro de `next=`, igual que los parámetros `desafio` y `rival_intent` (src/lib/sentry-pii-scrub.ts). Un link nuevo de este tipo se suma en los dos lados.

### Velocidad del portal
Medición puntual del 2026-12-12 (no verificable desde el código): los 11 segundos de bloqueo del Lighthouse local eran de la PC de medición; en celulares reales (Sentry `WebVitalsReporter`, muestra 25%, 30 días) la home tenía 97% de cargas "buenas" en elemento principal y 83% en respuesta al toque. Para medir se usa pagespeed.web.dev; el Lighthouse local solo para comparar antes/después con `--disable-gpu`. El chunk de Sentry del cliente no afecta el puntaje de Google.

### Rutina del dueño
Revisión diaria de 5 min y semanal de 30 min (errores nuevos en Sentry, último deploy, Supabase, UptimeRobot, pagos fallidos; MRR, pruebas, conversiones) es rutina de operación, no código. Costo estimado de observabilidad: USD 0 a 33 por mes (Sentry gratis o Team, UptimeRobot gratis o Pro); depende de los planes de los proveedores.

### Historia puntual
Tras 48 horas de observación (2026-08-24) los 15 crons corrieron sin fallos y el worker tiene monitor externo con alerta; eso nació de un incidente de 26 minutos con el worker caído sin aviso. Registro histórico. DMARC de turnogol.app: TXT activo en Cloudflare DNS (`p=none`, reportes a `dmarc@turnogol.app`); depende de la cuenta externa de DNS.

## Por qué
- Si no se puede medir no se puede mejorar; pocas alertas, todas accionables (diseño, 2026-10-01).
- Alertas de plata por mail o WhatsApp, no solo Sentry (decisión vigente).
- Mensajes de error traducidos y logueados (lección del 2026-09-02: "No pudimos crear la cuenta" cuando Supabase rechazó una contraseña filtrada y el `catch` no logueaba).
- El umbral del worker subió de 15 a 30 minutos el 2026-08-26: con 15, el cron de pg-boss perdiendo ticks (huecos de hasta 20 min) disparaba alertas de una caída inexistente.

## Decidido, falta construir
- **Horario silencioso de mails al staff según el aviso** (decisión 2026-12-13): lo que es plata (pago tardío, MP desconectado) sale al instante; lo que puede esperar (reserva nueva) a las 08:00. **No está construido**: hoy todos los mails al staff salen al instante y el horario silencioso solo se cumple en RIVAL.

## Lo que ya no es así
- Canal único de alertas por WhatsApp y severidad crítica por grupo de WhatsApp (decisión TEC-07, 2026-07-21): nunca se implementó; hoy es mail. WhatsApp es el canal del bot del complejo y de los avisos de TurnoGol al complejo.
- `recharts` salió del proyecto el 2026-09-26 (rediseño de Métricas); `useChartTheme` ya no hace falta.
- La alerta CRIT-03 "activa" de doc17 y el supuesto de Slack de RUNBOOK_LAUNCH están desactualizados: no existen.
- El push web (service worker, VAPID) se retiró el 2026-12-01: ya no hay avisos por ese canal.

## No decidido
- Metric alert rules de lanzamiento: tasa de errores > 5 por minuto sobre 5 min y p95 de `/api/*` > 2 s sobre 10 min. El release tracking y los sourcemaps existen en el código; las alert rules no (son de consola de Sentry).
- Métricas de negocio horarias (`metrics.hourly`: `bookings_today`, `mrr_centavos`…), `service-status` con banner de degradación y alertas por servicio externo (éxito de MP, bounces de Resend, Supabase Auth): diseño objetivo nunca construido. Tampoco hay instrumentación propia para las alertas HIGH-01/02/03/05/06/07 ni INFO-01..04 de doc17.
- Instrumentar proxies de experiencia antes de rediseñar (ej. de abrir el popover a confirmar) para tener baseline: pedido del pase crítico de agosto, no ejecutado.
- Reducir el chunk de Sentry del cliente (`bundleSizeOptimizations`): solo propuesto.
- Aviso instantáneo a Claude: el mínimo de una Routine es horario; el aviso al dueño por mail de Sentry sí es instantáneo.
- Que la Routine diaria abra el PR por su cuenta: no se puede (sin acceso a GitHub), por eso existe el workflow.
