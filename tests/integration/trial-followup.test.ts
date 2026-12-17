/**
 * Seguimiento de la prueba de 30 días (migr. 129), contra la base real.
 *
 * Lo que este archivo cuida y los tests con mocks no pueden ver:
 * - quién entra al barrido (flag, `trial_started_at`, estado);
 * - que la marca `event_key` de `notifications` frena de verdad el duplicado:
 *   sin eso el barrido diario le mandaría el mismo mail todos los días.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { closeSql, getSql, getWorkerDb } from '@/shared/db/client'
import { enqueueTenantOwnerNotificationOnce } from '@/modules/notifications/notification.service'
import { runTrialFollowupSweep } from '@/shared/jobs/workers/trial-followup.worker'
import {
  cleanupAll,
  createTestStaffUser,
  createTestTenant,
  ensureRoles,
  linkStaffToTenant,
} from '../helpers/tenant'
import type { Sql } from 'postgres'

const DAY_MS = 86_400_000

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * DAY_MS)
}

/** Complejo en prueba, con dueño activo, cuya prueba arrancó hace `startedDaysAgo` días. */
async function seedTrial(
  sql: Sql,
  opts: { startedDaysAgo: number | null; flag?: boolean; role?: 'admin' | 'manager' },
): Promise<{ id: string; name: string }> {
  const tenant = await createTestTenant(sql)
  const staff = await createTestStaffUser(sql)
  await linkStaffToTenant(sql, tenant.id, staff.id, opts.role ?? 'admin')
  const startedAt = opts.startedDaysAgo === null ? null : daysAgo(opts.startedDaysAgo)
  await sql`
    UPDATE tenants
    SET status = 'trialing',
        trial_started_at = ${startedAt ? startedAt.toISOString() : null}::timestamptz,
        trial_ends_at = ${new Date((startedAt ?? new Date()).getTime() + 30 * DAY_MS).toISOString()}::timestamptz
    WHERE id = ${tenant.id}
  `
  if (opts.flag !== false) {
    await sql`
      INSERT INTO feature_flags (key, value, tenant_id)
      VALUES ('trial_followup', true, ${tenant.id})
    `
  }
  return { id: tenant.id, name: tenant.name }
}

async function followups(sql: Sql, tenantId: string) {
  return sql<
    {
      template_name: string
      event_key: string
      channel: string
      content: Record<string, unknown>
    }[]
  >`
    SELECT template_name, event_key, channel, content FROM notifications
    WHERE tenant_id = ${tenantId} AND event_key LIKE 'trial:%'
    ORDER BY created_at
  `
}

beforeAll(async () => {
  const s = getSql()
  await ensureRoles(s)
  await cleanupAll(s)
}, 30_000)

afterEach(async () => {
  const s = getSql()
  await s`DELETE FROM feature_flags WHERE key = 'trial_followup' AND tenant_id IS NOT NULL`
  await cleanupAll(s)
})

afterAll(async () => closeSql())

describe('barrido de seguimiento de la prueba', () => {
  it('día 8 sin turnos: encola UN balance de la semana, en su versión "no lo usó"', async () => {
    const sql = getSql()
    const tenant = await seedTrial(sql, { startedDaysAgo: 8 })

    await runTrialFollowupSweep()

    const rows = await followups(sql, tenant.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      template_name: 'trial_week_one',
      event_key: 'trial:week_one',
      channel: 'email',
    })
    expect(rows[0]!.content).toMatchObject({
      tenantName: tenant.name,
      variant: 'idle',
      staffBookings: 0,
      onlineBookings: 0,
    })
  })

  it('correrlo de nuevo, hoy o mañana, NO reenvía', async () => {
    const sql = getSql()
    const tenant = await seedTrial(sql, { startedDaysAgo: 8 })

    await runTrialFollowupSweep()
    await runTrialFollowupSweep()
    await runTrialFollowupSweep(new Date(Date.now() + DAY_MS))

    expect(await followups(sql, tenant.id)).toHaveLength(1)
  })

  it('con el flag apagado no manda nada', async () => {
    const sql = getSql()
    const tenant = await seedTrial(sql, { startedDaysAgo: 8, flag: false })

    await runTrialFollowupSweep()

    expect(await followups(sql, tenant.id)).toHaveLength(0)
  })

  it('un complejo anterior al seguimiento (trial_started_at NULL) queda afuera', async () => {
    const sql = getSql()
    const tenant = await seedTrial(sql, { startedDaysAgo: null })

    await runTrialFollowupSweep()

    expect(await followups(sql, tenant.id)).toHaveLength(0)
  })

  it('un complejo que ya paga no recibe seguimiento de prueba', async () => {
    const sql = getSql()
    const tenant = await seedTrial(sql, { startedDaysAgo: 8 })
    await sql`UPDATE tenants SET status = 'active' WHERE id = ${tenant.id}`

    await runTrialFollowupSweep()

    expect(await followups(sql, tenant.id)).toHaveLength(0)
  })

  it('el mail va al dueño, no al encargado', async () => {
    const sql = getSql()
    const tenant = await seedTrial(sql, { startedDaysAgo: 8, role: 'manager' })

    await runTrialFollowupSweep()

    expect(await followups(sql, tenant.id)).toHaveLength(0)
  })
})

describe('enqueueTenantOwnerNotificationOnce', () => {
  it('la misma clave para el mismo dueño inserta una sola fila, aunque se llame dos veces', async () => {
    const sql = getSql()
    const tenant = await seedTrial(sql, { startedDaysAgo: 4 })
    const params = {
      tenantId: tenant.id,
      templateName: 'trial_share_link' as const,
      triggerEvent: 'sweep.trial_followup',
      eventKey: 'trial:share_link',
      content: { ownerName: 'Hola', tenantName: tenant.name, slug: 'x' },
    }

    const first = await getWorkerDb().transaction((tx) =>
      enqueueTenantOwnerNotificationOnce(params, tx),
    )
    const second = await getWorkerDb().transaction((tx) =>
      enqueueTenantOwnerNotificationOnce(params, tx),
    )

    expect(first).toHaveLength(1)
    expect(second).toHaveLength(0)
    expect(await followups(sql, tenant.id)).toHaveLength(1)
  })

  it('otra clave sí inserta: la marca es por paso, no por complejo', async () => {
    const sql = getSql()
    const tenant = await seedTrial(sql, { startedDaysAgo: 4 })
    const base = {
      tenantId: tenant.id,
      templateName: 'trial_share_link' as const,
      triggerEvent: 'sweep.trial_followup',
      content: { ownerName: 'Hola', tenantName: tenant.name, slug: 'x' },
    }

    await getWorkerDb().transaction((tx) =>
      enqueueTenantOwnerNotificationOnce({ ...base, eventKey: 'trial:share_link' }, tx),
    )
    await getWorkerDb().transaction((tx) =>
      enqueueTenantOwnerNotificationOnce({ ...base, eventKey: 'trial:week_one' }, tx),
    )

    expect(await followups(sql, tenant.id)).toHaveLength(2)
  })
})
