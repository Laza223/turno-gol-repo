import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Sql } from 'postgres'
import { closeSql, getSql } from '@/shared/db/client'
import { MockGateway } from '@/modules/payments/mp-gateway.mock'
import { setBillingGateway } from '@/modules/billing/billing.gateway'
import { runLifecycleEmails } from '@/shared/jobs/workers/lifecycle-emails.worker'
import {
  cleanupAll,
  createTestStaffUser,
  createTestTenant,
  ensureRoles,
  linkStaffToTenant,
} from '../helpers/tenant'

/**
 * Mails de seguimiento (decisión del 2026-12-19). Contra DB real: ventanas por
 * días, una sola vez por mail (`event_key`) aunque el barrido corra dos veces,
 * tope de 48 h entre mails de seguimiento y lo que no tiene que salir.
 */

let planId: string
let gateway: MockGateway

async function loadActivePlanId(sql: Sql): Promise<string> {
  const rows = await sql<{ id: string }[]>`
    SELECT id FROM plans WHERE is_active = true ORDER BY sort_order LIMIT 1
  `
  const id = rows[0]?.id
  if (!id) throw new Error('no hay plan activo')
  return id
}

type SeedOpts = {
  status: string
  /** SQL relativo a NOW(), ej. '3 days'. */
  createdAgo?: string
  trialEndsIn?: string
  onboardingCompleted?: boolean
  sub?: {
    status: string
    cycle?: 'monthly' | 'annual'
    mpSubscriptionId?: string | null
    periodEndIn?: string
  }
  /** Audit `tenant.expired`: hace cuánto y por qué. */
  expired?: { ago: string; reason: string }
}

async function seed(sql: Sql, opts: SeedOpts): Promise<string> {
  const tenant = await createTestTenant(sql, { onboardingCompleted: opts.onboardingCompleted })
  const admin = await createTestStaffUser(sql)
  await linkStaffToTenant(sql, tenant.id, admin.id, 'admin')
  await sql`
    UPDATE tenants SET
      status = ${opts.status}::tenant_status,
      created_at = NOW() - (${opts.createdAgo ?? '20 days'})::interval,
      trial_ends_at = NOW() + (${opts.trialEndsIn ?? '20 days'})::interval
    WHERE id = ${tenant.id}
  `
  if (opts.sub) {
    await sql`
      INSERT INTO tenant_subscriptions (
        tenant_id, plan_id, billing_cycle, status, current_period_start, current_period_end,
        mp_subscription_id
      ) VALUES (
        ${tenant.id}, ${planId}, ${opts.sub.cycle ?? 'monthly'}::billing_cycle,
        ${opts.sub.status}::subscription_status, NOW() - INTERVAL '300 days',
        NOW() + (${opts.sub.periodEndIn ?? '20 days'})::interval, ${opts.sub.mpSubscriptionId ?? null}
      )
    `
  }
  if (opts.expired) {
    await sql`
      INSERT INTO audit_logs (
        tenant_id, actor_id, actor_type, action, resource_type, resource_id, metadata, created_at
      )
      VALUES (
        ${tenant.id}, '00000000-0000-0000-0000-000000000000', 'system',
        'tenant.expired', 'tenant', ${tenant.id},
        ${sql.json({ from: 'x', reason: opts.expired.reason })},
        NOW() - (${opts.expired.ago})::interval
      )
    `
  }
  return tenant.id
}

async function mails(
  sql: Sql,
  tenantId: string,
): Promise<{ template_name: string; content: Record<string, unknown> }[]> {
  return sql<{ template_name: string; content: Record<string, unknown> }[]>`
    SELECT template_name, content FROM notifications
    WHERE tenant_id = ${tenantId}
    ORDER BY queued_at
  `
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

describe('prueba', () => {
  it('día 3 sin nada cargado: P1 una sola vez aunque el barrido corra dos veces', async () => {
    const sql = getSql()
    const id = await seed(sql, { status: 'trialing', createdAgo: '3 days' })

    await runLifecycleEmails()
    await runLifecycleEmails()

    const rows = await mails(sql, id)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.template_name).toBe('trial_followup')
    expect(rows[0]!.content.step).toBe(1)
  })

  it('borrador entregado: cuenta desde que terminó el alta, no desde que se creó la fila', async () => {
    const sql = getSql()
    const id = await seed(sql, { status: 'trialing', createdAgo: '10 days' })
    await sql`
      UPDATE tenants
      SET settings = settings || jsonb_build_object(
        'onboarding_completed_at', (NOW() - INTERVAL '3 days')::text
      )
      WHERE id = ${id}
    `

    await runLifecycleEmails()

    const rows = await mails(sql, id)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.content.step).toBe(1)
  })

  it('fuera de las ventanas (día 8) no sale nada', async () => {
    const sql = getSql()
    const id = await seed(sql, { status: 'trialing', createdAgo: '8 days' })

    await runLifecycleEmails()

    expect(await mails(sql, id)).toHaveLength(0)
  })

  it('alta sin terminar: no recibe seguimiento (lo cubre el mail de alta sin terminar)', async () => {
    const sql = getSql()
    const id = await seed(sql, {
      status: 'trialing',
      createdAgo: '3 days',
      onboardingCompleted: false,
    })

    await runLifecycleEmails()

    expect(await mails(sql, id)).toHaveLength(0)
  })

  it('tope de 48 h: con un seguimiento ayer, hoy no sale otro', async () => {
    const sql = getSql()
    const id = await seed(sql, { status: 'trialing', createdAgo: '5 days 2 hours' })
    await sql`
      INSERT INTO notifications (tenant_id, recipient_type, recipient_id, channel, trigger_event, template_name, content, status, queued_at)
      SELECT ${id}, 'staff', tsm.staff_user_id, 'email', 'test', 'trial_followup', '{}'::jsonb, 'sent', NOW() - INTERVAL '1 day'
      FROM tenant_staff_members tsm WHERE tsm.tenant_id = ${id} LIMIT 1
    `

    await runLifecycleEmails()

    expect(await mails(sql, id)).toHaveLength(1)
  })

  it('ya activó y el débito está autorizado: P6 con el monto de Mercado Pago', async () => {
    const sql = getSql()
    const id = await seed(sql, {
      status: 'trialing',
      createdAgo: '28 days',
      trialEndsIn: '2 days',
      sub: { status: 'trialing', mpSubscriptionId: 'mp-auth' },
    })
    gateway.subscriptionState = {
      preapprovalId: 'mp-auth',
      status: 'authorized',
      externalReference: id,
      nextPaymentDate: null,
      chargedQuantity: 0,
      lastChargedDate: null,
      lastChargedAmountCents: null,
      amountCents: 4_700_000,
    }

    await runLifecycleEmails()
    await runLifecycleEmails()

    const rows = await mails(sql, id)
    expect(rows.map((r) => r.template_name)).toEqual(['trial_first_charge'])
    expect(rows[0]!.content.authorized).toBe(true)
    expect(rows[0]!.content.amountCents).toBe(4_700_000)
  })

  it('débito cancelado en Mercado Pago: igual le llega P6b, no se queda sin aviso', async () => {
    const sql = getSql()
    const id = await seed(sql, {
      status: 'trialing',
      createdAgo: '28 days',
      trialEndsIn: '2 days',
      sub: { status: 'trialing', mpSubscriptionId: 'mp-canc' },
    })
    gateway.subscriptionState = {
      preapprovalId: 'mp-canc',
      status: 'cancelled',
      externalReference: id,
      nextPaymentDate: null,
      chargedQuantity: 0,
      lastChargedDate: null,
      lastChargedAmountCents: null,
    }

    await runLifecycleEmails()

    const rows = await mails(sql, id)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.content.authorized).toBe(false)
  })

  it('tocó "Activar plan" y quedó a medias: P6b', async () => {
    const sql = getSql()
    const id = await seed(sql, {
      status: 'trialing',
      createdAgo: '28 days',
      trialEndsIn: '2 days',
      sub: { status: 'trialing', mpSubscriptionId: 'mp-pend' },
    })
    gateway.subscriptionState = {
      preapprovalId: 'mp-pend',
      status: 'pending',
      externalReference: id,
      nextPaymentDate: null,
      chargedQuantity: 0,
      lastChargedDate: null,
      lastChargedAmountCents: null,
    }

    await runLifecycleEmails()

    const rows = await mails(sql, id)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.content.authorized).toBe(false)
  })
})

describe('plan no activo', () => {
  it('3 días después: E1', async () => {
    const sql = getSql()
    const id = await seed(sql, {
      status: 'trial_expired',
      expired: { ago: '4 days', reason: 'trial_expired' },
    })

    await runLifecycleEmails()

    const rows = await mails(sql, id)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.template_name).toBe('expired_followup')
    expect(rows[0]!.content.step).toBe(1)
    expect(rows[0]!.content.contactClicks).toBe(0)
  })

  it('7 días después, venido de la mora: E2 versión ex cliente', async () => {
    const sql = getSql()
    const id = await seed(sql, {
      status: 'trial_expired',
      expired: { ago: '8 days', reason: 'dunning_ended' },
    })

    await runLifecycleEmails()

    const rows = await mails(sql, id)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.content.step).toBe(2)
    expect(rows[0]!.content.fromDunning).toBe(true)
  })

  it('7 días después de una baja voluntaria: no se le pregunta por qué (ya lo dijo al cancelar)', async () => {
    const sql = getSql()
    const id = await seed(sql, {
      status: 'trial_expired',
      expired: { ago: '8 days', reason: 'cancel_period_ended' },
    })

    await runLifecycleEmails()

    expect(await mails(sql, id)).toHaveLength(0)
  })

  it('ya activó otra vez: nada', async () => {
    const sql = getSql()
    const id = await seed(sql, {
      status: 'active',
      expired: { ago: '4 days', reason: 'trial_expired' },
    })

    await runLifecycleEmails()

    expect(await mails(sql, id)).toHaveLength(0)
  })
})

describe('renovación anual', () => {
  it('faltan entre 6 y 7 días: A1 con la fecha y el monto de Mercado Pago', async () => {
    const sql = getSql()
    const id = await seed(sql, {
      status: 'active',
      sub: {
        status: 'active',
        cycle: 'annual',
        mpSubscriptionId: 'mp-anual',
        periodEndIn: '6 days 12 hours',
      },
    })
    gateway.subscriptionState = {
      preapprovalId: 'mp-anual',
      status: 'authorized',
      externalReference: id,
      nextPaymentDate: null,
      chargedQuantity: 1,
      lastChargedDate: null,
      lastChargedAmountCents: null,
      amountCents: 97_200_000,
    }

    await runLifecycleEmails()
    await runLifecycleEmails()

    const rows = await mails(sql, id)
    expect(rows.map((r) => r.template_name)).toEqual(['annual_renewal'])
    expect(rows[0]!.content.amountCents).toBe(97_200_000)
  })

  it('mensual: nada', async () => {
    const sql = getSql()
    const id = await seed(sql, {
      status: 'active',
      sub: { status: 'active', mpSubscriptionId: 'mp-mes', periodEndIn: '6 days 12 hours' },
    })

    await runLifecycleEmails()

    expect(await mails(sql, id)).toHaveLength(0)
  })
})
