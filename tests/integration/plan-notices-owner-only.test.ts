import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays } from 'date-fns'
import type { Sql } from 'postgres'
import { closeSql, getSql, withTenantContext } from '@/shared/db/client'
import { MockGateway } from '@/modules/payments/mp-gateway.mock'
import { setBillingGateway } from '@/modules/billing/billing.gateway'
import { cancel as billingCancel } from '@/modules/billing/billing.service'
import { onPaymentApproved, onPaymentRejected } from '@/modules/billing/dunning.service'
import { enqueueTenantOwnerNotification } from '@/modules/notifications/notification.service'
import { logger } from '@/shared/lib/logger'
import { runDunningSweep } from '@/shared/jobs/workers/dunning-retry.worker'
import { runExpireTrials } from '@/shared/jobs/workers/expire-trials.worker'
import { runOnboardingAbandonmentSweep } from '@/shared/jobs/workers/onboarding-abandonment.worker'
import {
  cleanupAll,
  createTestStaffUser,
  createTestTenant,
  ensureRoles,
  linkStaffToTenant,
} from '../helpers/tenant'

/**
 * Plan y plata, solo al dueño (decisión del 2026-12-15).
 *
 * Los mails de prueba, alta sin terminar, suscripción y mora le llegan al rol
 * `admin` y no al encargado, que no entra a Ajustes ni a la facturación y no
 * puede hacer nada con ellos. Se prueba contra DB real, por familia, con un
 * complejo que tiene DOS personas activas: si el filtro por rol se cae, el
 * encargado aparece entre los destinatarios y el test se pone rojo (el control
 * de más abajo muestra que sin filtro los dos reciben).
 *
 * El encargado se carga ANTES que el dueño a propósito: el saludo ("Hola
 * Marcos") salía de "cualquier staff activo" y, sin orden, devolvía a quien
 * primero estuviera en la tabla. Cada caso comprueba también que el nombre del
 * mail sea el del dueño.
 */

const OWNER_NAME = 'Dueña'
const MANAGER_NAME = 'Encargado'

let planId: string
let gateway: MockGateway

type Seeded = { tenantId: string; adminId: string; managerId: string }

async function loadActivePlanId(sql: Sql): Promise<string> {
  const rows = await sql<{ id: string }[]>`
    SELECT id FROM plans WHERE is_active = true ORDER BY sort_order LIMIT 1
  `
  const id = rows[0]?.id
  if (!id) throw new Error('no hay plan activo')
  return id
}

type SeedOpts = {
  /** Estado del complejo y de su suscripción. Sin esto, queda el del alta. */
  status?: string
  /** SQL relativo a NOW() en la base, como `'8 days'`. Marca el inicio de la mora. */
  dunningStartedAgo?: string
  /** SQL relativo a NOW() en la base. Negativo = ya venció. */
  periodEndIn?: string
  mpSubscriptionId?: string | null
  trialEndsIn?: string
  onboardingCompleted?: boolean
  createdHoursAgo?: number
  withManager?: boolean
}

/** Complejo con encargado y dueño activos (en ese orden) y, si se pide, suscripción. */
async function seed(sql: Sql, opts: SeedOpts = {}): Promise<Seeded> {
  const tenant = await createTestTenant(sql, { onboardingCompleted: opts.onboardingCompleted })
  const manager = await createTestStaffUser(sql)
  const admin = await createTestStaffUser(sql)
  await sql`UPDATE staff_users SET first_name = ${MANAGER_NAME} WHERE id = ${manager.id}`
  await sql`UPDATE staff_users SET first_name = ${OWNER_NAME} WHERE id = ${admin.id}`
  if (opts.withManager !== false) await linkStaffToTenant(sql, tenant.id, manager.id, 'manager')
  await linkStaffToTenant(sql, tenant.id, admin.id, 'admin')

  if (opts.createdHoursAgo !== undefined) {
    await sql`
      UPDATE tenants SET created_at = NOW() - (${opts.createdHoursAgo} || ' hours')::interval
      WHERE id = ${tenant.id}
    `
  }
  if (opts.status) {
    const mpId =
      opts.mpSubscriptionId === undefined ? `mp-preapp-${tenant.id}` : opts.mpSubscriptionId
    await sql`
      INSERT INTO tenant_subscriptions (
        tenant_id, plan_id, billing_cycle, billed_courts, status,
        current_period_start, current_period_end, mp_subscription_id,
        dunning_started_at
      ) VALUES (
        ${tenant.id}, ${planId}, 'monthly'::billing_cycle, 5, ${opts.status}::subscription_status,
        NOW() - INTERVAL '25 days', NOW() + (${opts.periodEndIn ?? '5 days'})::interval, ${mpId},
        ${opts.dunningStartedAgo ? sql`NOW() - (${opts.dunningStartedAgo})::interval` : null}
      )
    `
    await sql`UPDATE tenants SET status = ${opts.status}::tenant_status WHERE id = ${tenant.id}`
  }
  if (opts.trialEndsIn) {
    await sql`
      UPDATE tenants SET trial_ends_at = NOW() + (${opts.trialEndsIn})::interval
      WHERE id = ${tenant.id}
    `
  }
  return { tenantId: tenant.id, adminId: admin.id, managerId: manager.id }
}

type Notice = { recipient_id: string; content: Record<string, unknown> }

async function noticesOf(sql: Sql, tenantId: string, templateName: string): Promise<Notice[]> {
  return sql<Notice[]>`
    SELECT recipient_id, content FROM notifications
    WHERE tenant_id = ${tenantId} AND template_name = ${templateName}
    ORDER BY recipient_id
  `
}

/** Le llegó SOLO al dueño, y con el nombre del dueño en el saludo. */
async function expectOnlyOwnerGotIt(t: Seeded, templateName: string): Promise<void> {
  const rows = await noticesOf(getSql(), t.tenantId, templateName)
  expect(rows.map((r) => r.recipient_id)).toEqual([t.adminId])
  expect(rows[0]!.content.ownerName).toBe(OWNER_NAME)
}

beforeAll(async () => {
  const sql = getSql()
  await ensureRoles(sql)
  await cleanupAll(sql)
  planId = await loadActivePlanId(sql)
}, 30_000)

afterAll(async () => {
  await closeSql()
})

beforeEach(() => {
  gateway = new MockGateway()
  setBillingGateway(gateway)
})

afterEach(async () => {
  vi.restoreAllMocks()
  setBillingGateway(null)
  await cleanupAll(getSql())
})

describe('el filtro por rol', () => {
  const notice = (tenantId: string) => ({
    tenantId,
    templateName: 'staff_alert' as const,
    triggerEvent: 'test.control',
    content: {},
  })

  it('control: sin onlyRole el mismo complejo le manda a los dos (lo operativo sigue a todo el staff)', async () => {
    const t = await seed(getSql())

    await withTenantContext(t.tenantId, (tx) =>
      enqueueTenantOwnerNotification(notice(t.tenantId), tx),
    )

    const rows = await noticesOf(getSql(), t.tenantId, 'staff_alert')
    expect(rows.map((r) => r.recipient_id).sort()).toEqual([t.adminId, t.managerId].sort())
  })

  it("con onlyRole: 'admin' le llega al dueño y no al encargado", async () => {
    const t = await seed(getSql())

    await withTenantContext(t.tenantId, (tx) =>
      enqueueTenantOwnerNotification(notice(t.tenantId), tx, { onlyRole: 'admin' }),
    )

    const rows = await noticesOf(getSql(), t.tenantId, 'staff_alert')
    expect(rows.map((r) => r.recipient_id)).toEqual([t.adminId])
  })

  it('sin ningún admin activo no se cae al encargado, y el aviso perdido deja un error', async () => {
    const sql = getSql()
    const t = await seed(sql)
    await sql`
      UPDATE tenant_staff_members SET is_active = false
      WHERE tenant_id = ${t.tenantId} AND role = 'admin'
    `
    const logged = vi.spyOn(logger, 'error').mockImplementation(() => {})

    const ids = await withTenantContext(t.tenantId, (tx) =>
      enqueueTenantOwnerNotification(notice(t.tenantId), tx, { onlyRole: 'admin' }),
    )

    expect(ids).toEqual([])
    expect(await noticesOf(sql, t.tenantId, 'staff_alert')).toEqual([])
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining('sin destinatario'),
      expect.objectContaining({ tenantId: t.tenantId, onlyRole: 'admin' }),
    )
  })
})

describe('prueba de 30 días', () => {
  it('"te quedan días" le llega solo al dueño', async () => {
    // Sin "Activar plan": quien ya lo tocó recibe el aviso del primer débito
    // (lifecycle-emails), no este.
    const t = await seed(getSql(), {
      status: 'trialing',
      trialEndsIn: '5 days',
      mpSubscriptionId: null,
    })

    await runExpireTrials()

    await expectOnlyOwnerGotIt(t, 'trial_ending')
  })

  it('"terminó tu prueba" le llega solo al dueño', async () => {
    const t = await seed(getSql(), {
      status: 'trialing',
      trialEndsIn: '-1 days',
      mpSubscriptionId: null,
    })

    await runExpireTrials()

    await expectOnlyOwnerGotIt(t, 'trial_expired')
  })
})

describe('alta sin terminar', () => {
  it('"te faltó un paso" le llega solo al dueño', async () => {
    const t = await seed(getSql(), { onboardingCompleted: false, createdHoursAgo: 48 })

    await runOnboardingAbandonmentSweep()

    await expectOnlyOwnerGotIt(t, 'onboarding_abandoned')
  })
})

describe('cobro de la suscripción (mora y cobros)', () => {
  const NOW = new Date()

  it('cobro rechazado ("problema con tu pago") le llega solo al dueño', async () => {
    const t = await seed(getSql(), { status: 'active' })

    await withTenantContext(t.tenantId, (tx) =>
      onPaymentRejected(t.tenantId, 'mp-evt-rej', 'subscription_authorized_payment', {}, NOW, tx),
    )

    await expectOnlyOwnerGotIt(t, 'dunning_payment_failed')
  })

  /**
   * Un solo mail por mora. Mercado Pago reintenta el cobro varias veces y cada
   * rechazo repetía "problema con tu pago". Ahora sale solo al entrar en mora;
   * los rechazos siguientes no mandan nada, y un webhook repetido del mismo
   * rechazo tampoco (clave `dunning:<inicio>:failed` en `event_key`).
   */
  it('un segundo rechazo en la misma mora no repite el mail', async () => {
    const sql = getSql()
    const t = await seed(sql, { status: 'active' })
    const later = new Date(NOW.getTime() + 2 * 86_400_000)

    await withTenantContext(t.tenantId, (tx) =>
      onPaymentRejected(t.tenantId, 'mp-evt-rej-a', 'subscription_authorized_payment', {}, NOW, tx),
    )
    await withTenantContext(t.tenantId, (tx) =>
      onPaymentRejected(
        t.tenantId,
        'mp-evt-rej-b',
        'subscription_authorized_payment',
        {},
        later,
        tx,
      ),
    )

    const rows = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM notifications
      WHERE tenant_id = ${t.tenantId} AND template_name = 'dunning_payment_failed'
    `
    expect(rows[0]!.n).toBe(1)
  })

  it('el mail de la mora dice la fecha de solo lectura y no una de reintento', async () => {
    const sql = getSql()
    const t = await seed(sql, { status: 'active' })

    await withTenantContext(t.tenantId, (tx) =>
      onPaymentRejected(t.tenantId, 'mp-evt-rej-c', 'subscription_authorized_payment', {}, NOW, tx),
    )

    const rows = await sql<{ content: Record<string, unknown>; event_key: string | null }[]>`
      SELECT content, event_key FROM notifications
      WHERE tenant_id = ${t.tenantId} AND template_name = 'dunning_payment_failed'
    `
    expect(rows).toHaveLength(1)
    expect(rows[0]!.content).not.toHaveProperty('retryDate')
    expect(rows[0]!.content.suspendsOn).toMatch(/^\d{2}\/\d{2}\/\d{4}$/)
    expect(rows[0]!.event_key).toBe(`dunning:${NOW.toISOString()}:failed`)
  })

  it('la misma clave no se encola dos veces, y una clave nueva sí', async () => {
    const sql = getSql()
    const t = await seed(sql, { status: 'active', withManager: false })
    const enqueue = (eventKey: string) =>
      withTenantContext(t.tenantId, (tx) =>
        enqueueTenantOwnerNotification(
          {
            tenantId: t.tenantId,
            templateName: 'dunning_payment_failed',
            triggerEvent: 'test',
            eventKey,
            content: { ownerName: '', tenantName: 'X' },
          },
          tx,
          { onlyRole: 'admin' },
        ),
      )

    expect(await enqueue('dunning:mora-1:failed')).toHaveLength(1)
    expect(await enqueue('dunning:mora-1:failed')).toHaveLength(0)
    expect(await enqueue('dunning:mora-2:failed')).toHaveLength(1)
  })

  it('primer cobro aprobado ("plan activado") le llega solo al dueño', async () => {
    const t = await seed(getSql(), { status: 'trialing' })

    await withTenantContext(t.tenantId, (tx) =>
      onPaymentApproved(t.tenantId, 'mp-evt-ok-1', 'subscription_authorized_payment', {}, NOW, tx),
    )

    await expectOnlyOwnerGotIt(t, 'subscription_activated')
  })

  it('cobro de un plan activo ("plan renovado") le llega solo al dueño', async () => {
    const t = await seed(getSql(), { status: 'active' })

    await withTenantContext(t.tenantId, (tx) =>
      onPaymentApproved(t.tenantId, 'mp-evt-ok-2', 'subscription_authorized_payment', {}, NOW, tx),
    )

    await expectOnlyOwnerGotIt(t, 'subscription_renewed')
  })

  it('el barrido diario avisa solo al dueño: cuenta suspendida, plan no activo (mora y baja) y eliminación programada', async () => {
    const sql = getSql()
    const suspendida = await seed(sql, { status: 'past_due', dunningStartedAgo: '8 days' })
    const moraTerminada = await seed(sql, { status: 'suspended', dunningStartedAgo: '15 days' })
    const bajaVencida = await seed(sql, { status: 'canceled', periodEndIn: '-1 days' })
    const aEliminar = await seed(sql, { status: 'blocked', dunningStartedAgo: '91 days' })
    await sql`
      UPDATE tenant_subscriptions SET scheduled_deletion_at = ${addDays(NOW, 60).toISOString()}::timestamptz
      WHERE tenant_id = ${aEliminar.tenantId}
    `

    await runDunningSweep(NOW)

    await expectOnlyOwnerGotIt(suspendida, 'subscription_suspended')
    await expectOnlyOwnerGotIt(moraTerminada, 'plan_not_active')
    await expectOnlyOwnerGotIt(bajaVencida, 'plan_not_active')
    await expectOnlyOwnerGotIt(aEliminar, 'tenant_deletion_warning')
  })

  /**
   * Recordatorios de mora (decisión del 2026-12-19): día 3 y día 6, una vez
   * cada uno por mora, solo al dueño, y solo mientras siga en `past_due`.
   * Ventanas de un día: fuera de ellas no sale nada (ni atrasado).
   */
  it('recordatorios de mora: día 3 y día 6, una sola vez, solo al dueño', async () => {
    const sql = getSql()
    const dia3 = await seed(sql, { status: 'past_due', dunningStartedAgo: '3 days 2 hours' })
    const dia6 = await seed(sql, { status: 'past_due', dunningStartedAgo: '6 days 2 hours' })
    const dia5 = await seed(sql, { status: 'past_due', dunningStartedAgo: '5 days' })
    const pagado = await seed(sql, { status: 'active', dunningStartedAgo: '3 days 2 hours' })

    await runDunningSweep(NOW)
    await runDunningSweep(NOW)

    await expectOnlyOwnerGotIt(dia3, 'dunning_reminder')
    await expectOnlyOwnerGotIt(dia6, 'dunning_reminder')
    const rows = await sql<{ tenant_id: string; step: number }[]>`
      SELECT tenant_id, (content->>'step')::int AS step FROM notifications
      WHERE template_name = 'dunning_reminder'
        AND tenant_id IN (${dia3.tenantId}, ${dia6.tenantId}, ${dia5.tenantId}, ${pagado.tenantId})
    `
    expect(rows).toHaveLength(2)
    expect(rows.find((r) => r.tenant_id === dia3.tenantId)?.step).toBe(1)
    expect(rows.find((r) => r.tenant_id === dia6.tenantId)?.step).toBe(2)
  })
})

describe('baja de la suscripción', () => {
  it('"cancelaste tu suscripción" le llega solo al dueño', async () => {
    const t = await seed(getSql(), { status: 'active', periodEndIn: '20 days' })

    await withTenantContext(t.tenantId, (tx) => billingCancel(t.tenantId, 'muy caro', gateway, tx))

    await expectOnlyOwnerGotIt(t, 'subscription_canceled')
  })
})
