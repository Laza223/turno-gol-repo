import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeSql, getSql, withTenantContext } from '@/shared/db/client'
import { createDayBlocks, createManualBooking } from '@/modules/bookings/booking.service'
import { SlotTakenError } from '@/modules/bookings/booking.errors'
import { cleanupAll, createTestTenant, ensureRoles } from '../helpers/tenant'
import { seedIsolationData, type IsolationSeed } from '../helpers/seed'

let tenant: { id: string }
let seed: IsolationSeed

beforeAll(async () => {
  const sql = getSql()
  await ensureRoles(sql)
  await cleanupAll(sql)
  tenant = await createTestTenant(sql)
  seed = await seedIsolationData(sql, tenant.id)
}, 30_000)

afterAll(async () => closeSql())

async function blocksOn(date: string) {
  const sql = getSql()
  return sql<
    Array<{ time_start: string; time_end: string; guest_name: string; price_snapshot: number }>
  >`
    SELECT time_start::text, time_end::text, guest_name, price_snapshot
    FROM bookings
    WHERE tenant_id = ${tenant.id} AND court_id = ${seed.courtId}
      AND date = ${date}::date AND type = 'block'
    ORDER BY time_start
  `
}

/**
 * "Bloquear todo el día" (decisión del dueño, 2026-12-06): un bloqueo por tramo libre, en una
 * sola transacción. Lo que importa es el todo o nada: si un tramo choca con un turno que entró
 * mientras el modal estaba abierto, no puede quedar el día bloqueado a medias.
 */
describe('createDayBlocks', () => {
  it('crea un bloqueo por tramo, sin plata y con el motivo', async () => {
    const date = '2027-11-19'
    const created = await withTenantContext(tenant.id, (tx) =>
      createDayBlocks(
        tenant.id,
        {
          courtId: seed.courtId,
          date,
          reason: 'Lluvia',
          staffUserId: seed.staffUserId,
          runs: [
            { timeStart: '10:00', timeEnd: '12:00' },
            { timeStart: '14:00', timeEnd: '18:00' },
          ],
        },
        tx,
      ),
    )
    expect(created).toHaveLength(2)

    const rows = await blocksOn(date)
    expect(rows.map((r) => [r.time_start.slice(0, 5), r.time_end.slice(0, 5)])).toEqual([
      ['10:00', '12:00'],
      ['14:00', '18:00'],
    ])
    expect(rows.every((r) => r.guest_name === 'Lluvia' && Number(r.price_snapshot) === 0)).toBe(
      true,
    )
  })

  it('si un tramo choca, no crea ninguno', async () => {
    const date = '2027-11-26'
    await withTenantContext(tenant.id, (tx) =>
      createManualBooking(
        tenant.id,
        {
          courtId: seed.courtId,
          date,
          timeStart: '20:00',
          timeEnd: '21:00',
          type: 'spontaneous',
          staffUserId: seed.staffUserId,
          guestName: 'Entró mientras tanto',
          priceOverride: 1000000,
        },
        tx,
      ),
    )

    await expect(
      withTenantContext(tenant.id, (tx) =>
        createDayBlocks(
          tenant.id,
          {
            courtId: seed.courtId,
            date,
            reason: 'Lluvia',
            staffUserId: seed.staffUserId,
            runs: [
              { timeStart: '10:00', timeEnd: '12:00' },
              { timeStart: '19:00', timeEnd: '22:00' },
            ],
          },
          tx,
        ),
      ),
    ).rejects.toBeInstanceOf(SlotTakenError)

    expect(await blocksOn(date)).toHaveLength(0)
  })
})
