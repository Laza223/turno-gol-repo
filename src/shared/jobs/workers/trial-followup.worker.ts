import type { PgBoss } from 'pg-boss'
import { getWorkerDb, getWorkerSql } from '@/shared/db/client'
import { enqueueTenantOwnerNotificationOnce } from '@/modules/notifications/notification.service'
import {
  TRIAL_FOLLOWUP_FLAG,
  decideFollowupStep,
  followupEventKey,
  followupStepFromEventKey,
  type FollowupDecision,
  type FollowupStep,
} from '@/modules/onboarding/trial-followup'
import type { TemplateName } from '@/modules/notifications/templates'
import { hasOperableDay } from '@/shared/time/operating-day'
import { CRON_WORK_OPTIONS, QUEUE_TRIAL_FOLLOWUP } from '../definitions'
import { logger } from '@/shared/lib/logger'

type CandidateRow = {
  id: string
  name: string
  slug: string
  status: string
  trial_started_at: Date | string
  trial_ends_at: Date | string | null
  opening_hours: unknown
  closes_next_day: boolean
  public_link_shared: boolean
  owner_name: string | null
  courts_count: number
  online_bookings: number
  staff_bookings: number
  sent_keys: string[] | null
  last_sent_at: Date | string | null
}

const TEMPLATE_BY_STEP: Record<FollowupStep, TemplateName> = {
  share_link: 'trial_share_link',
  first_booking: 'trial_first_booking',
  week_one: 'trial_week_one',
}

type OpeningHours = Parameters<typeof hasOperableDay>[0]

/**
 * `opening_hours` es JSONB y acá se lee crudo: si alguna fila vieja lo tiene
 * mal formado, ese complejo cuenta como "sin horarios" en vez de voltear el
 * barrido entero.
 */
function scheduleIsOperable(openingHours: unknown, closesNextDay: boolean): boolean {
  if (!openingHours || typeof openingHours !== 'object') return false
  try {
    return hasOperableDay(openingHours as OpeningHours, closesNextDay)
  } catch {
    return false
  }
}

function contentFor(decision: FollowupDecision, t: CandidateRow): Record<string, unknown> {
  const base = { ownerName: t.owner_name ?? 'Hola', tenantName: t.name, slug: t.slug }
  if (decision.step === 'week_one') {
    return {
      ...base,
      variant: decision.variant,
      staffBookings: t.staff_bookings,
      onlineBookings: t.online_bookings,
    }
  }
  return base
}

/**
 * Seguimiento de la prueba de 30 días
 * (docs/decisions/2026-12-09-seguimiento-de-la-prueba-y-asistente.md).
 *
 * Una vez por día mira qué hizo cada complejo en prueba y, si le toca un
 * mensaje, lo encola. Qué le toca lo decide `decideFollowupStep` (función
 * pura); acá solo se juntan las señales y se escribe.
 *
 * Quiénes entran: complejos `trialing` con `trial_started_at` (migr. 129: los
 * anteriores al seguimiento lo tienen en NULL y quedan afuera) y con el flag
 * `trial_followup` prendido, global o por complejo.
 *
 * Las señales repiten los predicados del checklist de Hoy
 * (`getChecklistState`, `app/(admin)/dashboard/queries.ts`): reserva online =
 * `type = 'spontaneous'` con `created_by_staff IS NULL` (los fijos también
 * nacen con esa columna en NULL). Acá además se exige que la reserva haya
 * quedado en pie, para no festejar una que nunca se pagó.
 *
 * Dos diferencias a propósito con ese checklist, porque acá los números salen
 * escritos en un mail: "turnos cargados" son turnos sueltos del staff y fijos,
 * nunca un bloqueo de cancha ni un partido de torneo; y "tiene canchas" son
 * las que están `online`, que son las que el link muestra.
 *
 * Idempotencia: `enqueueTenantOwnerNotificationOnce` inserta con
 * `event_key = trial:<paso>` y el índice único de `notifications` descarta el
 * duplicado. Dos corridas que se pisan mandan un solo mail.
 *
 * Los mails van solo al dueño (`onlyRole: 'admin'`): hablan de la prueba y del
 * plan, que el encargado no maneja.
 */
export async function runTrialFollowupSweep(now: Date = new Date()): Promise<void> {
  const readSql = getWorkerSql()
  const candidates = await readSql<CandidateRow[]>`
    SELECT t.id,
           t.name,
           t.slug,
           t.status,
           t.trial_started_at,
           t.trial_ends_at,
           t.opening_hours,
           t.closes_next_day,
           -- Comparación de texto y no un cast a boolean: un valor raro en UN
           -- complejo haría fallar la consulta entera, que es de todos.
           COALESCE(t.settings->>'public_link_shared' = 'true', false) AS public_link_shared,
           o.first_name AS owner_name,
           (
             SELECT COUNT(*)::int FROM courts c
             WHERE c.tenant_id = t.id AND c.status = 'online'
           ) AS courts_count,
           (
             SELECT COUNT(*)::int FROM bookings b
             WHERE b.tenant_id = t.id
               AND b.type = 'spontaneous'
               AND b.created_by_staff IS NULL
               AND b.status IN ('confirmed', 'completed', 'no_show')
           ) AS online_bookings,
           (
             SELECT COUNT(*)::int FROM bookings b
             WHERE b.tenant_id = t.id
               AND b.type IN ('spontaneous', 'fixed')
               AND NOT (b.type = 'spontaneous' AND b.created_by_staff IS NULL)
               AND b.status NOT IN ('canceled_refunded', 'canceled_no_refund', 'expired')
           ) AS staff_bookings,
           (
             SELECT array_agg(DISTINCT n.event_key) FROM notifications n
             WHERE n.tenant_id = t.id AND n.event_key LIKE 'trial:%'
           ) AS sent_keys,
           (
             SELECT MAX(n.created_at) FROM notifications n
             WHERE n.tenant_id = t.id AND n.event_key LIKE 'trial:%'
           ) AS last_sent_at
    FROM tenants t
    LEFT JOIN LATERAL (
      SELECT su.first_name
      FROM tenant_staff_members tsm
      JOIN staff_users su ON su.id = tsm.staff_user_id
      WHERE tsm.tenant_id = t.id AND tsm.is_active = true AND tsm.role = 'admin'
      LIMIT 1
    ) o ON TRUE
    WHERE t.status = 'trialing'
      AND t.trial_started_at IS NOT NULL
      AND COALESCE(
        (
          SELECT ff.value FROM feature_flags ff
          WHERE ff.key = ${TRIAL_FOLLOWUP_FLAG}
            AND (ff.tenant_id = t.id OR ff.tenant_id IS NULL)
          ORDER BY ff.tenant_id NULLS LAST
          LIMIT 1
        ),
        false
      ) = true
  `

  if (candidates.length === 0) return

  const db = getWorkerDb()

  for (const t of candidates) {
    const sentSteps = new Set<FollowupStep>()
    for (const key of t.sent_keys ?? []) {
      const step = followupStepFromEventKey(key)
      if (step) sentSteps.add(step)
    }

    const decision = decideFollowupStep(
      {
        status: t.status,
        trialStartedAt: new Date(t.trial_started_at),
        trialEndsAt: t.trial_ends_at ? new Date(t.trial_ends_at) : null,
        hasCourts: t.courts_count > 0,
        hasSchedule: scheduleIsOperable(t.opening_hours, t.closes_next_day),
        publicLinkShared: t.public_link_shared,
        onlineBookings: t.online_bookings,
        staffBookings: t.staff_bookings,
        sentSteps,
        lastSentAt: t.last_sent_at ? new Date(t.last_sent_at) : null,
      },
      now,
    )
    if (!decision) continue

    try {
      const ids = await db.transaction((tx) =>
        enqueueTenantOwnerNotificationOnce(
          {
            tenantId: t.id,
            templateName: TEMPLATE_BY_STEP[decision.step],
            triggerEvent: 'sweep.trial_followup',
            eventKey: followupEventKey(decision.step),
            content: contentFor(decision, t),
          },
          tx,
          { onlyRole: 'admin' },
        ),
      )
      if (ids.length > 0)
        logger.info('queued trial followup', {
          module: 'trial-followup',
          tenantId: t.id,
          step: decision.step,
          recipients: ids.length,
        })
    } catch (err) {
      logger.error('failed trial followup for tenant', {
        module: 'trial-followup',
        tenantId: t.id,
        step: decision.step,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
}

export async function registerTrialFollowupWorker(boss: PgBoss): Promise<void> {
  // 10:00 ART = 13:00 UTC. Después del barrido de fin de prueba (08:00 ART) y
  // lejos del horario silencioso (00 a 08).
  await boss.schedule(QUEUE_TRIAL_FOLLOWUP, '0 13 * * *', {})
  await boss.work(QUEUE_TRIAL_FOLLOWUP, CRON_WORK_OPTIONS, async () => {
    await runTrialFollowupSweep()
  })
  logger.info('registered queue', { module: 'workers', queue: QUEUE_TRIAL_FOLLOWUP })
}
