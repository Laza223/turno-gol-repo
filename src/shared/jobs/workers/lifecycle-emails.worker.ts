import type { PgBoss } from 'pg-boss'
import { getWorkerSql, withTenantContext } from '@/shared/db/client'
import { logger } from '@/shared/lib/logger'
import { formatArtDate } from '@/shared/time/art-date'
import { enqueueTenantOwnerNotification } from '@/modules/notifications/notification.service'
import type { TemplateName } from '@/modules/notifications/templates'
import type { TrialFollowupData } from '@/modules/notifications/templates/trial-followup'
import type { TrialFirstChargeData } from '@/modules/notifications/templates/trial-first-charge'
import type { ExpiredFollowupData } from '@/modules/notifications/templates/expired-followup'
import type { AnnualRenewalData } from '@/modules/notifications/templates/annual-renewal'
import { getBillingGateway } from '@/modules/billing/billing.gateway'
import {
  activityOf,
  loadContactClicksSince,
  loadTenantActivity,
} from '@/modules/billing/lifecycle-activity'
import { MP_MOCK_ENABLED } from '@/modules/payments/mock-mp'
import { CRON_WORK_OPTIONS, QUEUE_LIFECYCLE_EMAILS } from '../definitions'

/**
 * Mails de seguimiento al dueño (decisión del 2026-12-19,
 * docs/producto/plan-y-suscripcion.md). Un barrido diario a las 13:00 UTC
 * (10:00 ART), nunca de madrugada:
 *
 * - Prueba (`trialing`, alta terminada, sin "Activar plan"): P1 fijos (días 2
 *   a 4 desde que terminó el alta), P2 link (días 5 a 7), P3 ayuda (días 12 a 14). Cada uno
 *   solo si sigue faltando lo que lo motiva.
 * - Primer débito (`trialing` con "Activar plan"): faltan 3 días o menos. Lee el
 *   débito en Mercado Pago: autorizado → cuándo sale y cuánto (P6); cualquier
 *   otro estado (a medio hacer, cancelado o pausado) → que lo termine (P6b). Reemplaza los avisos de 7 y 1 día de
 *   `expire-trials`, que hablan de activar.
 * - Plan no activo (`trial_expired`), contado desde el último audit
 *   `tenant.expired`: E1 (días 3 a 6), E2 (días 7 a 13; versión ex cliente si
 *   vino de la mora, nada si vino de una baja voluntaria) y E3 (días 21 a 27,
 *   el último).
 * - Anual: A1, cuando faltan entre 5 y 7 días para la renovación.
 *
 * Ventanas, no "desde el día X": al publicar esto, un complejo que ya pasó una
 * etapa no recibe una tanda de mails atrasados. Cada mail lleva `event_key`:
 * correr el barrido dos veces no duplica. Los de seguimiento (P1 a P3 y E1 a
 * E3) respetan un tope de uno cada 48 h por complejo.
 */

/** Plantillas que cuentan para el tope de 48 h. */
const FOLLOWUP_TEMPLATES = ['trial_followup', 'expired_followup'] as const
const FOLLOWUP_GAP_HOURS = 48

type Owned = { id: string; name: string; owner_name: string | null }

async function send(
  tenantId: string,
  templateName: TemplateName,
  eventKey: string,
  content: Record<string, unknown>,
): Promise<boolean> {
  try {
    const ids = await withTenantContext(tenantId, (tx) =>
      enqueueTenantOwnerNotification(
        {
          tenantId,
          templateName,
          triggerEvent: `sweep.lifecycle.${templateName}`,
          eventKey,
          content,
        },
        tx,
        { onlyRole: 'admin' },
      ),
    )
    return ids.length > 0
  } catch (err) {
    logger.warn('lifecycle mail failed', {
      module: 'lifecycle-emails',
      tenantId,
      templateName,
      error: err instanceof Error ? err.message : String(err),
    })
    return false
  }
}

/** Complejos que ya recibieron un mail de seguimiento en las últimas 48 h. */
async function recentlyFollowedUp(tenantIds: string[]): Promise<Set<string>> {
  if (tenantIds.length === 0) return new Set()
  const sql = getWorkerSql()
  const rows = await sql<{ tenant_id: string }[]>`
    SELECT DISTINCT tenant_id FROM notifications
    WHERE tenant_id = ANY(${tenantIds}::uuid[])
      AND template_name IN ${sql(FOLLOWUP_TEMPLATES)}
      AND queued_at > NOW() - (${FOLLOWUP_GAP_HOURS} || ' hours')::interval
  `
  return new Set(rows.map((r) => r.tenant_id))
}

function within(days: number, from: number, to: number): boolean {
  return days >= from && days < to
}

// ─── Prueba ─────────────────────────────────────────────────────────────────

type TrialRow = Owned & {
  trial_ends_at: Date
  age_days: number
  left_days: number
  mp_subscription_id: string | null
  billing_cycle: string | null
}

async function trialSweep(): Promise<void> {
  const sql = getWorkerSql()
  const rows = await sql<TrialRow[]>`
    SELECT t.id, t.name, o.first_name AS owner_name, t.trial_ends_at,
           -- Desde que terminó el alta, no desde que se creó la fila: un
           -- complejo armado como borrador (o un alta que se terminó días
           -- después) tiene un created_at viejo.
           EXTRACT(EPOCH FROM (NOW() - COALESCE(
             (t.settings->>'onboarding_completed_at')::timestamptz, t.created_at
           ))) / 86400 AS age_days,
           EXTRACT(EPOCH FROM (t.trial_ends_at - NOW())) / 86400 AS left_days,
           ts.mp_subscription_id, ts.billing_cycle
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
      AND COALESCE((t.settings->>'onboarding_completed')::boolean, false) = true
  `
  if (rows.length === 0) return

  const unsubscribed = rows.filter((r) => r.mp_subscription_id === null)
  const activity = await loadTenantActivity(unsubscribed.map((r) => r.id))
  // En serie a propósito: las dos consultas van por `getWorkerSql()`, una
  // conexión compartida que no corre queries en paralelo.
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
  const capped = await recentlyFollowedUp(unsubscribed.map((r) => r.id))

  for (const t of unsubscribed) {
    if (capped.has(t.id)) continue
    const age = Number(t.age_days)
    const a = activityOf(activity, t.id)
    let step: 1 | 2 | 3 | null = null
    if (within(age, 2, 4) && a.staffBookings + a.fijos === 0) step = 1
    else if (within(age, 5, 7) && a.onlineBookings === 0) step = 2
    else if (within(age, 12, 14) && a.recentBookings === 0) step = 3
    if (step === null) continue
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await send(t.id, 'trial_followup', `trial:followup${step}`, {
      ownerName: t.owner_name ?? '',
      tenantName: t.name,
      step,
      daysLeft: Math.max(1, Math.ceil(Number(t.left_days))),
    } satisfies TrialFollowupData)
  }

  // Primer débito: lee Mercado Pago, fuera de toda transacción. En modo mock
  // `getBillingGateway()` pegaría contra MP con el token vacío: no se manda.
  if (MP_MOCK_ENABLED) return
  const subscribed = rows.filter((r) => r.mp_subscription_id !== null && Number(r.left_days) <= 3)
  for (const t of subscribed) {
    let state: Awaited<ReturnType<ReturnType<typeof getBillingGateway>['getSubscriptionState']>>
    try {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      state = await getBillingGateway().getSubscriptionState(t.mp_subscription_id!)
    } catch (err) {
      // Mercado Pago no contestó: se prueba en el barrido de mañana.
      logger.warn('lifecycle first-charge: MP read failed', {
        module: 'lifecycle-emails',
        tenantId: t.id,
        error: err instanceof Error ? err.message : String(err),
      })
      continue
    }
    // Autorizado: P6. Cualquier otra cosa (pendiente, cancelado o pausado en
    // MP, o MP no lo reconoce) es un débito que no va a cobrar: P6b, así nadie
    // llega al vencimiento sin aviso (`expire-trials` ya no le avisa).
    const authorized = state?.status === 'authorized'
    const endsAt = new Date(t.trial_ends_at)
    // La fecha que tiene MP manda: si soporte extendió la prueba después de
    // "Activar plan", el `start_date` del débito no se movió.
    const chargeOn = authorized ? (state?.nextPaymentDate ?? state?.startDate ?? endsAt) : endsAt
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await send(t.id, 'trial_first_charge', `trial:${endsAt.toISOString()}:first_charge`, {
      ownerName: t.owner_name ?? '',
      tenantName: t.name,
      endsOn: formatArtDate(chargeOn),
      authorized,
      amountCents: authorized ? (state?.amountCents ?? null) : null,
      cycle: t.billing_cycle === 'annual' ? 'anual' : 'mensual',
    } satisfies TrialFirstChargeData)
  }
}

// ─── Plan no activo ─────────────────────────────────────────────────────────

type ExpiredRow = Owned & { expired_at: Date; metadata: unknown; age_days: number }

/** `metadata.reason` del audit `tenant.expired`. Tolera el jsonb guardado como string. */
function expiredReason(metadata: unknown): string | null {
  let m = metadata
  if (typeof m === 'string') {
    try {
      m = JSON.parse(m)
    } catch {
      return null
    }
  }
  if (m && typeof m === 'object' && 'reason' in m) {
    const r = (m as { reason: unknown }).reason
    return typeof r === 'string' ? r : null
  }
  return null
}

async function expiredSweep(): Promise<void> {
  const sql = getWorkerSql()
  // Sin audit `tenant.expired` (complejos viejos pasados a mano a este
  // estado) no hay fecha de vencimiento: no reciben nada.
  const rows = await sql<ExpiredRow[]>`
    SELECT t.id, t.name, o.first_name AS owner_name,
           e.created_at AS expired_at, e.metadata,
           EXTRACT(EPOCH FROM (NOW() - e.created_at)) / 86400 AS age_days
    FROM tenants t
    JOIN LATERAL (
      SELECT a.created_at, a.metadata FROM audit_logs a
      WHERE a.tenant_id = t.id AND a.action = 'tenant.expired'
      ORDER BY a.created_at DESC
      LIMIT 1
    ) e ON TRUE
    LEFT JOIN LATERAL (
      SELECT su.first_name
      FROM tenant_staff_members tsm
      JOIN staff_users su ON su.id = tsm.staff_user_id
      WHERE tsm.tenant_id = t.id AND tsm.is_active = true AND tsm.role = 'admin'
      ORDER BY tsm.created_at
      LIMIT 1
    ) o ON TRUE
    WHERE t.status = 'trial_expired'
      AND e.created_at > NOW() - INTERVAL '28 days'
  `
  if (rows.length === 0) return

  const capped = await recentlyFollowedUp(rows.map((r) => r.id))
  const e1 = new Map<string, Date>()
  for (const r of rows) {
    if (within(Number(r.age_days), 3, 6)) e1.set(r.id, new Date(r.expired_at))
  }
  const clicks = await loadContactClicksSince(e1)

  for (const t of rows) {
    if (capped.has(t.id)) continue
    const age = Number(t.age_days)
    const reason = expiredReason(t.metadata)
    let step: 1 | 2 | 3 | null = null
    if (within(age, 3, 6)) step = 1
    else if (within(age, 7, 13) && reason !== 'cancel_period_ended') step = 2
    else if (within(age, 21, 27)) step = 3
    if (step === null) continue
    const expiredAt = new Date(t.expired_at)
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await send(t.id, 'expired_followup', `expired:${expiredAt.toISOString()}:e${step}`, {
      ownerName: t.owner_name ?? '',
      tenantName: t.name,
      step,
      contactClicks: step === 1 ? (clicks.get(t.id) ?? 0) : undefined,
      fromDunning: reason === 'dunning_ended',
    } satisfies ExpiredFollowupData)
  }
}

// ─── Renovación anual ───────────────────────────────────────────────────────

type AnnualRow = Owned & {
  current_period_end: Date
  mp_subscription_id: string
  pending_billed_courts: number | null
}

async function annualSweep(): Promise<void> {
  if (MP_MOCK_ENABLED) return
  const sql = getWorkerSql()
  const rows = await sql<AnnualRow[]>`
    SELECT t.id, t.name, o.first_name AS owner_name,
           ts.current_period_end, ts.mp_subscription_id, ts.pending_billed_courts
    FROM tenant_subscriptions ts
    JOIN tenants t ON t.id = ts.tenant_id
    LEFT JOIN LATERAL (
      SELECT su.first_name
      FROM tenant_staff_members tsm
      JOIN staff_users su ON su.id = tsm.staff_user_id
      WHERE tsm.tenant_id = t.id AND tsm.is_active = true AND tsm.role = 'admin'
      ORDER BY tsm.created_at
      LIMIT 1
    ) o ON TRUE
    WHERE ts.status = 'active'
      AND t.status = 'active'
      AND ts.billing_cycle = 'annual'
      AND ts.mp_subscription_id IS NOT NULL
      -- Dos días de ventana con un cron diario: si un día no corre, sale al
      -- siguiente. El event_key evita el repetido.
      AND ts.current_period_end > NOW() + INTERVAL '5 days'
      AND ts.current_period_end <= NOW() + INTERVAL '7 days'
  `
  for (const t of rows) {
    let state
    try {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      state = await getBillingGateway().getSubscriptionState(t.mp_subscription_id)
    } catch (err) {
      logger.warn('lifecycle annual: MP read failed', {
        module: 'lifecycle-emails',
        tenantId: t.id,
        error: err instanceof Error ? err.message : String(err),
      })
      continue
    }
    // Débito no autorizado: no hay renovación que avisar.
    if (!state || state.status !== 'authorized') continue
    const periodEnd = new Date(t.current_period_end)
    // Con un cambio de canchas agendado, el monto cambia ese mismo día: no se
    // promete un número que no va a ser.
    const amountCents = t.pending_billed_courts === null ? (state.amountCents ?? null) : null
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await send(t.id, 'annual_renewal', `annual:${periodEnd.toISOString()}`, {
      ownerName: t.owner_name ?? '',
      tenantName: t.name,
      renewsOn: formatArtDate(state.nextPaymentDate ?? periodEnd),
      amountCents,
    } satisfies AnnualRenewalData)
  }
}

export async function runLifecycleEmails(): Promise<void> {
  // Cada barrido por separado: si uno falla, los otros salen igual.
  for (const [name, sweep] of [
    ['trial', trialSweep],
    ['expired', expiredSweep],
    ['annual', annualSweep],
  ] as const) {
    try {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await sweep()
    } catch (err) {
      logger.error('lifecycle sweep failed', {
        module: 'lifecycle-emails',
        sweep: name,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
}

export async function registerLifecycleEmailsWorker(boss: PgBoss): Promise<void> {
  // 13:00 UTC = 10:00 ART: los de seguimiento nunca salen de madrugada.
  await boss.schedule(QUEUE_LIFECYCLE_EMAILS, '0 13 * * *', {})
  await boss.work(QUEUE_LIFECYCLE_EMAILS, CRON_WORK_OPTIONS, async () => {
    await runLifecycleEmails()
  })
  logger.info('registered queue', { module: 'workers', queue: QUEUE_LIFECYCLE_EMAILS })
}
