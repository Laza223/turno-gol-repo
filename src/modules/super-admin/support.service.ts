import { sql } from 'drizzle-orm'
import { getDb, withDisposableWorkerDb, withTenantContext, type DbTx } from '@/shared/db/client'
import { insertAuditLog } from '@/shared/db/audit'
import {
  transitionActiveToPastDue,
  transitionBlockedToChurned,
  transitionPastDueToSuspended,
  transitionToExpired,
  transitionToActiveFromAny,
  transitionTrialingToActive,
} from '@/modules/billing/lifecycle.service'
import {
  billingReason,
  cancel as billingCancel,
  assertCatalogCourtCount,
  pricingParamsOf,
  loadActivePlan,
  loadSubForUpdate as loadBillingSubForUpdate,
  loadSubscriptionPlan,
  plusCentsOf,
  subscriptionAmount,
} from '@/modules/billing/billing.service'
import { getBotFlagOn } from '@/modules/billing/plus.service'
import { COURT_COUNT_PRICE_SLUG, COURT_COUNT_QUOTE_PREFIX } from '@/modules/billing/pricing'
import {
  DowngradeBlockedError,
  InvalidTransitionError,
  SubscriptionNotFoundError,
} from '@/modules/billing/billing.errors'
import type { PaymentGateway } from '@/modules/payments/mp-gateway'
import { updateTenantSettings } from '@/modules/tenants/tenant.service'
import { isExpiredStatus } from '@/modules/tenants/tenant.lifecycle'
import type { TenantSettings, UpdateTenantSettingsInput } from '@/modules/tenants/tenant.types'
import type { BillingCycle, TenantStatus } from '@/modules/billing/billing.types'

/**
 * Acciones de soporte del SuperAdmin (spec §5).
 *
 * Wrappers finos: cada función reusa los servicios existentes (lifecycle FSM,
 * billing, tenant.service) y agrega SOLO la lógica de soporte + el audit log
 * `support.*` (spec §8) con `actor_id` = uuid del system admin (NO el
 * sentinel) y `actor_type = 'system'`. La autorización (guard + rate limit)
 * vive en las Server Actions, no acá.
 */

// ─── Errores propios ─────────────────────────────────────────────────────────

export class TenantNotFoundError extends Error {
  readonly code = 'TENANT_NOT_FOUND'
  constructor(public readonly tenantId: string) {
    super(`Tenant ${tenantId} not found`)
    this.name = 'TenantNotFoundError'
  }
}

export class TrialNotActiveError extends Error {
  readonly code = 'TRIAL_NOT_ACTIVE'
  constructor(
    public readonly tenantId: string,
    public readonly status: string,
  ) {
    super(`Tenant ${tenantId} is '${status}', not trialing or trial_expired — cannot extend trial`)
    this.name = 'TrialNotActiveError'
  }
}

export class PlanAlreadyAssignedError extends Error {
  readonly code = 'PLAN_ALREADY_ASSIGNED'
  constructor(public readonly tenantId: string) {
    super(`Tenant ${tenantId} already has that plan`)
    this.name = 'PlanAlreadyAssignedError'
  }
}

// ─── FSM: transiciones forzables ─────────────────────────────────────────────

/**
 * Destinos válidos por estado actual, DERIVADOS de las funciones reales de
 * `lifecycle.service.ts` (no reimplementa el FSM — cada par mapea 1:1 a una
 * transición existente, que sigue siendo la que valida en el WHERE):
 *
 *   trialing → active     transitionTrialingToActive
 *   active   → past_due   transitionActiveToPastDue
 *   past_due → active     transitionToActiveFromAny
 *   past_due → suspended  transitionPastDueToSuspended (gate: dunning ≥ 7d)
 *   suspended→ active     transitionToActiveFromAny
 *   suspended→ trial_expired transitionToExpired 'dunning_ended' (gate: dunning ≥ 14d)
 *   blocked  → active     transitionToActiveFromAny
 *   blocked  → churned    transitionBlockedToChurned (gate: dunning ≥ 90d)
 *   canceled → active     transitionToActiveFromAny
 *   canceled → trial_expired transitionToExpired 'cancel_period_ended' (gate: period_end vencido)
 *   trial_expired → active   transitionToActiveFromAny (`free`, el alias viejo, igual)
 *   churned  → active     transitionToActiveFromAny
 *
 * `canceled` como DESTINO se maneja con `cancelSubscriptionForSupport` (además
 * cancela el preapproval MP), no desde acá. Los gates temporales del FSM se
 * respetan: si no se cumplen, la transición tira InvalidTransitionError.
 *
 * `deleted` NO es forzable desde acá (decisión de producto): forzar 'deleted'
 * marcaba el status sin borrar filas hijas ni cancelar el preapproval MP,
 * dejando al tenant con datos + suscripción MP vivos para siempre (sobre-
 * retención Ley 25.326 + huérfano en MP), porque el sweep de retención excluye
 * `status='deleted'` de sus targets. El borrado real (wipe completo + cancel
 * MP) es responsabilidad EXCLUSIVA del cron de retención
 * (`data-retention-cleanup.worker.ts`), que dispara sobre `scheduled_deletion_at`
 * vencido — nunca manual.
 */
export const FORCEABLE_TRANSITIONS: Record<TenantStatus, readonly TenantStatus[]> = {
  trialing: ['active'],
  active: ['past_due'],
  past_due: ['active', 'suspended'],
  suspended: ['active', 'trial_expired'],
  blocked: ['active', 'churned'],
  canceled: ['active', 'trial_expired'],
  churned: ['active'],
  deleted: [],
  trial_expired: ['active'],
  // Alias viejo de `trial_expired`: se borra con el PR que migra las filas.
  free: ['active'],
  // Un borrador sale de `draft` solo cuando el dueño lo reclama (entrega), nunca forzado.
  draft: [],
}

/** Estados desde los que `reactivateTenant` (transitionToActiveFromAny) aplica. */
export const REACTIVATABLE_STATUSES: readonly TenantStatus[] = [
  'canceled',
  'churned',
  'blocked',
  'past_due',
  'suspended',
  'trial_expired',
  'free',
]

// ─── Helpers internos ────────────────────────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * DAY_MS)
}

function toDate(v: Date | string): Date {
  return v instanceof Date ? v : new Date(v)
}

type TenantRowLite = {
  status: TenantStatus
  name: string
  trial_ends_at: Date | string | null
}

async function loadTenantForUpdate(tx: DbTx, tenantId: string): Promise<TenantRowLite> {
  const rows = await tx.execute(sql`
    SELECT status, name, trial_ends_at
    FROM tenants
    WHERE id = ${tenantId}
    FOR UPDATE
  `)
  const row = (rows as unknown as TenantRowLite[])[0]
  if (!row) throw new TenantNotFoundError(tenantId)
  return row
}

type SubRowLite = {
  status: string
  plan_id: string
  billing_cycle: BillingCycle
  billed_courts: number
  mp_subscription_id: string | null
  plus_enabled: boolean
  plus_price_per_court_cents: number | null
}

async function loadSubForUpdate(tx: DbTx, tenantId: string): Promise<SubRowLite | null> {
  const rows = await tx.execute(sql`
    SELECT status, plan_id, billing_cycle, billed_courts, mp_subscription_id,
           plus_enabled, plus_price_per_court_cents
    FROM tenant_subscriptions
    WHERE tenant_id = ${tenantId}
    FOR UPDATE
  `)
  return (rows as unknown as SubRowLite[])[0] ?? null
}

function supportAudit(
  tx: DbTx,
  systemAdminId: string,
  tenantId: string,
  action: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  return insertAuditLog(tx, {
    tenantId,
    actorId: systemAdminId,
    actorType: 'system',
    action,
    resourceType: 'tenant',
    resourceId: tenantId,
    metadata,
  })
}

/** Ventana de período para forzar 'active' sin pago: ahora → +30d/+365d. */
function forcedPeriodWindow(cycle: BillingCycle, now: Date): { start: Date; end: Date } {
  return { start: now, end: addDays(now, cycle === 'annual' ? 365 : 30) }
}

// ─── Extender trial (único servicio nuevo de F1, spec §5) ────────────────────

/**
 * Mueve `tenants.trial_ends_at` a max(now, fin actual) + days. Aplica a
 * tenants `trialing` y, desde soporte, a `trial_expired` (vuelve a `trialing`).
 * Update + audit corren en la MISMA transacción (atómico): `tenants` es tabla
 * global (sin RLS) así que el UPDATE funciona igual dentro del contexto de
 * tenant, y `audit_logs` (RLS) necesita ese contexto para el INSERT.
 */
export async function extendTrial(
  tenantId: string,
  days: number,
  systemAdminId: string,
  now: Date = new Date(),
): Promise<{ trialEndsAt: Date }> {
  return withTenantContext(tenantId, async (tx) => {
    // Orden A de locks: tenant_subscriptions ANTES que tenants. Un complejo vencido
    // vuelve a `trialing` con la fecha nueva (soporte le da otra prueba).
    const sub = await loadSubForUpdate(tx, tenantId)
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const current = await loadTenantForUpdate(tx, tenantId)
    const rearmed = isExpiredStatus(current.status)
    if (rearmed) await rearmExpiredTrial(tx, tenantId, sub !== null)
    const { before, after } = await extendTrialInTx(tx, tenantId, days, now)

    await supportAudit(tx, systemAdminId, tenantId, 'support.tenant.trial_extended', {
      days,
      rearmedFromExpired: rearmed,
      before: { trialEndsAt: before?.toISOString() ?? null },
      after: { trialEndsAt: after.toISOString() },
    })

    return { trialEndsAt: after }
  })
}

/**
 * `trial_expired` (o su alias `free`) → `trialing`: soporte le da otra prueba al
 * complejo vencido. Resetea los avisos de fin de prueba para que se vuelvan a
 * mandar. La fecha nueva la pone `extendTrialInTx` en la misma transacción.
 */
async function rearmExpiredTrial(tx: DbTx, tenantId: string, hasSub: boolean): Promise<void> {
  if (hasSub) {
    await tx.execute(sql`
      UPDATE tenant_subscriptions
      SET status = 'trialing'::subscription_status, updated_at = NOW()
      WHERE tenant_id = ${tenantId} AND status IN ('trial_expired', 'free')
    `)
  }
  await tx.execute(sql`
    UPDATE tenants
    SET status = 'trialing'::tenant_status,
        trial_warning_days_sent = NULL,
        updated_at = NOW()
    WHERE id = ${tenantId} AND status IN ('trial_expired', 'free')
  `)
}

/**
 * El cuerpo de `extendTrial` sin transacción propia ni audit, para quien ya
 * tiene la fila lockeada en su tx y deja su propio rastro (el premio de
 * referidos, `referral-reward.service.ts`). Lockea `tenants`: el caller que
 * también toque `tenant_subscriptions` la lockea ANTES (Orden A).
 */
export async function extendTrialInTx(
  tx: DbTx,
  tenantId: string,
  days: number,
  now: Date = new Date(),
): Promise<{ before: Date | null; after: Date }> {
  const tenant = await loadTenantForUpdate(tx, tenantId)
  if (tenant.status !== 'trialing') {
    throw new TrialNotActiveError(tenantId, tenant.status)
  }

  const before = tenant.trial_ends_at ? toDate(tenant.trial_ends_at) : null
  const currentEnd = before ?? now
  const base = currentEnd > now ? currentEnd : now
  const after = addDays(base, days)

  await tx.execute(sql`
    UPDATE tenants
    SET trial_ends_at = ${after.toISOString()}::timestamptz, updated_at = NOW()
    WHERE id = ${tenantId}
  `)

  return { before, after }
}

// ─── Forzar transición de estado (reusa el FSM de lifecycle.service) ─────────

export async function forceTenantStatus(
  tenantId: string,
  targetStatus: TenantStatus,
  systemAdminId: string,
  now: Date = new Date(),
): Promise<{ from: TenantStatus; to: TenantStatus }> {
  return withTenantContext(tenantId, async (tx) => {
    // Orden A de locks: tenant_subscriptions ANTES que tenants (ver Fase 0).
    const sub = await loadSubForUpdate(tx, tenantId)
    const tenant = await loadTenantForUpdate(tx, tenantId)
    const from = tenant.status

    if (!FORCEABLE_TRANSITIONS[from].includes(targetStatus)) {
      throw new InvalidTransitionError(tenantId, from, targetStatus)
    }

    switch (targetStatus) {
      case 'active': {
        if (!sub) throw new SubscriptionNotFoundError(tenantId)
        const { start, end } = forcedPeriodWindow(sub.billing_cycle, now)
        if (from === 'trialing') {
          await transitionTrialingToActive(tenantId, start, end, tx)
        } else {
          await transitionToActiveFromAny(tenantId, start, end, tx)
        }
        break
      }
      case 'past_due':
        await transitionActiveToPastDue(tenantId, now, tx)
        break
      case 'suspended':
        await transitionPastDueToSuspended(tenantId, tx)
        break
      case 'trial_expired':
        await transitionToExpired(
          tenantId,
          from === 'canceled' ? 'cancel_period_ended' : 'dunning_ended',
          tx,
        )
        break
      case 'churned':
        await transitionBlockedToChurned(tenantId, tx)
        break
      default:
        throw new InvalidTransitionError(tenantId, from, targetStatus)
    }

    await supportAudit(tx, systemAdminId, tenantId, 'support.tenant.status_forced', {
      before: { status: from },
      after: { status: targetStatus },
    })

    return { from, to: targetStatus }
  })
}

// ─── Reactivar (transitionToActiveFromAny, spec §5) ──────────────────────────

export async function reactivateTenant(
  tenantId: string,
  systemAdminId: string,
  now: Date = new Date(),
): Promise<{ from: TenantStatus }> {
  return withTenantContext(tenantId, async (tx) => {
    // Orden A de locks: tenant_subscriptions ANTES que tenants (ver Fase 0).
    const sub = await loadSubForUpdate(tx, tenantId)
    const tenant = await loadTenantForUpdate(tx, tenantId)
    if (!sub) throw new SubscriptionNotFoundError(tenantId)

    const { start, end } = forcedPeriodWindow(sub.billing_cycle, now)
    await transitionToActiveFromAny(tenantId, start, end, tx)

    await supportAudit(tx, systemAdminId, tenantId, 'support.tenant.status_forced', {
      reason: 'reactivated_by_support',
      before: { status: tenant.status },
      after: { status: 'active' },
    })

    return { from: tenant.status }
  })
}

// ─── Cambiar plan sin cobro ──────────────────────────────────────────────────

/**
 * Corrige, desde soporte, por cuántas canchas se le factura a un complejo.
 * Aplica YA y sin cobrar nada.
 *
 * No reusa `billing.changeBilledCourts` a propósito: ese camino agenda el
 * cambio para el próximo ciclo (decisión 2026-09-17, P4) porque es el dueño el
 * que lo pide. Acá es soporte arreglando un número mal cargado, y esperar un
 * mes a que se corrija sería absurdo. El efecto final es el mismo UPDATE más
 * el ajuste del monto en MercadoPago.
 *
 * Antes de la migr. 090/091 esto elegía un plan del catálogo; con precio por
 * cancha el catálogo tiene una sola fila y lo único que se corrige es la
 * cantidad.
 */
export async function changeBilledCourtsForSupport(
  tenantId: string,
  targetBilledCourts: number,
  systemAdminId: string,
  gateway: PaymentGateway,
): Promise<{ fromBilledCourts: number; toBilledCourts: number }> {
  return withTenantContext(tenantId, async (tx) => {
    const sub = await loadSubForUpdate(tx, tenantId)
    if (!sub) throw new SubscriptionNotFoundError(tenantId)
    if (sub.billed_courts === targetBilledCourts) throw new PlanAlreadyAssignedError(tenantId)

    const assigned = await loadSubscriptionPlan(sub.plan_id, tx)
    const archived =
      assigned.slug === 'predio' || assigned.slug === 'complejo' || assigned.slug === 'estadio'
    const currentCatalog = archived ? await loadActivePlan(tx) : assigned
    const plan =
      archived && pricingParamsOf(currentCatalog).byCourtCount ? assigned : currentCatalog
    assertCatalogCourtCount(plan, targetBilledCourts)

    // Mismo invariante que `billing.changeBilledCourts`: no se puede facturar
    // por menos canchas de las que el complejo tiene prendidas.
    const courtRows = await tx.execute(sql`
      SELECT COUNT(*)::int AS n
      FROM courts
      WHERE tenant_id = ${tenantId} AND status = 'online'
    `)
    const courtCount = (courtRows as unknown as Array<{ n: number }>)[0]!.n
    if (targetBilledCourts < courtCount) {
      throw new DowngradeBlockedError(tenantId, courtCount, targetBilledCourts)
    }

    await tx.execute(sql`
      UPDATE tenant_subscriptions
      SET billed_courts = ${targetBilledCourts},
          plan_id = ${plan.id},
          pending_plan_change = NULL,
          pending_billed_courts = NULL,
          pending_change_at = NULL,
          updated_at = NOW()
      WHERE tenant_id = ${tenantId}
    `)

    // Dentro de la tx (mismo patrón que billing.service): si MP falla, el
    // cambio rollbackea junto con el audit.
    if (sub.mp_subscription_id) {
      // Plus sale de la fila lockeada: corregir las canchas no puede sacarle
      // (ni ponerle) Plus al debito. El `reason` es el mismo texto que ve el
      // pagador y que compara el reuso de checkout pendiente.
      const plusCents = plusCentsOf(sub)
      const newAmount = subscriptionAmount(plan, targetBilledCourts, sub.billing_cycle, plusCents)
      await gateway.updatePreapprovalAmount(sub.mp_subscription_id, newAmount, {
        reason: billingReason(targetBilledCourts, sub.billing_cycle, plusCents),
      })
    }

    await supportAudit(tx, systemAdminId, tenantId, 'support.tenant.plan_changed', {
      before: { billedCourts: sub.billed_courts },
      after: { billedCourts: targetBilledCourts },
      mpAmountUpdated: sub.mp_subscription_id !== null,
    })

    return { fromBilledCourts: sub.billed_courts, toBilledCourts: targetBilledCourts }
  })
}

export async function applyCurrentCatalogPrice(
  tenantId: string,
  systemAdminId: string,
  expectedAmountCents: number,
  gateway: PaymentGateway,
  now = new Date(),
): Promise<string | null> {
  const botOn = await getBotFlagOn(tenantId)
  return withTenantContext(tenantId, async (tx) => {
    const sub = await loadBillingSubForUpdate(tenantId, tx)
    if (!sub) throw new SubscriptionNotFoundError(tenantId)
    const target = await loadActivePlan(tx)
    if (target.slug !== COURT_COUNT_PRICE_SLUG)
      return 'El catálogo nuevo todavía no está publicado.'
    // Estar ya en el catálogo no garantiza que Mercado Pago cobre la lista de
    // hoy: si cambió un precio del catálogo (el bot, el 2026-11-27), el mandato
    // sigue con el monto anterior hasta que se corrija desde acá.
    const onTargetPlan = sub.plan_id === target.id
    if (sub.status !== 'active' && sub.status !== 'trialing') {
      return 'El complejo tiene que estar activo o en prueba.'
    }
    if (
      sub.pending_billed_courts !== null ||
      sub.plus_prorate_cents !== null ||
      sub.plus_access_until
    ) {
      return 'Primero resolvé los cambios pendientes de canchas o del Asistente.'
    }
    const rows = await tx.execute(sql`
      SELECT COUNT(*)::int AS n
      FROM courts
      WHERE tenant_id = ${tenantId} AND status = 'online'
    `)
    const onlineCourts = (rows as unknown as { n: number }[])[0]!.n
    if (onlineCourts > sub.billed_courts) {
      return 'Revisá las canchas activas y facturadas antes de cambiar el importe.'
    }
    const includePlus = sub.plus_enabled || botOn
    const nextPlus = plusCentsOf({
      plus_enabled: includePlus,
      plus_price_per_court_cents: null,
    })
    const nextAmount = subscriptionAmount(target, sub.billed_courts, sub.billing_cycle, nextPlus)
    if (nextAmount !== expectedAmountCents) {
      return 'El importe cambió. Volvé a abrir la suscripción antes de confirmar.'
    }
    const current = await loadSubscriptionPlan(sub.plan_id, tx)
    const currentAmount = subscriptionAmount(
      current,
      sub.billed_courts,
      sub.billing_cycle,
      plusCentsOf(sub),
    )
    const mpId = sub.mp_subscription_id
    if (sub.status === 'active' && !mpId) {
      return 'La suscripción activa necesita un mandato de Mercado Pago para cambiar el próximo débito.'
    }
    const remote = mpId ? await gateway.getSubscriptionState(mpId) : null
    if (
      mpId &&
      (!remote ||
        remote.preapprovalId !== mpId ||
        remote.externalReference !== tenantId ||
        remote.status !== 'authorized' ||
        remote.frequency !== (sub.billing_cycle === 'annual' ? 12 : 1) ||
        remote.frequencyType !== 'months' ||
        !remote.nextPaymentDate ||
        remote.nextPaymentDate <= now ||
        // Con el catálogo ya asignado, el monto viejo del mandato no se puede
        // recalcular desde acá: el que confirma ve el importe nuevo.
        (!onTargetPlan &&
          remote.amountCents !== currentAmount &&
          remote.amountCents !== nextAmount))
    ) {
      return 'Revisá en Mercado Pago el mandato, su importe y la fecha del próximo débito.'
    }

    const alreadyApplied =
      onTargetPlan &&
      sub.plus_enabled === includePlus &&
      sub.plus_price_per_court_cents === null &&
      (!mpId || remote?.amountCents === nextAmount)
    if (alreadyApplied) return null

    await tx.execute(sql`
      UPDATE tenant_subscriptions
      SET plan_id = ${target.id}, plus_enabled = ${includePlus},
          plus_price_per_court_cents = NULL, updated_at = NOW()
      WHERE tenant_id = ${tenantId}
    `)
    await supportAudit(tx, systemAdminId, tenantId, 'support.tenant.catalog_price_applied', {
      previousPlanId: current.id,
      nextPlanId: target.id,
      previousAmountCents: currentAmount,
      nextAmountCents: nextAmount,
      previousRemoteAmountCents: remote?.amountCents ?? null,
      includesPlus: includePlus,
      nextPaymentDate: remote?.nextPaymentDate?.toISOString() ?? null,
    })
    // El PUT reemplaza el monto recurrente. Si hubo rollback después del PUT,
    // la relectura del mismo mandato acepta el importe nuevo y permite converger.
    if (mpId && remote?.amountCents !== nextAmount) {
      await gateway.updatePreapprovalAmount(mpId, nextAmount, {
        reason: billingReason(sub.billed_courts, sub.billing_cycle, nextPlus),
      })
    }
    return null
  })
}

/** Guarda el presupuesto acordado antes de que el dueño abra el checkout. */
export async function saveLargeComplexQuote(
  tenantId: string,
  monthlyCents: number,
  systemAdminId: string,
): Promise<string | null> {
  // El rol web tiene catálogo de solo lectura. El alta de este precio
  // privado se limita a la acción de superadmin y queda en el audit del tenant.
  return withDisposableWorkerDb(10_000, (db) =>
    db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`)
      const sub = await loadBillingSubForUpdate(tenantId, tx)
      if (!sub) throw new SubscriptionNotFoundError(tenantId)
      if (
        (sub.status !== 'trialing' && sub.status !== 'free' && sub.status !== 'trial_expired') ||
        sub.mp_subscription_id ||
        sub.plus_enabled ||
        sub.plus_prorate_cents !== null ||
        sub.pending_billed_courts !== null
      ) {
        return 'La cotización requiere un complejo en prueba o con el plan no activo, sin mandato ni cambios pendientes.'
      }
      const plan = await loadActivePlan(tx)
      if (plan.slug !== COURT_COUNT_PRICE_SLUG)
        return 'El catálogo nuevo todavía no está publicado.'
      const counts = await tx.execute(sql`
      SELECT COUNT(*)::int AS n FROM courts
      WHERE tenant_id = ${tenantId} AND status = 'online'
    `)
      const courts = (counts as unknown as { n: number }[])[0]!.n
      if (courts < 8) return 'Esta cotización corresponde a complejos con 8 canchas activas o más.'

      const slug = `${COURT_COUNT_QUOTE_PREFIX}${courts}-${crypto.randomUUID()}`
      const rows = await tx.execute(sql`
      INSERT INTO plans (
        slug, name, features, price_monthly, price_annual,
        price_first_court_cents, price_extra_court_cents, annual_discount_bps, is_active
      )
      SELECT ${slug}, name, features, ${monthlyCents},
             ROUND(${monthlyCents}::numeric * (10000 - annual_discount_bps) / 10000),
             ${monthlyCents}, 0, annual_discount_bps, false
      FROM plans WHERE id = ${plan.id}
      RETURNING id
    `)
      const quotedPlanId = (rows as unknown as { id: string }[])[0]!.id
      await tx.execute(sql`
      UPDATE tenant_subscriptions
      SET plan_id = ${quotedPlanId}, billed_courts = ${courts}, updated_at = NOW()
      WHERE tenant_id = ${tenantId}
    `)
      await supportAudit(tx, systemAdminId, tenantId, 'support.tenant.catalog_quote_recorded', {
        previousPlanId: sub.plan_id,
        quotedPlanId,
        courts,
        monthlyCents,
      })
      return null
    }),
  )
}

// ─── Cancelar suscripción (reusa billing.cancel) ─────────────────────────────

export async function cancelSubscriptionForSupport(
  tenantId: string,
  reason: string,
  systemAdminId: string,
  gateway: PaymentGateway,
): Promise<{ accessUntil: Date }> {
  return withTenantContext(tenantId, async (tx) => {
    // Orden A de locks: tenant_subscriptions ANTES que tenants (ver Fase 0).
    // El resultado no se usa acá — billingCancel vuelve a leer/lockear la
    // fila internamente; el único propósito es adquirir el lock primero.
    await loadSubForUpdate(tx, tenantId)
    const tenant = await loadTenantForUpdate(tx, tenantId)

    // billing.cancel cancela el preapproval MP, corre transitionToCanceled
    // (que valida el FSM) y encola la notificación al dueño.
    const result = await billingCancel(tenantId, reason, gateway, tx)

    await supportAudit(tx, systemAdminId, tenantId, 'support.tenant.status_forced', {
      reason,
      before: { status: tenant.status },
      // Con la prueba ya vencida, `billingCancel` lo deja en plan no activo.
      after: { status: (await loadTenantForUpdate(tx, tenantId)).status },
    })

    return result
  })
}

// ─── Editar settings whitelisteados (reusa updateTenantSettings) ─────────────

export async function updateTenantSettingsForSupport(
  tenantId: string,
  patch: UpdateTenantSettingsInput,
  systemAdminId: string,
): Promise<void> {
  const db = getDb()
  const rows = await db.execute(sql`
    SELECT settings FROM tenants WHERE id = ${tenantId} LIMIT 1
  `)
  const existing = (rows as unknown as Array<{ settings: TenantSettings }>)[0]
  if (!existing) throw new TenantNotFoundError(tenantId)

  const keys = Object.keys(patch) as Array<keyof UpdateTenantSettingsInput>
  const before = Object.fromEntries(keys.map((k) => [k, existing.settings[k] ?? null]))
  const after = Object.fromEntries(keys.map((k) => [k, patch[k] ?? null]))

  // Reusa el servicio existente (lee-mergea-escribe con getDb). NO atómico con
  // el audit de abajo: updateTenantSettings no acepta tx; en el peor caso (crash
  // entre ambas) quedan settings aplicados sin fila de audit. Aceptado para F1.
  await updateTenantSettings(tenantId, patch)

  await withTenantContext(tenantId, async (tx) => {
    await supportAudit(tx, systemAdminId, tenantId, 'support.tenant.settings_updated', {
      before,
      after,
    })
  })
}

/**
 * "Ocultar del buscador" / "Volver a mostrar" (`tenants.marketplace_visible`). Oculto: sale de la
 * búsqueda, las localidades, el sitemap y RIVAL; la ficha sigue abriendo por link, con noindex. Es
 * una columna y no una clave de `settings`: guardar Configuración no la toca y el complejo no tiene
 * cómo cambiarla. El cambio y su audit van en la misma transacción.
 */
export async function updateTenantMarketplaceVisibility(
  tenantId: string,
  visible: boolean,
  systemAdminId: string,
): Promise<{ slug: string }> {
  return withTenantContext(tenantId, async (tx) => {
    const rows = await tx.execute<{ slug: string }>(sql`
      UPDATE tenants
      SET marketplace_visible = ${visible}, updated_at = now()
      WHERE id = ${tenantId}
      RETURNING slug
    `)
    const updated = rows[0]
    if (!updated) throw new TenantNotFoundError(tenantId)

    await supportAudit(
      tx,
      systemAdminId,
      tenantId,
      'support.tenant.marketplace_visibility_updated',
      { visible },
    )
    return { slug: updated.slug }
  })
}
