import type { PgBoss } from 'pg-boss'
import { sql } from 'drizzle-orm'
import { getWorkerDb, getWorkerSql } from '@/shared/db/client'
import { enqueueTenantOwnerNotification } from '@/modules/notifications/notification.service'
import { SUBSCRIBED_TRIAL_GRACE_DAYS, TRIAL_ENDING_WARNING_DAYS } from '@/shared/constants'
import { transitionToExpired } from '@/modules/billing/lifecycle.service'
import { CRON_WORK_OPTIONS, QUEUE_EXPIRE_TRIALS } from '../definitions'
import { logger } from '@/shared/lib/logger'
import { formatArtDate } from '@/shared/time/art-date'
import { activityOf, loadTenantActivity } from '@/modules/billing/lifecycle-activity'

/**
 * Avisa a los complejos cuya prueba está por vencer, antes de que el barrido
 * de abajo los apague.
 *
 * Hasta ahora no se avisaba NADA: el complejo pasaba a `blocked` de un día
 * para el otro. Las plantillas `trial_ending`/`trial_welcome` existían pero
 * ningún `enqueueNotification` las referenciaba.
 *
 * Idempotencia: a diferencia del sweep de dunning —donde la notificación va
 * adentro de una transición de estado que por definición pasa una sola vez—
 * acá el complejo sigue en `trialing` antes y después de avisarle. El gate es
 * el `UPDATE ... WHERE trial_warning_days_sent IS NULL OR > umbral RETURNING`
 * (migr. 068): si afecta 0 filas, ese umbral ya se avisó y se saltea. Es un
 * compare-and-set atómico, mismo patrón que `handleUpgradeApproved` — no un
 * "leer y después escribir", que dejaría lugar a mandar dos veces el mismo
 * mail si dos corridas se pisan.
 *
 * Se elige el umbral más CHICO que todavía aplica (por eso
 * `TRIAL_ENDING_WARNING_DAYS` va ascendente). Recorrer de mayor a menor sería
 * un bug silencioso: a un complejo con 12 horas restantes le daría el umbral
 * de 7 —12 h ≤ 7 días es verdadero— y lo marcaría como avisado, con lo cual
 * jamás recibiría el último llamado.
 *
 * El umbral es sólo la marca de idempotencia; los días que dice el mail salen
 * de `days_left` real, así que si una corrida se saltea (cron caído) el que
 * tiene 4 días recibe "te quedan 4 días" bajo el umbral 7, no un número falso.
 */
async function warnEndingTrials(): Promise<void> {
  const readSql = getWorkerSql()
  // Copia ordenada: no se confía en el orden declarado de la constante, para
  // que agregar un umbral nuevo en el medio no rompa la elección en silencio.
  const ascendingThresholds = [...TRIAL_ENDING_WARNING_DAYS].sort((a, b) => a - b)
  const maxDays = ascendingThresholds[ascendingThresholds.length - 1]!

  // Sólo los que todavía NO vencieron: el que ya venció se apaga en la fase de
  // abajo y avisarle "te quedan N días" a esa altura sería mentira.
  // `owner_name` viene por LATERAL en la misma pasada: antes se resolvía con un
  // SELECT por tenant adentro de la transacción de cada aviso (`ownerFirstName`).
  const candidates = await readSql<
    {
      id: string
      name: string
      days_left: number
      warned: number | null
      ends_at: Date | string
      owner_name: string | null
    }[]
  >`
    SELECT t.id,
           t.name,
           CEIL(EXTRACT(EPOCH FROM (t.trial_ends_at - NOW())) / 86400)::int AS days_left,
           t.trial_warning_days_sent AS warned,
           t.trial_ends_at AS ends_at,
           o.first_name AS owner_name
    FROM tenants t
    LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = t.id
    LEFT JOIN LATERAL (
      SELECT su.first_name
      FROM tenant_staff_members tsm
      JOIN staff_users su ON su.id = tsm.staff_user_id
      WHERE tsm.tenant_id = t.id AND tsm.is_active = true AND tsm.role = 'admin'
      ORDER BY tsm.created_at
      LIMIT 1
    ) o ON TRUE
    WHERE t.status = 'trialing'
      AND t.trial_ends_at IS NOT NULL
      AND t.trial_ends_at > NOW()
      AND t.trial_ends_at <= NOW() + (${maxDays} || ' days')::interval
      -- Quien ya tocó "Activar plan" sigue en trialing hasta el primer cobro.
      -- A ese dueño no se le habla de activar: recibe el aviso del primer
      -- débito (o de que le faltó confirmarlo) del barrido lifecycle-emails.
      AND ts.mp_subscription_id IS NULL
  `

  if (candidates.length === 0) return

  // Lo que hizo cada complejo, para la versión del aviso de 7 días ("cargaste N
  // turnos" o "te cargamos los fijos"). Una sola consulta para todo el barrido.
  const activity = await loadTenantActivity(candidates.map((c) => c.id))

  const db = getWorkerDb()

  for (const t of candidates) {
    const a = activityOf(activity, t.id)
    // Ascendente ⇒ el primero que matchea es el más chico que aplica.
    const threshold = ascendingThresholds.find(
      (d) => t.days_left <= d && (t.warned === null || t.warned > d),
    )
    if (threshold === undefined) continue

    try {
      const warned = await db.transaction(async (tx) => {
        const res = await tx.execute(sql`
          UPDATE tenants
          SET trial_warning_days_sent = ${threshold}, updated_at = NOW()
          WHERE id = ${t.id}
            AND status = 'trialing'
            AND (trial_warning_days_sent IS NULL OR trial_warning_days_sent > ${threshold})
          RETURNING id
        `)
        if ((res as unknown as Array<{ id: string }>).length === 0) return false

        // `enqueueTenantOwnerNotification` lee tenant_staff_members. Corre en
        // el pool worker (BYPASSRLS), así que no necesita contexto de tenant.
        await enqueueTenantOwnerNotification(
          {
            tenantId: t.id,
            templateName: 'trial_ending',
            triggerEvent: 'sweep.trial_ending',
            content: {
              ownerName: t.owner_name ?? '',
              tenantName: t.name,
              daysLeft: Math.max(1, t.days_left),
              // `getWorkerSql` crudo devuelve el timestamptz como string.
              endsOn: formatArtDate(new Date(t.ends_at)),
              activity: {
                staffBookings: a.staffBookings,
                fijos: a.fijos,
                onlineBookings: a.onlineBookings,
              },
            },
          },
          tx,
          { onlyRole: 'admin' },
        )
        return true
      })
      if (warned)
        logger.info('warned tenant about ending trial', {
          module: 'expire-trials',
          tenantId: t.id,
          daysLeft: t.days_left,
          threshold,
        })
    } catch (err) {
      logger.error('failed trial warning for tenant', {
        module: 'expire-trials',
        tenantId: t.id,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
}

/**
 * Pasa a `trial_expired` los tenants trialing con trial_ends_at vencido y
 * sincroniza su tenant_subscriptions + audit log (`transitionToExpired`): ficha
 * pública sin reservas y panel en solo lectura
 * (docs/producto/plan-y-suscripcion.md).
 *
 * La lectura de candidatos corre en el pool worker (BYPASSRLS, cross-tenant —
 * Fable 5 P0, no scopeable a un solo app.current_tenant_id). Cada tenant abre
 * su propia transacción corta (tenants + tenant_subscriptions + audit,
 * todo-o-nada) con try/catch propio — mismo patrón que dunning-retry.worker.ts
 * / data-retention-cleanup.worker.ts — así un blip de conexión o timeout de
 * lock en UN tenant no revierte a los demás tenants vencidos de la misma
 * corrida.
 *
 * Orden de las fases:
 * - Avisa primero a los que están por vencer (`warnEndingTrials`): si expirara
 *   primero, un complejo que cruzó la línea entre dos corridas quedaría en
 *   solo lectura sin haber recibido nunca el aviso.
 */
export async function runExpireTrials(): Promise<void> {
  await warnEndingTrials()

  const readSql = getWorkerSql()
  // `owner_name` por LATERAL, igual que en `warnEndingTrials`: evita un SELECT
  // por tenant dentro de cada transacción de bloqueo.
  //
  // Un complejo con `mp_subscription_id` ya tocó "Activar plan": su primer
  // cobro sale el día en que vence la prueba, a la hora que MP disponga, y MP
  // reintenta si la tarjeta rebota. Se le dan `SUBSCRIBED_TRIAL_GRACE_DAYS`
  // antes de pasarlo a solo lectura; si el cobro entra en el medio,
  // `onPaymentApproved` lo pasa a `active` y deja de ser candidato. El id no
  // distingue un débito autorizado de un checkout que nunca se pagó: ese
  // segundo caso recibe el mismo margen y después pasa a solo lectura igual.
  const candidates = await readSql<{ id: string; name: string; owner_name: string | null }[]>`
    SELECT t.id, t.name, o.first_name AS owner_name
    FROM tenants t
    LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = t.id
    LEFT JOIN LATERAL (
      SELECT su.first_name
      FROM tenant_staff_members tsm
      JOIN staff_users su ON su.id = tsm.staff_user_id
      WHERE tsm.tenant_id = t.id AND tsm.is_active = true AND tsm.role = 'admin'
      ORDER BY tsm.created_at
      LIMIT 1
    ) o ON TRUE
    WHERE t.status = 'trialing'
      AND t.trial_ends_at IS NOT NULL
      AND t.trial_ends_at < NOW()
      AND (
        ts.mp_subscription_id IS NULL
        OR t.trial_ends_at < NOW() - (${SUBSCRIBED_TRIAL_GRACE_DAYS} || ' days')::interval
      )
  `

  if (candidates.length === 0) return

  const db = getWorkerDb()

  for (const t of candidates) {
    try {
      const expired = await db.transaction(async (tx) => {
        // Orden A de locks: tenant_subscriptions ANTES que tenants (ver Fase 0).
        // El estado se relee bajo lock: si entre la lectura y acá el cobro
        // entró (`onPaymentApproved` → `active`), la fila ya no es de este
        // barrido y no se toca.
        const fresh = await tx.execute(sql`
          SELECT status FROM tenant_subscriptions WHERE tenant_id = ${t.id} FOR UPDATE
        `)
        if ((fresh as unknown as Array<{ status: string }>)[0]?.status !== 'trialing') return false

        await transitionToExpired(t.id, 'trial_expired', tx)

        // docs/producto/plan-y-suscripcion.md Flujo 7: el complejo se entera de que la prueba terminó y de que
        // sus datos y su ficha siguen en TurnoGol.
        await enqueueTenantOwnerNotification(
          {
            tenantId: t.id,
            templateName: 'trial_expired',
            triggerEvent: 'sweep.trial_expired',
            content: {
              ownerName: t.owner_name ?? '',
              tenantName: t.name,
            },
          },
          tx,
          { onlyRole: 'admin' },
        )
        return true
      })
      if (expired)
        logger.info('tenant trial expired', {
          module: 'expire-trials',
          tenantId: t.id,
          tenantName: t.name,
        })
    } catch (err) {
      logger.error('failed expire for tenant', {
        module: 'expire-trials',
        tenantId: t.id,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
}

export async function registerExpireTrialsWorker(boss: PgBoss): Promise<void> {
  // 08:00 ART = 11:00 UTC (ART is UTC-3)
  await boss.schedule(QUEUE_EXPIRE_TRIALS, '0 11 * * *', {})
  await boss.work(QUEUE_EXPIRE_TRIALS, CRON_WORK_OPTIONS, async () => {
    await runExpireTrials()
  })
  logger.info('registered queue', { module: 'workers', queue: QUEUE_EXPIRE_TRIALS })
}
