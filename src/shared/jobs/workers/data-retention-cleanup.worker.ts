import type { PgBoss } from 'pg-boss'
import { sql as drizzleSql } from 'drizzle-orm'
import { getWorkerDb, getWorkerSql } from '@/shared/db/client'
import { CRON_WORK_OPTIONS, QUEUE_DATA_RETENTION } from '../definitions'
import { logger } from '@/shared/lib/logger'
import { getBillingGateway } from '@/modules/billing/billing.gateway'
import { isMpAlreadyCancelledPreapprovalError } from '@/modules/payments/mp-token-refresh'
import type { PaymentGateway } from '@/modules/payments/mp-gateway'
import { isR2Configured } from '@/shared/storage/r2-config'
import { RIVAL_AVATAR_PREFIX } from '@/modules/players/player-photo.service'
import { purgeStaleHandoffs } from '@/modules/sales/handoff-purge'

/**
 * Estados que el wipe puede borrar con `scheduled_deletion_at` vencido. LISTA
 * BLANCA a propósito: antes era
 * `NOT IN ('deleted','active','trialing')` y un estado nuevo entraba solo a la
 * lista de borrables. Son los únicos que hoy fechan el borrado: `churned` (mora
 * del lifecycle anterior) y `blocked` (baja voluntaria del lifecycle anterior).
 * `trial_expired` (y su alias `free`) NO se borra nunca: canchas, precios, fotos
 * e historial se conservan (docs/producto/plan-y-suscripcion.md).
 */
const WIPEABLE_TENANT_STATUSES = ['churned', 'blocked'] as const

/**
 * Sentinel de actor de sistema (mismo valor que `SYSTEM_ACTOR_ID` en
 * `src/shared/db/audit.ts`, no exportado desde ahí — se duplica el literal en
 * vez de importar un módulo fuera del scope de este fix).
 */
const SYSTEM_ACTOR_ID = '00000000-0000-0000-0000-000000000000'

/**
 * Weekly Sun 07:00 ART. Hard-deletes child rows for tenants past their
 * `scheduled_deletion_at` and soft-anonymizes the tenants row (Ley 25.326
 * §16 right to erasure). Status transitions to `deleted`.
 *
 * Scope: any tenant with `scheduled_deletion_at IS NOT NULL AND <= NOW()`
 * regardless of source state (covers churned and voluntary canceled→blocked
 * paths). Already-deleted/active/trialing tenants are excluded.
 *
 * Order matters: the schema has a circular FK between bookings.payment_id and
 * payments.booking_id; bookings refer to courts/abonados; cash_flows refers
 * to bookings. Sequence is preserved per-tenant.
 *
 * Pool (TG-P0-RETENTION-02): several of the DELETEs below hit tables the
 * restricted app role (`turnogol_app`) cannot write to under RLS/GRANTs —
 * `feature_flags` has no write policy (015_feature_flags.sql, deliberate),
 * and `audit_logs`/`daily_cash_closes` have UPDATE/DELETE explicitly revoked
 * (037_turnogol_app_grants.sql, re-applying 008_revokes.sql). Under
 * `withTenantContext` (app pool) those statements throw, the whole per-tenant
 * transaction rolls back, and — before this fix — the per-tenant `catch` only
 * logged, so the weekly wipe silently did nothing since PR #30 restricted the
 * app pool. This worker is a cross-tenant sweep by nature (background job,
 * "Background jobs usan rol de servicio separado", CLAUDE.md) so it now runs
 * entirely on the service-role pool (`getWorkerDb`/`getWorkerSql`, bypasses
 * RLS by design). Every statement below still carries its own explicit
 * `WHERE tenant_id = ...` (or narrower) filter as defense in depth — RLS is
 * not the barrier here, the WHERE clause is.
 *
 * D5 (2026-07-23): also runs GLOBAL steps outside the per-tenant loop:
 * `purgeProcessedWebhooks` (no `tenant_id` on that table) automates the
 * manual purge docs/guias/runbook.md's runbook documented, and `purgeOldAuditLogs` /
 * `purgeOldNotifications` apply the age-based retention the owner approved
 * in the D5 review (audit_logs 24 months, notifications 6 months — see
 * docs/producto/bot-whatsapp.md §REQUIERE INPUT).
 */

/**
 * TG-B5 (huérfano MP↔DB, Fase 3): cancela el preapproval en MP si el tenant
 * tenía uno vivo. Recibe el `mp_subscription_id` ya leído (bajo el lock de
 * `tenant_subscriptions` dentro de la tx de wipe, ver `wipeTenant`) — no lo
 * vuelve a leer, porque para cuando esta función corre la fila de
 * `tenant_subscriptions` ya fue borrada (el DELETE corrió dentro de la misma
 * tx, ya commiteada). TG-P0-RETENTION-03 movió esta llamada de ANTES de la tx
 * a DESPUÉS del commit — cancelar MP antes del wipe leyendo el id por cuenta
 * propia (código viejo) corría el riesgo de cancelar el preapproval de un
 * tenant que resultó reactivado/inelegible entre el snapshot de `targets` y
 * esta iteración (ver el guard de elegibilidad en `wipeTenant`). Corre FUERA
 * de la tx de wipe (no sostener una tx con ~20 DELETEs y el lock de
 * `tenant_subscriptions` abierta durante un round-trip HTTP) contra el
 * gateway de PLATAFORMA (`getBillingGateway()`, la cuenta MP de
 * TurnoGol que cobra la suscripción SaaS — NO `resolveTenantGateway`, que es
 * el OAuth propio del tenant para cobrar señas a sus jugadores).
 *
 * Erasure (Ley 25.326) es una obligación legal y no debe bloquearse por un
 * hiccup de MP: cualquier error que no sea "ya estaba cancelado" se loguea
 * loud (picked up por Sentry/DLQ) para reconciliación manual — el wipe ya
 * ocurrió igual (esto corre post-commit, best-effort). Por eso esta función
 * nunca throwea — el llamador no debe sumar este error a `failures` (el wipe
 * en sí es el criterio de éxito del job).
 */
/**
 * Rastro durable del huérfano MP↔DB: el `audit_logs` del tenant ya se borró
 * (el wipe corrió antes, en la misma tx que esta función ve post-commit), así
 * que una fila tenant-scoped desaparecería de inmediato. Se inserta con
 * `tenant_id = NULL` (system-level, `insertSystemAuditLog` no acepta NULL —
 * de ahí el INSERT crudo) para que sobreviva y quede disponible para
 * reconciliación manual:
 *   SELECT * FROM audit_logs WHERE tenant_id IS NULL AND action = 'billing.mp_preapproval_orphaned'
 *
 * Best-effort: si el INSERT mismo falla, se loguea y se sigue — la erasure ya
 * ocurrió, este trail es secundario y nunca debe hacer que el job explote.
 */
async function recordOrphanedMpPreapproval(
  tenantId: string,
  mpSubscriptionId: string,
  errorMessage: string,
): Promise<void> {
  try {
    const db = getWorkerDb()
    // OJO doble-encode (variante del gotcha "jsonb doble-codificado" de
    // src/shared/db/jsonb.ts, pero por otra vía): `getWorkerDb()` restaura el
    // serializer del OID jsonb (3802) del cliente postgres-js compartido a
    // `JSON.stringify` (ver `restoreJsonSerializers` en client.ts). postgres-js
    // infiere ese OID del cast `::jsonb` pegado al placeholder — si acá se
    // pasara `JSON.stringify(metadata)` (un string), el serializer lo
    // volvería a stringify-ear (comillas escapadas adentro de comillas) y
    // `metadata ->> 'x'` en SQL devolvería NULL siempre. Pasar el OBJETO
    // crudo dentro del template: el serializer lo stringify-ea UNA sola vez.
    const metadata = { deletedTenantId: tenantId, mpSubscriptionId, error: errorMessage }
    await db.transaction(async (tx) => {
      await tx.execute(drizzleSql`
        INSERT INTO audit_logs (
          tenant_id, actor_id, actor_type, action, resource_type, resource_id, metadata, created_at
        ) VALUES (
          NULL,
          ${SYSTEM_ACTOR_ID}::uuid,
          'system',
          'billing.mp_preapproval_orphaned',
          'tenant_subscription',
          ${tenantId},
          ${metadata}::jsonb,
          NOW()
        )
      `)
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    logger.error('failed to record durable audit trail for orphaned MP preapproval', {
      module: 'data-retention',
      tenantId,
      mpSubscriptionId,
      error: message,
    })
  }
}

/**
 * D5 (auditoría de datos, 2026-07-23): purga GLOBAL (no per-tenant) de
 * `processed_webhooks` — automatiza el paso manual que docs/guias/runbook.md (runbook §3.3)
 * documentaba como comando de emergencia ante disk space
 * (`processed_at < NOW() - INTERVAL '30 days'`; ese comando queda como
 * fallback en el runbook). La tabla no tiene `tenant_id` (registro global de
 * idempotencia de webhooks MP, ver `processed-webhooks.ts`), así que corre
 * UNA sola vez por corrida del job, fuera del loop por-tenant de
 * `runDataRetentionCleanup` — un solo DELETE ya es atómico, no hace falta
 * envolverlo en una transacción propia.
 */
export async function purgeProcessedWebhooks(): Promise<void> {
  const sql = getWorkerSql()
  const result = await sql`
    DELETE FROM processed_webhooks
    WHERE processed_at < NOW() - INTERVAL '30 days'
  `
  logger.info('purged processed_webhooks', {
    module: 'data-retention',
    count: result.count,
  })
}

/**
 * F3 (hallazgo D4, 2026-07-24): purga GLOBAL de `push_send_log` — misma
 * mecánica y mismo horizonte que `purgeProcessedWebhooks` (su gemela
 * semántica: idempotencia por INSERT ... ON CONFLICT DO NOTHING). La tabla
 * no tiene `tenant_id` (dedupeKey del push web, retirado el 2026-12-01; la
 * tabla se baja en una migración aparte), así que corre UNA sola vez por corrida del job, fuera
 * del loop por-tenant — un solo DELETE ya es atómico. Deny-all para
 * turnogol_app (migr. 059): corre en el pool worker (BYPASSRLS), único rol
 * con GRANT sobre esta tabla.
 */
async function purgePushSendLog(): Promise<void> {
  const sql = getWorkerSql()
  const result = await sql`
    DELETE FROM push_send_log
    WHERE sent_at < NOW() - INTERVAL '30 days'
  `
  logger.info('purged push_send_log', {
    module: 'data-retention',
    count: result.count,
  })
}

/**
 * Purga GLOBAL de `ops_alerts` (migr. 097, dedupe de alertas por mail): las
 * claves llevan mes u hora, así que pasados 90 días ya no dedupean nada.
 * Sin `tenant_id`, deny-all para turnogol_app: corre en el pool worker.
 */
export async function purgeOpsAlerts(): Promise<void> {
  const sql = getWorkerSql()
  const result = await sql`
    DELETE FROM ops_alerts
    WHERE created_at < NOW() - INTERVAL '90 days'
  `
  logger.info('purged ops_alerts', {
    module: 'data-retention',
    count: result.count,
  })
}

/**
 * D5 (retención por antigüedad, aprobada por el dueño 2026-07-23): purga
 * GLOBAL de `audit_logs` con más de 24 meses. OJO: la tabla ES per-tenant
 * (tiene `tenant_id`) pero la retención es por antigüedad, cross-tenant — el
 * DELETE no filtra tenant a propósito. Incluye también las filas system-level
 * (`tenant_id IS NULL`, ej. `billing.mp_preapproval_orphaned`): los 24 meses
 * aplican igual. Corre en el pool worker (`turnogol_worker`, BYPASSRLS) —
 * `turnogol_app` tiene DELETE revocado sobre esta tabla (008/037), igual que
 * en `wipeTenant`.
 */
export async function purgeOldAuditLogs(): Promise<void> {
  const sql = getWorkerSql()
  const result = await sql`
    DELETE FROM audit_logs
    WHERE created_at < NOW() - INTERVAL '24 months'
  `
  logger.info('purged audit_logs', {
    module: 'data-retention',
    count: result.count,
  })
}

/**
 * D5 (retención por antigüedad, aprobada por el dueño 2026-07-23): purga
 * GLOBAL de `notifications` con más de 6 meses. Misma nota que
 * `purgeOldAuditLogs`: tabla per-tenant, retención por antigüedad sin filtro
 * de tenant, pool worker BYPASSRLS.
 */
export async function purgeOldNotifications(): Promise<void> {
  const sql = getWorkerSql()
  const result = await sql`
    DELETE FROM notifications
    WHERE created_at < NOW() - INTERVAL '6 months'
  `
  logger.info('purged notifications', {
    module: 'data-retention',
    count: result.count,
  })
}

/**
 * Purga GLOBAL de `analytics_events` con más de 12 meses (migr. 072).
 *
 * 12 y no 24 como `audit_logs`: los audit logs son el rastro de quién hizo qué
 * y tienen valor probatorio; esto son métricas de producto, donde lo que se
 * necesita es poder comparar contra el mismo mes del año anterior. Un año
 * cubre esa comparación y nada más.
 *
 * A diferencia de `audit_logs` y `notifications`, esta tabla NO guarda
 * identificadores de persona (ver `PII_KEYS` en
 * `@/shared/observability/analytics`), así que la retención acá es una
 * decisión de costo de almacenamiento, no una obligación de la Ley 25.326.
 * El volumen sí es el más alto de las tres: un evento por búsqueda pública.
 *
 * Misma mecánica que sus gemelas: tabla per-tenant, retención por antigüedad
 * sin filtro de tenant, pool worker BYPASSRLS. Incluye las filas sin tenant
 * (tráfico público), que son mayoría.
 */
async function purgeOldAnalyticsEvents(): Promise<void> {
  const sql = getWorkerSql()
  const result = await sql`
    DELETE FROM analytics_events
    WHERE occurred_at < NOW() - INTERVAL '12 months'
  `
  logger.info('purged analytics_events', {
    module: 'data-retention',
    count: result.count,
  })
}

/**
 * Purga GLOBAL de los datos del bot de WhatsApp con más de 30 días (migr. 096,
 * decisión W4 de docs/producto/bot-whatsapp.md): los mensajes por su
 * `created_at` y los chats —que guardan el teléfono y el nombre de perfil de una
 * persona— por su `last_inbound_at`, o sea sin actividad. Los mensajes de un chat
 * purgado caen por CASCADE. Como la corrida es semanal, en la práctica el dato
 * vive hasta 37 días.
 *
 * Misma mecánica que sus gemelas: tablas per-tenant, retención por antigüedad
 * sin filtro de tenant, pool worker BYPASSRLS. Primero los mensajes y después
 * los chats, en sentencias separadas: si la de chats falla, los mensajes ya se
 * purgaron.
 */
async function purgeOldWhatsappData(): Promise<void> {
  const sql = getWorkerSql()
  const messages = await sql`
    DELETE FROM whatsapp_messages
    WHERE created_at < NOW() - INTERVAL '30 days'
  `
  logger.info('purged whatsapp_messages', {
    module: 'data-retention',
    count: messages.count,
  })
  const chats = await sql`
    DELETE FROM whatsapp_chats
    WHERE last_inbound_at < NOW() - INTERVAL '30 days'
  `
  logger.info('purged whatsapp_chats', {
    module: 'data-retention',
    count: chats.count,
  })
}

/**
 * RIVAL (migr. 099), purga GLOBAL en dos pasos y por antigüedad del partido
 * (`starts_at`), sin filtro de tenant, pool worker BYPASSRLS:
 *
 *  1. El WhatsApp guardado de un partido ya empezado (`rival_match_contacts`).
 *     Nadie lo necesita después de `starts_at` y la RLS ya no lo deja leer; esto
 *     lo borra de verdad. La corrida es semanal, así que puede quedar hasta 7
 *     días ilegible en la tabla.
 *  2. Todo el partido a los 12 meses de jugado (spec §10). Participantes,
 *     denuncias, contacto y dedupe de alertas caen por el ON DELETE CASCADE de
 *     sus FKs a `rival_matches`. Las suscripciones a alertas no cuelgan de un
 *     partido y no se tocan acá.
 *
 * Sentencias separadas: si la segunda falla, los contactos ya se purgaron.
 */
async function purgeOldRivalData(): Promise<void> {
  const sql = getWorkerSql()
  const contacts = await sql`
    DELETE FROM rival_match_contacts c
    USING rival_matches m
    WHERE m.id = c.match_id
      AND m.starts_at <= NOW()
  `
  logger.info('purged rival_match_contacts', {
    module: 'data-retention',
    count: contacts.count,
  })
  const matches = await sql`
    DELETE FROM rival_matches
    WHERE starts_at < NOW() - INTERVAL '12 months'
  `
  logger.info('purged rival_matches', {
    module: 'data-retention',
    count: matches.count,
  })
}

/**
 * Denuncias de RIVAL a personas y nombres (migr. 145): 30 días desde que se desestimó; con medida
 * o sin resolver, 12 meses desde que se hizo.
 */
async function purgeOldPersonReports(): Promise<void> {
  const sql = getWorkerSql()
  const reports = await sql`
    DELETE FROM rival_person_reports
    WHERE (status = 'dismissed' AND resolved_at < NOW() - INTERVAL '30 days')
       OR created_at < NOW() - INTERVAL '12 months'
  `
  logger.info('purged rival_person_reports', { module: 'data-retention', count: reports.count })
}

/**
 * Moderación de RIVAL (migr. 146): una suspensión, 12 meses después de que terminó o se levantó; el
 * registro de un turno soltado, a los 90 días (un turno se vincula hasta 60 días antes).
 */
async function purgeOldRivalModeration(): Promise<void> {
  const sql = getWorkerSql()
  const suspensions = await sql`
    DELETE FROM rival_suspensions
    WHERE LEAST(lifted_at, ends_at) < NOW() - INTERVAL '12 months'
  `
  logger.info('purged rival_suspensions', { module: 'data-retention', count: suspensions.count })
  const vetoes = await sql`
    DELETE FROM rival_link_vetoes WHERE created_at < NOW() - INTERVAL '90 days'
  `
  logger.info('purged rival_link_vetoes', { module: 'data-retention', count: vetoes.count })
}

/** "Pedí tu cancha" (migr. 137): el pedido se borra a los 12 meses. */
async function purgeOldVenueRequests(): Promise<void> {
  const sql = getWorkerSql()
  const requests = await sql`
    DELETE FROM rival_venue_requests
    WHERE created_at < NOW() - INTERVAL '12 months'
  `
  logger.info('purged rival_venue_requests', { module: 'data-retention', count: requests.count })
}

/**
 * Mi Club (migr. 139), pool worker BYPASSRLS. Sentencias separadas, en orden:
 *  1. Un club en formación que pasó los 14 días sin llegar a 5 se asienta como lo haría
 *     `rival_club_settle`: cierra las membresías y libera el nombre con la fecha en que venció.
 *  2. Un oficial archivado libera el nombre a los 90 días.
 *  3. Las membresías cerradas se borran a los 60 días (la espera más larga es de 30).
 *  4. Un club archivado se borra cuando su nombre ya está libre y no le queda nadie, ni siquiera
 *     una membresía cerrada: así la espera de 30 días del fundador no se pierde antes de tiempo.
 *     Tampoco mientras quede un partido de club suyo (migr. 140, FK sin cascada): el historial
 *     oficial del otro club lo sigue mostrando hasta que el partido se purga a los 12 meses.
 * Los clubes se toman en orden de id antes de escribir, como las funciones `rival_club_*`.
 */
async function purgeOldClubData(): Promise<void> {
  const sql = getWorkerSql()
  const settled = await sql.begin(async (tx) => {
    await tx`
      SELECT id FROM rival_clubs
      WHERE archived_at IS NULL AND activated_at IS NULL
        AND created_at + INTERVAL '14 days' <= NOW()
      ORDER BY id
      FOR NO KEY UPDATE
    `
    await tx`
      UPDATE rival_club_members cm
      SET left_at = c.created_at + INTERVAL '14 days', left_official = false, role = 'player'
      FROM rival_clubs c
      WHERE c.id = cm.club_id AND cm.left_at IS NULL
        AND c.archived_at IS NULL AND c.activated_at IS NULL
        AND c.created_at + INTERVAL '14 days' <= NOW()
    `
    return tx`
      UPDATE rival_clubs
      SET archived_at = created_at + INTERVAL '14 days',
          name_released_at = created_at + INTERVAL '14 days'
      WHERE archived_at IS NULL AND activated_at IS NULL
        AND created_at + INTERVAL '14 days' <= NOW()
    `
  })
  logger.info('settled expired rival_clubs', { module: 'data-retention', count: settled.count })
  const released = await sql`
    UPDATE rival_clubs
    SET name_released_at = archived_at + INTERVAL '90 days'
    WHERE archived_at IS NOT NULL AND name_released_at IS NULL
      AND archived_at + INTERVAL '90 days' <= NOW()
  `
  logger.info('released rival_clubs names', { module: 'data-retention', count: released.count })
  const members = await sql`
    DELETE FROM rival_club_members
    WHERE left_at IS NOT NULL AND left_at < NOW() - INTERVAL '60 days'
  `
  logger.info('purged rival_club_members', { module: 'data-retention', count: members.count })
  const clubs = await sql`
    DELETE FROM rival_clubs c
    WHERE c.archived_at IS NOT NULL AND c.name_released_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM rival_club_members cm WHERE cm.club_id = c.id)
      AND NOT EXISTS (
        SELECT 1 FROM rival_club_matches x WHERE c.id IN (x.home_club_id, x.away_club_id)
      )
  `
  logger.info('purged rival_clubs', { module: 'data-retention', count: clubs.count })
}

/**
 * "Se busca" (migr. 142), pool worker BYPASSRLS. El aviso y sus denuncias caen por CASCADE con el
 * partido (12 meses). Antes de eso:
 *  1. El WhatsApp se borra cuando el partido empezó o se canceló, o si el aviso se cerró sin
 *     ningún aceptado (nadie más lo puede ver).
 *  2. Las postulaciones, a los 30 días del partido.
 */
async function purgeOldSearchData(): Promise<void> {
  const sql = getWorkerSql()
  const contacts = await sql`
    DELETE FROM rival_search_contacts c
    USING rival_searches s, rival_matchdays m
    LEFT JOIN bookings b ON b.id = m.booking_id
    WHERE s.id = c.search_id
      AND m.id = s.matchday_id
      AND (
        -- La hora sale de la reserva: si el complejo movió el turno, el partido todavía no pasó.
        COALESCE(b.starts_at, m.starts_at) <= NOW()
        OR m.status <> 'open'
        OR (
          s.closed_at IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM rival_search_applications a
            WHERE a.search_id = s.id AND a.status = 'accepted'
          )
        )
      )
  `
  logger.info('purged rival_search_contacts', { module: 'data-retention', count: contacts.count })
  const applications = await sql`
    DELETE FROM rival_search_applications a
    USING rival_searches s, rival_matchdays m
    WHERE s.id = a.search_id
      AND m.id = s.matchday_id
      AND m.starts_at < NOW() - INTERVAL '30 days'
  `
  logger.info('purged rival_search_applications', {
    module: 'data-retention',
    count: applications.count,
  })
}

/**
 * "Se busca" desde el panel (migr. 150), pool worker BYPASSRLS. El WhatsApp de quien lo pidió deja
 * de verse cuando el aviso se cierra o empieza el partido (al cerrarlo a mano ya se borró); acá se
 * borra el de los que terminaron solos: pasó la hora, o el turno se movió o se canceló. El aviso y
 * quiénes se anotaron, a los 30 días.
 */
async function purgeOldMatchCalls(): Promise<void> {
  const sql = getWorkerSql()
  const contacts = await sql`
    DELETE FROM match_call_contacts k
    USING match_calls c, bookings b
    WHERE c.id = k.call_id AND b.id = c.booking_id
      AND (
        c.closed_at IS NOT NULL
        OR c.starts_at <= NOW()
        OR b.status <> 'confirmed'
        OR b.starts_at <> c.starts_at
      )
  `
  logger.info('purged match_call_contacts', { module: 'data-retention', count: contacts.count })
  const calls = await sql`DELETE FROM match_calls WHERE starts_at < NOW() - INTERVAL '30 days'`
  logger.info('purged match_calls', { module: 'data-retention', count: calls.count })
}

/**
 * RIVAL Fase 1 (migr. 130), purga GLOBAL por antigüedad, pool worker BYPASSRLS. Sentencias
 * separadas: si una falla, las anteriores ya quedaron.
 *
 *  1. El nombre de los invitados (texto libre sobre una persona sin cuenta) se anula a los 30
 *     días del partido (decisión 2026-12-11). La fila queda: el lugar existió.
 *  2. El partido entero a los 12 meses, como v1. Las entradas caen por el ON DELETE CASCADE, y
 *     también el partido de club y su resultado oficial (migr. 140).
 *  3. Un Fijo sin partidos que lo referencien (la FK es RESTRICT) se borra con sus membresías
 *     (CASCADE) si no le quedan miembros activos, o si se creó hace más de 12 meses: los partidos
 *     viejos ya se fueron en el paso 2, así que eso es "12 meses después del último partido", lo
 *     que prometen las reglas de RIVAL (`/rival/reglas`).
 *  4. El conteo de búsquedas por nombre (`rival_link_attempts`) a los 30 días.
 *
 * La hora es la que se guardó al armar (`rival_matchdays.starts_at`): si el complejo movió la
 * reserva, la diferencia es de horas o días contra ventanas de 30 días y 12 meses.
 */
async function purgeOldMatchdayData(): Promise<void> {
  const sql = getWorkerSql()
  const guests = await sql`
    UPDATE rival_matchday_entries e
    SET guest_name = NULL
    FROM rival_matchdays m
    WHERE m.id = e.matchday_id
      AND e.guest_name IS NOT NULL
      AND m.starts_at < NOW() - INTERVAL '30 days'
  `
  logger.info('anonymized rival_matchday_entries guest names', {
    module: 'data-retention',
    count: guests.count,
  })
  // Antes de borrarlos, `rival_card_bank` (migr. 147) los suma a la Carta de quienes los jugaron: los
  // marcos no se pierden. En la misma transacción: si el DELETE falla, no quedan contados dos veces.
  const matchdays = await sql.begin(async (tx) => {
    const old = await tx<{ id: string }[]>`
      SELECT id FROM rival_matchdays
      WHERE starts_at < NOW() - INTERVAL '12 months'
      ORDER BY id FOR UPDATE
    `
    const ids = old.map((m) => m.id)
    if (ids.length === 0) return 0
    await tx`SELECT rival_card_bank(${ids}::uuid[])`
    await tx`DELETE FROM rival_matchdays WHERE id = ANY(${ids}::uuid[])`
    return ids.length
  })
  logger.info('purged rival_matchdays', { module: 'data-retention', count: matchdays })
  const fijos = await sql`
    DELETE FROM rival_fijos f
    WHERE NOT EXISTS (SELECT 1 FROM rival_matchdays m WHERE m.fijo_id = f.id)
      AND (
        f.created_at < NOW() - INTERVAL '12 months'
        OR NOT EXISTS (
          SELECT 1 FROM rival_fijo_members fm WHERE fm.fijo_id = f.id AND fm.left_at IS NULL
        )
      )
  `
  logger.info('purged rival_fijos', { module: 'data-retention', count: fijos.count })
  // 4. El tope de búsquedas por nombre (migr. 131): un conteo por persona y día ART, sin
  //    nombres. Sirve solo el día en curso; se borra a los 30 días.
  const attempts = await sql`
    DELETE FROM rival_link_attempts
    WHERE day < (NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date - 30
  `
  logger.info('purged rival_link_attempts', { module: 'data-retention', count: attempts.count })
}

/**
 * Red de seguridad de las fotos de RIVAL en R2: la saga de `player-photo.service`
 * (compensación que falla, proceso que muere entre el commit y el borrado) puede dejar
 * un objeto sin jugador que lo apunte, y es una foto pública de una persona. Lista
 * `rival/avatars/`, ignora lo de menos de 1 h (una subida en curso todavía no commiteó
 * el puntero) y lo que algún `players.avatar_url` referencia, y borra el resto.
 * Sin R2 configurado (local, preview) no hace nada.
 */
export async function purgeOrphanRivalAvatars(): Promise<void> {
  if (!isR2Configured()) return
  const { listImages, deleteImage } = await import('@/shared/storage/r2')
  const sql = getWorkerSql()
  const cutoff = Date.now() - 60 * 60 * 1000
  const objects = await listImages(RIVAL_AVATAR_PREFIX)
  const candidates = objects.filter((o) => o.lastModified.getTime() < cutoff)
  if (candidates.length === 0) return

  const rows = await sql<{ avatar_url: string }[]>`
    SELECT avatar_url FROM players WHERE avatar_url IS NOT NULL
  `
  // La clave sale del pathname y NO de `keyFromPublicUrl`: esa descarta las URLs de otro
  // host, y si `R2_PUBLIC_BASE_URL` cambió (dominio nuevo) o difiere entre Vercel y este
  // worker, ninguna foto viva quedaría referenciada y el barrido las borraría todas.
  const referenced = new Set<string>()
  for (const r of rows) {
    try {
      referenced.add(new URL(r.avatar_url).pathname.replace(/^\/+/, ''))
    } catch {
      // Un puntero ilegible: no se sabe qué objeto protege. Ante la duda no se borra nada.
      logger.warn('orphan rival avatars sweep aborted: unreadable avatar_url', {
        module: 'data-retention',
      })
      return
    }
  }
  let deleted = 0
  for (const { key } of candidates) {
    if (referenced.has(key)) continue
    await deleteImage(key)
    deleted += 1
  }
  logger.info('purged orphan rival avatars', { module: 'data-retention', count: deleted })
}

async function cancelPendingMpSubscription(
  gateway: PaymentGateway,
  tenantId: string,
  mpSubscriptionId: string | null,
): Promise<void> {
  if (!mpSubscriptionId) return

  try {
    await gateway.cancelPreapproval(mpSubscriptionId)
  } catch (err) {
    if (isMpAlreadyCancelledPreapprovalError(err)) return
    const message = err instanceof Error ? err.message : String(err)
    logger.error('failed to cancel MP preapproval after wipe (erasure already happened)', {
      module: 'data-retention',
      tenantId,
      mpSubscriptionId,
      error: message,
    })
    await recordOrphanedMpPreapproval(tenantId, mpSubscriptionId, message)
  }
}

/**
 * TG-P0-RETENTION-03 (🔴 data-loss, hallado por verificación adversarial):
 * `runDataRetentionCleanup` arma `targets` con un SELECT sin lock al INICIO
 * del job y después itera esa lista ESTÁTICA. Si entre ese snapshot y esta
 * iteración una reactivación se COMPLETA para ESTE tenant —
 * `onPaymentApproved` (`transitionToActiveFromAny`), o un super-admin
 * `forceTenantStatus('active')`/`reactivateTenant` — el wipe incondicional
 * borraba igual un tenant que quedó activo/pagando: pérdida permanente de
 * datos de un cliente.
 *
 * Fix: revalidar elegibilidad BAJO LOCK, DENTRO de la misma tx que hace el
 * wipe, antes de cualquier DELETE destructivo. `SELECT ... FOR UPDATE` sobre
 * `tenant_subscriptions` se toma PRIMERO (Orden A — ver
 * B5_SYSTEMIC_SERIALIZATION_2026-07-16.md: todos los activadores
 * (`loadSubForUpdate`/`FOR UPDATE OF ts`) lockean esa misma fila ANTES de
 * tocar `tenants`), así que cualquier activación concurrente para este
 * tenant queda BLOQUEADA mientras el wipe sostiene el lock. Ya con ese lock
 * tomado, el SELECT de `tenants` que sigue ve el estado FRESCO: ningún
 * mutador que respete Orden A pudo cambiar `tenants.status` sin haber
 * esperado primero por este mismo lock. Si el tenant ya no cumple la MISMA
 * condición del `targets` query original, la tx hace `return` (commitea
 * vacía) y no se borra ni se cancela MP — no es un error, es un skip
 * correcto.
 *
 * Devuelve `'wiped'` o `'skipped'` para que sea testeable determinísticamente
 * (el caller original — el loop de `runDataRetentionCleanup` — no necesita
 * distinguir, solo captura excepciones).
 */
export async function wipeTenant(
  tenantId: string,
  gateway: PaymentGateway,
): Promise<'wiped' | 'skipped'> {
  const db = getWorkerDb()
  let mpSubscriptionId: string | null = null
  let wiped = false

  await db.transaction(async (tx) => {
    // FK circular bookings.payment_id ↔ payments.booking_id: el orden de
    // DELETEs de abajo borra payments antes que bookings, así que el chequeo
    // de fk_bookings_payment se difiere al COMMIT (migr. 058 la hizo
    // DEFERRABLE), cuando ambos lados ya no existen. Es la ÚNICA arista de
    // FK que el orden viola (censo en docs/producto/bot-whatsapp.md)
    // y SET CONSTRAINTS no requiere
    // privilegios — a diferencia del session_replication_role='replica'
    // que se usaba antes, un GUC SUSET que bajo el rol real de prod
    // (turnogol_worker) moría con "permission denied" y dejaba TODO el wipe
    // legal roto (local enmascaraba: pool worker cae a superusuario).
    // Ningún trigger bloquea DELETE (la inmutabilidad de bookings terminales
    // es BEFORE UPDATE; daily_cash_closes es append-only por REVOKE, con
    // DELETE otorgado al worker en 057/058). El resto de las FKs queda
    // ACTIVO a propósito: una tabla nueva que referencie filas wipeadas y
    // falte en esta lista hace fallar la tx (loud) en vez de dejar
    // huérfanos silenciosos como hacía el replica role.
    await tx.execute(drizzleSql`SET CONSTRAINTS fk_bookings_payment DEFERRED`)

    // Orden A: lockear tenant_subscriptions ANTES de leer/tocar tenants.
    // Bloquea a cualquier activador concurrente (todos lockean esta misma
    // fila primero) hasta que esta tx commitee o haga rollback. También nos
    // da el mp_subscription_id fresco para cancelar MP después del commit.
    const subRows = await tx.execute(drizzleSql`
      SELECT mp_subscription_id FROM tenant_subscriptions
      WHERE tenant_id = ${tenantId}
      FOR UPDATE
    `)
    mpSubscriptionId =
      (subRows as unknown as Array<{ mp_subscription_id: string | null }>)[0]?.mp_subscription_id ??
      null

    // Ya con el lock de tenant_subscriptions tomado: releer el estado FRESCO
    // de tenants. Misma condición que el `targets` query original — el
    // booleano se calcula en SQL (evita el gotcha de parsear
    // scheduled_deletion_at como string en JS, ver raw-sql-execute-date-string).
    const tenantRows = await tx.execute(drizzleSql`
      SELECT (
        status::text IN (${drizzleSql.join(
          WIPEABLE_TENANT_STATUSES.map((st) => drizzleSql`${st}`),
          drizzleSql`, `,
        )})
        AND scheduled_deletion_at IS NOT NULL
        AND scheduled_deletion_at <= NOW()
      ) AS eligible
      FROM tenants
      WHERE id = ${tenantId}
    `)
    const eligible = (tenantRows as unknown as Array<{ eligible: boolean }>)[0]?.eligible ?? false

    if (!eligible) {
      logger.info('skipped wipe, tenant no longer eligible', {
        module: 'data-retention',
        tenantId,
      })
      return
    }

    await tx.execute(drizzleSql`DELETE FROM notifications WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM audit_logs WHERE tenant_id = ${tenantId}`)
    // Analytics (migr. 072): FK a tenants sin CASCADE, misma trampa que el
    // resto. Las filas sin tenant_id no se tocan acá — no son de este complejo
    // y las limpia `purgeOldAnalyticsEvents` por antigüedad.
    await tx.execute(drizzleSql`DELETE FROM analytics_events WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM tenant_player_bans WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM tenant_staff_members WHERE tenant_id = ${tenantId}`)
    await tx.execute(
      drizzleSql`DELETE FROM player_tenant_relationships WHERE tenant_id = ${tenantId}`,
    )
    await tx.execute(drizzleSql`DELETE FROM daily_cash_closes WHERE tenant_id = ${tenantId}`)
    // Apertura de caja (migr. 049): FK a tenants sin CASCADE + tenant
    // soft-anonimizado = limpieza manual obligatoria (gate de release lo cazó;
    // misma trampa documentada del wipe de retención).
    await tx.execute(drizzleSql`DELETE FROM daily_cash_opens WHERE tenant_id = ${tenantId}`)
    // Cantina (migr. 048): stock_movements referencia cash_flows, canteen_tabs
    // y canteen_products — borrar el ledger primero, después sus padres.
    await tx.execute(drizzleSql`DELETE FROM stock_movements WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM canteen_tabs WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM canteen_products WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM cash_flows WHERE tenant_id = ${tenantId}`)
    // "Dar por perdido" (migr. 108): FK a bookings sin CASCADE, va antes que bookings.
    await tx.execute(drizzleSql`DELETE FROM booking_write_offs WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM payments WHERE tenant_id = ${tenantId}`)
    // Tenant-scoped rows whose FK to tenants is ON DELETE CASCADE never
    // fires here (we soft-anonymize the tenants row instead of deleting it)
    // plus `reviews`, whose booking_id is a RESTRICT FK: reviews must go
    // before bookings or the bookings DELETE fails the FK check.
    await tx.execute(drizzleSql`DELETE FROM reviews WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM push_subscriptions WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM player_favorites WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM feature_flags WHERE tenant_id = ${tenantId}`)
    // Torneos (migr. 062 + 064 + 065 + 066). Orden obligado por las FKs: el
    // acta (065) es hija de partidos, equipos Y plantel, así que va PRIMERA;
    // después hay que cortar los punteros que los partidos se hacen entre sí
    // (avance de llaves); después partidos → fases → plantel → equipos.
    // `tournaments` va DESPUÉS de bookings porque bookings.tournament_id lo
    // referencia (FK sin CASCADE, a propósito).
    //
    // Y `tournament_teams` va después de cash_flows (más arriba): la 066 le
    // agregó cash_flows.tournament_team_id para los cobros de inscripción.
    // El setup de tests/helpers/retention.ts siembra un cobro justamente para
    // que invertir ese orden salga rojo y no en verde por tabla vacía.
    await tx.execute(drizzleSql`DELETE FROM tournament_match_events WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`
      UPDATE tournament_matches
      SET home_source_match_id = NULL, away_source_match_id = NULL
      WHERE tenant_id = ${tenantId}
    `)
    await tx.execute(drizzleSql`DELETE FROM tournament_matches WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM tournament_stages WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM tournament_team_players WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM tournament_teams WHERE tenant_id = ${tenantId}`)
    // Bot de WhatsApp (migr. 096). La 096 ya esquiva las dos trampas de orden
    //  (`whatsapp_messages.booking_id` es ON DELETE CASCADE y
    //  `bookings.whatsapp_chat_id` no tiene FK, así que borrar un chat nunca
    //  hace UPDATE sobre una reserva terminal); este orden es igual el natural:
    //  mensajes → reservas → chats → conexión.
    // RIVAL (migr. 099). `rival_matches.booking_id` es ON DELETE SET NULL, pero
    // acá el complejo entero se va: todo RIVAL del complejo se borra ANTES que
    // `bookings` para no dejar el UPDATE de la FK. Los hijos tienen CASCADE hacia
    // el partido, pero acá el partido se borra por tenant y no queremos depender
    // de eso: explícito y de hijo a padre.
    await tx.execute(drizzleSql`
      DELETE FROM rival_alert_sends
      WHERE match_id IN (SELECT id FROM rival_matches WHERE tenant_id = ${tenantId})
    `)
    await tx.execute(drizzleSql`
      DELETE FROM rival_reports
      WHERE match_id IN (SELECT id FROM rival_matches WHERE tenant_id = ${tenantId})
    `)
    await tx.execute(drizzleSql`DELETE FROM rival_participants WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`
      DELETE FROM rival_match_contacts
      WHERE match_id IN (SELECT id FROM rival_matches WHERE tenant_id = ${tenantId})
    `)
    await tx.execute(drizzleSql`DELETE FROM rival_matches WHERE tenant_id = ${tenantId}`)
    await tx.execute(
      drizzleSql`DELETE FROM rival_alert_subscriptions WHERE tenant_id = ${tenantId}`,
    )
    // RIVAL Fase 1 (migr. 130), antes que `bookings`. Se borran los partidos y las entradas caen
    // por CASCADE: así el wipe toma los candados en el mismo orden que `rival_md_*` (partido →
    // entradas) y no se cruza en deadlock con una baja o un "Voy" en curso. Los partidos van antes
    // que los Fijos porque `rival_matchdays.fijo_id` es ON DELETE RESTRICT.
    // Mi Club (migr. 139): los clubes no se borran (son de los jugadores), pero pierden el
    // complejo de local. Se toman antes que los Fijos, en orden de id, como `rival_club_*`.
    await tx.execute(drizzleSql`
      SELECT id FROM rival_clubs WHERE home_tenant_id = ${tenantId} ORDER BY id FOR NO KEY UPDATE
    `)
    await tx.execute(drizzleSql`
      UPDATE rival_clubs SET home_tenant_id = NULL WHERE home_tenant_id = ${tenantId}
    `)
    // Desde la 136, los Fijos se toman antes que los partidos (mismo orden que las funciones).
    await tx.execute(drizzleSql`
      SELECT id FROM rival_fijos WHERE tenant_id = ${tenantId} ORDER BY id FOR NO KEY UPDATE
    `)
    // Los partidos jugados ahí siguen sumando en la Carta de cada uno (migr. 147).
    await tx.execute(drizzleSql`
      SELECT id FROM rival_matchdays WHERE tenant_id = ${tenantId} ORDER BY id FOR UPDATE
    `)
    await tx.execute(drizzleSql`
      SELECT rival_card_bank(ARRAY(SELECT id FROM rival_matchdays WHERE tenant_id = ${tenantId}))
    `)
    await tx.execute(drizzleSql`DELETE FROM rival_matchdays WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`
      DELETE FROM rival_fijo_members
      WHERE fijo_id IN (SELECT id FROM rival_fijos WHERE tenant_id = ${tenantId})
    `)
    await tx.execute(drizzleSql`DELETE FROM rival_fijos WHERE tenant_id = ${tenantId}`)
    // "Se busca" desde el panel (migr. 150): el número y los anotados caen por CASCADE.
    await tx.execute(drizzleSql`DELETE FROM match_calls WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM whatsapp_messages WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM bookings WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM whatsapp_chats WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM whatsapp_connections WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM tournaments WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM booking_settlements WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM abonados WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM courts WHERE tenant_id = ${tenantId}`)
    await tx.execute(drizzleSql`DELETE FROM tenant_subscriptions WHERE tenant_id = ${tenantId}`)
    // Links de entrega del borrador (migr. 128): guardan el mail del dueño.
    await tx.execute(drizzleSql`DELETE FROM tenant_handoffs WHERE tenant_id = ${tenantId}`)

    // Soft-anonymize tenants row. Preserves audit FKs in any external
    // tables (processed_webhooks has no tenant_id; not affected).
    await tx.execute(drizzleSql`
      UPDATE tenants
      SET status = 'deleted'::tenant_status,
          name = '[deleted]',
          description = NULL,
          logo_url = NULL,
          cover_url = NULL,
          address = '[deleted]',
          phone = '[deleted]',
          whatsapp = NULL,
          email = ('deleted-' || id::text || '@anon.local'),
          latitude = NULL,
          longitude = NULL,
          mp_access_token = NULL,
          mp_refresh_token = NULL,
          mp_user_id = NULL,
          mp_public_key = NULL,
          -- El apodo de la cuenta de MercadoPago es el nombre VISIBLE de esa
          -- cuenta, y en un monotributista es el de una persona (AUD-09).
          -- Mismo conjunto que limpia la desvinculación en tenant.service.ts:
          -- después del borrado no puede quedar rastro de a qué cuenta estaba
          -- atado el complejo.
          mp_nickname = NULL,
          mp_connected_at = NULL,
          scheduled_deletion_at = NULL,
          -- Programa de referidos (migr. 094): el CÓDIGO que este complejo
          -- repartía es suyo y se limpia como el resto de sus datos públicos.
          -- referred_by_tenant_id y referral_reward_* NO se tocan: son
          -- historia del REFERIDOR (quién trajo a este complejo), no un dato
          -- personal de este tenant.
          referral_code = NULL,
          updated_at = NOW()
      WHERE id = ${tenantId}
    `)

    wiped = true
  })

  if (!wiped) return 'skipped'

  logger.info('wiped tenant', { module: 'data-retention', tenantId })
  // Post-commit, best-effort: el wipe (la obligación legal) ya ocurrió; esto
  // nunca throwea (ver cancelPendingMpSubscription) así que no hace falta
  // try/catch acá.
  await cancelPendingMpSubscription(gateway, tenantId, mpSubscriptionId)
  return 'wiped'
}

export async function runDataRetentionCleanup(): Promise<void> {
  const sql = getWorkerSql()
  const gateway = getBillingGateway()

  // Pasos globales, independientes de si hay tenants elegibles para wipe —
  // corren siempre, antes del early-return de abajo. Best-effort cada uno con
  // su propio try/catch: un fallo acá (contención, blip) NO debe abortar ni a
  // los otros pasos globales ni al wipe de tenants que sigue — ese es la
  // obligación legal (Ley 25.326); esto es housekeeping que reintenta en la
  // corrida semanal siguiente.
  try {
    await purgeProcessedWebhooks()
  } catch (err) {
    logger.error('purge processed_webhooks failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgePushSendLog()
  } catch (err) {
    logger.error('purge push_send_log failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgeOpsAlerts()
  } catch (err) {
    logger.error('purge ops_alerts failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgeOldAuditLogs()
  } catch (err) {
    logger.error('purge audit_logs failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgeOldNotifications()
  } catch (err) {
    logger.error('purge notifications failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgeOldAnalyticsEvents()
  } catch (err) {
    logger.error('purge analytics_events failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgeOldWhatsappData()
  } catch (err) {
    logger.error('purge whatsapp (messages/chats) failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgeOldRivalData()
  } catch (err) {
    logger.error('purge rival (contacts/matches) failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgeOldMatchdayData()
  } catch (err) {
    logger.error(
      'purge rival fase 1 (guests/matchdays/fijos) failed (non-fatal, retried next run)',
      {
        module: 'data-retention',
        error: err instanceof Error ? err.message : String(err),
      },
    )
  }

  try {
    await purgeOldSearchData()
  } catch (err) {
    logger.error('purge rival searches failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgeOldMatchCalls()
  } catch (err) {
    logger.error('purge match_calls failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgeOldClubData()
  } catch (err) {
    logger.error('purge rival clubs failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgeOldPersonReports()
  } catch (err) {
    logger.error('purge rival_person_reports failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }
  try {
    await purgeOldRivalModeration()
  } catch (err) {
    logger.error(
      'purge rival moderation (suspensions/vetoes) failed (non-fatal, retried next run)',
      {
        module: 'data-retention',
        error: err instanceof Error ? err.message : String(err),
      },
    )
  }

  try {
    await purgeOldVenueRequests()
  } catch (err) {
    logger.error('purge rival_venue_requests failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    await purgeOrphanRivalAvatars()
  } catch (err) {
    logger.error('purge orphan rival avatars failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    const count = await purgeStaleHandoffs()
    logger.info('purged tenant_handoffs', { module: 'data-retention', count })
  } catch (err) {
    logger.error('purge tenant_handoffs failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  try {
    const res = await sql`
      DELETE FROM lead_inquiries
      WHERE updated_at < NOW() - INTERVAL '180 days'
    `
    logger.info('purged lead_inquiries', { module: 'data-retention', count: res.count })
  } catch (err) {
    logger.error('purge lead_inquiries failed (non-fatal, retried next run)', {
      module: 'data-retention',
      error: err instanceof Error ? err.message : String(err),
    })
  }

  const targets = await sql<{ id: string }[]>`
    SELECT id FROM tenants
    WHERE scheduled_deletion_at IS NOT NULL
      AND scheduled_deletion_at <= NOW()
      AND status::text = ANY(${WIPEABLE_TENANT_STATUSES as unknown as string[]})
  `
  const ids = targets.map((r) => r.id)
  if (ids.length === 0) return

  logger.info('wiping tenants', { module: 'data-retention', count: ids.length })

  const failures: Array<{ tenantId: string; error: string }> = []

  for (const tenantId of ids) {
    try {
      await wipeTenant(tenantId, gateway)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      // Loud on purpose (TG-P0-RETENTION-02): this used to be a silent
      // log-and-continue, so the weekly Ley 25.326 wipe could fail forever
      // with nothing surfacing it. logger.error is picked up by the DLQ/
      // Sentry pipeline (see attachFailureHandlers, docs/tecnico/observabilidad.md), and we also
      // accumulate the failure below so the job itself fails at the end —
      // per-tenant errors don't abort the remaining tenants mid-loop, but the
      // overall pg-boss job comes out red/retryable if any tenant failed.
      logger.error('failed wipe for tenant', {
        module: 'data-retention',
        tenantId,
        stage: 'tenant-wipe-transaction',
        error: message,
      })
      failures.push({ tenantId, error: message })
    }
  }

  if (failures.length > 0) {
    throw new Error(
      `data-retention wipe failed for ${failures.length}/${ids.length} tenant(s): ` +
        failures.map((f) => `${f.tenantId}: ${f.error}`).join('; '),
    )
  }
}

export async function registerDataRetentionCleanupWorker(boss: PgBoss): Promise<void> {
  // 07:00 ART Sun = 10:00 UTC Sun.
  await boss.schedule(QUEUE_DATA_RETENTION, '0 10 * * 0', {})
  await boss.work(QUEUE_DATA_RETENTION, CRON_WORK_OPTIONS, async () => {
    await runDataRetentionCleanup()
  })
  logger.info('registered queue', { module: 'workers', queue: QUEUE_DATA_RETENTION })
}
