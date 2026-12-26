---
tema: Jobs y workers (pg-boss)
verificado: 2026-12-26
codigo:
  - src/shared/jobs/
  - src/shared/jobs/workers/
  - src/shared/db/client.ts
  - src/modules/notifications/notification.service.ts
  - railway.toml
  - Dockerfile.worker
---
# Jobs y workers (pg-boss)

> Fuente de verdad sobre jobs y workers. Si el código hace otra cosa, manda el código: corregí este doc en el mismo PR.

## Qué es
Las tareas que no pasan en el momento de un clic (mandar mails, confirmar una reserva tras el pago, liberar canchas trabadas, cobrar el plan, limpiar datos) las hace un proceso aparte, el worker. Usa pg-boss, una cola de trabajos que vive dentro de la misma base PostgreSQL. Si el worker se cae, el trabajo se atrasa pero no se pierde.

## Cómo funciona hoy

### Dónde corre
- Los workers están en `src/shared/jobs/workers/`; los nombres de cola en `queue-names.ts` y `definitions.ts`. En local: `pnpm jobs:start` (`src/shared/jobs/run-workers.ts`).
- En producción corre aparte de la web (Vercel es serverless), en Railway: `Dockerfile.worker` + `railway.toml`. Arranca con Node directo (`node --import tsx src/shared/jobs/run-workers.ts`) para que le llegue SIGTERM; `drainingSeconds = 10`, reinicio ON_FAILURE, healthcheck `/health`, 1 réplica.
- Se conecta con `WORKER_DATABASE_URL` (rol `turnogol_worker`, BYPASSRLS). En producción pg-boss va por el pooler de Supabase (puerto 6543); el TLS se decide en código (src/shared/db/ssl.ts).

### Cantidad (verificado en código el 2026-12-26)
- `registerAllWorkers` registra **20 workers** (src/shared/jobs/workers/index.ts), sobre 23 colas más la dead-letter (24 entradas en `QUEUE_DEFINITIONS`, src/shared/jobs/definitions.ts) y **19 schedules** cron.
- El comentario de `Dockerfile.worker` que habla de 14 workers está viejo; vale el código.

### pg-boss 12
- Versión 12.38.0, schema `pgboss_v12` (`PGBOSS_SCHEMA`). La migración 104 crea el schema vacío y `boss.ts` pasa `createSchema:false` porque `turnogol_app` no puede crear schemas.
- Las tablas son de `turnogol_app`: las lecturas, el dashboard del super admin y las profundidades de cola usan el pool de la app (SQL sobre `pgboss_v12.job`, estados menores a `active`; `getQueueSize` no existe en la 12) (src/shared/jobs/queue-stats.ts).
- Toda cola se crea explícitamente en `QUEUE_DEFINITIONS` (src/shared/jobs/definitions.ts, src/shared/jobs/ensure-queues.ts): pg-boss 12 tira `PGBOSS_QUEUE_NOT_FOUND` si no existe.
- Todas con `retryLimit: 0` (el default de la 12 es 2): el reintento es el próximo tick del cron o el próximo `send`. Algunos jobs lo pisan con `SendOptions` propias (mails, vencimiento de reservas, mails de RIVAL y reconcile-subscriptions en `definitions.ts`; avisos de MercadoPago en `queue-names.ts`).
- `whatsapp-turn` usa política `stately` (1 esperando + 1 corriendo por chat) y es la única cola con dead-letter.
- pg-boss 12 ignora en silencio opciones viejas (`expireInHours`, `teamSize`, `onComplete`…) y el handler de `work()` recibe un array. Las `SendOptions` se tipan con `satisfies SendOptions`.
- `getBoss()` sin argumentos es productor (supervise, schedule y registerInstance apagados, migrate prendido, pool max 5). Todo entrypoint que procese jobs pide `getBoss("worker")` primero; si ya existe un productor tira error de orden de arranque (si no, `/health` daría 200 y los crons no se dispararían) (src/shared/jobs/boss.ts).
- Los crons de pg-boss van en **UTC**. Lo completado se borra a los 7 días (`deleteAfterSeconds` por cola), no a los 30; el pool propio es de máximo 5.
- Producción por el pooler 6543: no está en el código la opción `useListenNotify:false`, así que no se afirma nada sobre LISTEN/NOTIFY.

### Crons actuales (UTC)
- Cada minuto: `send-email` (envía la tabla `notifications`), `daily-summary` (solo manda el resumen semanal por mail, opt-in, los lunes desde las 08:00 ART), rescate de `whatsapp-turn`.
- Cada 5 min: `reconcile-pending-payments` (bookings de más de 5 min, los confirma vía `dispatchPaymentInfo`), `expire-pending-booking-sweep`, `health-ping`, alertas operativas de WhatsApp.
- Cada 30 min: `auto-complete-bookings` (pasa `confirmed` a `completed` con gracia de 30 min).
- Cada hora: minuto 0 `onboarding-abandonment` y `reconcile-accounting-drift`; minuto 15 `auto-credit-unpaid`; minuto 20 `reconcile-subscriptions`.
- Cada 4 h: `refresh-mp-tokens`.
- Diarios: `generate-abonado-slots` 06:00, `expire-trials` 11:00, `retry-pending-refunds` 12:00, `lifecycle-emails` 13:00 (mails de seguimiento al dueño: prueba, primer débito, plan no activo y renovación anual), `dunning-retry` 16:00.
- Domingos 10:00 UTC (07:00 ART): `data-retention-cleanup`.
- Más los jobs por evento: `process-mp-webhook`, `expire-pending-booking` (uno por reserva), `rival-mail`, `whatsapp-turn` (arranca 4 s después del primer mensaje, 10 s si es solo un saludo).

### Reglas por worker
- **Reservas pendientes de pago**: un job diferido por booking (`startAfter` 6 min) más el barrido cada 5 min como red de seguridad. Si el worker cae más de una hora, el slot se libera al volver (src/shared/jobs/workers/expire-pending-booking.worker.ts).
- **refresh-mp-tokens**: cada 4 h renueva tenants en activo/trialing/past_due/suspended/trial_expired/free; un complejo en `canceled` queda fuera. Si el worker estuvo caído se arregla solo al volver. Un turno por complejo en `ops_alerts` evita dos refrescos a la vez.
- **retry-refunds**: la cola se sigue llamando `retry-pending-refunds` por compatibilidad. Ya no reintenta devoluciones: corre una vez por día y solo le recuerda al complejo las devoluciones pendientes de más de 7 días, porque TurnoGol no reembolsa por API. Sale un solo aviso por devolución.
- **Plan y prueba**: `expire-trials` avisa a los 7 y 1 días antes de que venza la prueba y la pasa a `trial_expired` (quien ya tocó "Activar plan" no recibe esos avisos y tiene 3 días de margen para que entre el primer cobro, `SUBSCRIBED_TRIAL_GRACE_DAYS`); `dunning-retry` escala la mora (7 días de gracia, después `suspended`, a los 14 `trial_expired`) y manda recordatorios los días 3 y 6; también pasa a `trial_expired` las bajas voluntarias cuyo período pago terminó. Detalle en `docs/producto/plan-y-suscripcion.md`.
- **data-retention-cleanup**: purga `processed_webhooks` (30 días), `ops_alerts` (90 días), mensajes y chats de WhatsApp (30 días), `audit_logs` (24 meses), `notifications` (6 meses), `analytics_events` (12 meses), links de entrega vencidos o cancelados (7 días) avisos "Se busca" del complejo (el número al terminar, el resto a los 30 días) y datos viejos de RIVAL (incluidos avatares huérfanos en R2; anonimiza nombres de invitados), y borra los datos de tenants `churned`/`blocked` vencidos. **No** anonimiza jugadores inactivos de más de 12 meses ni manda el mail de reactivación (no se construye, ver Lo que ya no es así).

### Acceso a la base
- Los workers nunca usan `getDb()`: usan `getWorkerDb()` / `getWorkerSql()` para barridos cross-tenant; una mutación sobre un tenant conocido vuelve por `withTenantContext`. La regla ESLint `turnogol/jobs-worker-pool` lo bloquea en `src/shared/jobs/**`.
- Los jobs no pasan por Supabase Auth ni tienen JWT. Sin BYPASSRLS los barridos verían 0 filas sin error, por eso `run-workers.ts` ejecuta `assertWorkerDbVisibility` y `assertAppDbReachable` al arrancar (src/shared/jobs/run-workers.ts).

### Idempotencia y estados trabados
- Todo job debe ser idempotente. Los webhooks deduplican vía `processed_webhooks`; los cobros usan claves de idempotencia en `cash_flows`.
- Un estado intermedio que solo se sale dentro de la misma invocación puede clavarse si el proceso muere. Ejemplo: `notifications.sending_since` (migración 086, la escribe el claim) y el barrido `reclaim` reclama filas en `sending` pasados 10 minutos (`SENDING_STALE_AFTER_MINUTES`, src/modules/notifications/notification.service.ts). Medir tiempo en un estado exige una columna escrita al entrar (`created_at` no sirve; `notifications` no tiene `updated_at`). No bajar el umbral sin un timeout explícito en `email.provider.ts`.
- El envío de mail es por cron cada minuto sobre `notifications`, con claim por `attempt_count` y `retryLimit 0`.

### Fallas y dead-letter
- La dead-letter la consume `attachFailureHandlers` (último paso de `registerAllWorkers`): manda `Sentry.captureException` y `logger.error job.failed` con la cola de origen (src/shared/jobs/dlq.ts). Hoy solo `whatsapp-turn` tiene dead-letter: las otras colas fallan sin pasar por ahí. `health-ping` corre cada 5 min.

### Retirar una cola
- Una cola que se deja de usar va a `RETIRED_QUEUES` (hoy `push-send` y `player-reminders`) y `dropRetiredQueues` la borra al arrancar el worker. Si solo se saca el `work()`, el schedule sigue creando un job por tick.
- Quedan tablas muertas en la base y en `src/shared/db/schema/`: `player_push_subscriptions`, `player_reminder_sends`, `push_send_log` (migración 114 sin DROP posterior). Retirarlas es una tarea técnica aparte con expand & contract.

### Qué pasa si los workers no corren
- No se confirma la reserva tras el pago (`process-mp-webhook`), las reservas pending traban canchas (`expire-pending-booking`), los tokens de MercadoPago no se renuevan y, recién cuando vence uno (dura 180 días), ese complejo deja de cobrar señas (`refresh-mp-tokens`), los pagos quedan en limbo (`reconcile-pending-payments`), no salen mails ni se cobra el SaaS.
- Un worker caído retrasa pero no pierde trabajo: los jobs quedan en la base y se procesan al volver. Al reiniciar hay que verificar `WORKER_DATABASE_URL`. El detalle de qué depende de qué es lógico, no medido.

### Puente de la migración a pg-boss 12
- `legacy-v9-drain.ts` mueve los jobs pendientes del schema viejo `pgboss` a `pgboss_v12` una vez al arrancar y una vez por minuto (60 pasadas), solo de `process-mp-webhook`, `send-email`, `expire-pending-booking` y `rival-mail`. El schema viejo `pgboss` solo se lee ahí (src/shared/jobs/legacy-v9-drain.ts). Ya no incluye `push-send`.

## Por qué
- **pg-boss sobre PostgreSQL (ADR-005, 2026-04-01)**: se descartaron BullMQ/Redis y SQS/CloudTasks porque pg-boss permite encolar en la misma transacción que la reserva y no agrega infraestructura. Se revisa si la DB se degrada por pg-boss, si se superan 500.000 jobs/día sostenidos o si hace falta un dashboard avanzado.
- **Colas explícitas y `retryLimit 0`**: el reintento natural es el próximo tick; evita duplicar efectos externos.
- **Retiro de push y recordatorio al jugador (2026-12-01)**: el worker `player-reminders` (tabla `player_reminder_sends`, migración 114) se retiró junto con todo el push web.

## Lo que ya no es así
- El worker `booking-reminder` (recordatorio de 24 h al jugador), su template y su cola se eliminaron en junio 2026; no existe en el código.
- La tabla de colas del ADR-005 (expire-trials 08:00 ART, generate-abonado-slots 03:00 ART, dunning-retry 10:00 ART, trial-notification) y el plan de sistema de jobs (`generate-fixed-bookings`, `send-reminders`, `check-trial-expiry`, `cleanup-expired-preauths`, `purge-blocked-accounts`) eran el diseño original (abril 2026); hoy valen los 19 crons de los workers actuales, en UTC.
- Los reintentos de email del diseño original (backoff 1, 5 y 30 min) quedaron superados desde noviembre 2026: ahora es el cron cada minuto con claim por `attempt_count`.
- El listado de mails transaccionales del plan de sistema (booking-confirmation, booking-reminder, trial-reminder, welcome…) era de junio; la fuente hoy son los templates de `src/modules/notifications` y el recordatorio al jugador no se envía.
- ADR-005 decía limpieza de completados a los 30 días y pool de 5 sobre 20: hoy son 7 días y pool máximo 5.
- Tras la migración a pg-boss 12 (octubre 2026) eran 25 colas; hoy son 24 entradas (con dead-letter) y `push-send` y `player-reminders` son colas retiradas.
- "Todos los jobs que fallan van a la DLQ" es falso: solo `whatsapp-turn`.
- `retry-refunds` ya no reintenta devoluciones cada hora (decisión del 2026-08-22: no se reembolsa por API).
- Anonimizar a los jugadores inactivos de más de 12 meses y mandarles un mail de reactivación: no se construye (decisión del 2026-12-17) y la promesa salió de `/privacidad` el 2026-12-23. La cuenta se anonimiza solo si el jugador la elimina (`docs/legal/privacidad.md`).

## No decidido / falta construir
- Limpieza del puente de migración: sacar `legacy-v9-drain.ts` y hacer `DROP SCHEMA pgboss` en una migración nueva sigue pendiente (propuesta, fecha de referencia 2026-11-06).
- RIVAL, reglas del blueprint de fase 1 sin implementación en `src/`: un job que marque `CLOSED_NO_SCORE` a las 48 h sin carga de post-partido (carga tardía hasta 7 días, upsert idempotente) y un cron diario que pase `OFFICIAL_ACTIVE` a `OFFICIAL_INACTIVE` tras 90 días sin partido oficial verificado.
