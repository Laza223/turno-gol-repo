import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql as drizzleSql } from 'drizzle-orm'
import { closeSql, getSql, withTenantContext, type DbTx } from '@/shared/db/client'
import { createCashFlow } from '@/modules/cashflow/cashflow.service'
import {
  getBookingCharges,
  listDayGridBookings,
  sumBookingChargesByBooking,
} from '@/app/(admin)/reservas/queries'
import { depositCashFlowDescription } from '@/modules/bookings/booking.charges'
import {
  cleanupAll,
  createTestPlayer,
  createTestStaffUser,
  createTestTenant,
  ensureRoles,
  linkStaffToTenant,
} from '../helpers/tenant'

/**
 * `sumBookingChargesByBooking` es la versión batch que alimenta el saldo de la
 * grilla (alarma "terminado sin cobrar", Fase 3). Tiene que dar EXACTAMENTE lo
 * mismo que `getBookingCharges` por turno: si divergen, la grilla y el detalle
 * de la reserva muestran plata distinta y no hay forma de saber cuál miente.
 */

const FUTURE_DATE = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

let tenantId: string
let otherTenantId: string
let staffUserId: string
let playerId: string
let courtId: string

async function insertCourt(tid: string): Promise<string> {
  const sql = getSql()
  const rows = await sql<{ id: string }[]>`
    INSERT INTO courts (tenant_id, name, capacity, status)
    VALUES (${tid}, ${'Cancha Batch'}, ${10}, 'online')
    RETURNING id
  `
  return rows[0]!.id
}

async function insertBooking(opts: {
  tenantId: string
  courtId: string
  timeStart: string
  timeEnd: string
  price?: number
}): Promise<string> {
  const sql = getSql()
  const rows = await sql<{ id: string }[]>`
    INSERT INTO bookings (
      tenant_id, court_id, player_id, date, time_start, time_end,
      starts_at, ends_at, price_snapshot, deposit_amount, deposit_status,
      payment_method, status
    ) VALUES (
      ${opts.tenantId}, ${opts.courtId}, ${playerId},
      ${FUTURE_DATE}::date, ${opts.timeStart}::time, ${opts.timeEnd}::time,
      (${FUTURE_DATE}::date + ${opts.timeStart}::time) AT TIME ZONE 'America/Argentina/Buenos_Aires',
      (${FUTURE_DATE}::date + ${opts.timeEnd}::time)   AT TIME ZONE 'America/Argentina/Buenos_Aires',
      ${opts.price ?? 800000}, 0, 'not_required', NULL, 'confirmed'
    )
    RETURNING id
  `
  return rows[0]!.id
}

function charge(bookingId: string, amount: number, description: string) {
  return withTenantContext(tenantId, (tx) =>
    createCashFlow(
      tenantId,
      staffUserId,
      { type: 'income', category: 'booking', amount, method: 'cash', description, bookingId },
      tx,
    ),
  )
}

beforeAll(async () => {
  const sql = getSql()
  await ensureRoles(sql)
  await cleanupAll(sql)
  const tenant = await createTestTenant(sql)
  tenantId = tenant.id
  const other = await createTestTenant(sql)
  otherTenantId = other.id
  const player = await createTestPlayer(sql)
  playerId = player.id
  const staff = await createTestStaffUser(sql)
  staffUserId = staff.id
  await linkStaffToTenant(sql, tenantId, staff.id)
  courtId = await insertCourt(tenantId)
}, 40_000)

afterAll(async () => {
  await closeSql()
})

/** Complejo propio por caso: un "No pagó" ajeno cambia lo que se está midiendo. */
async function writeOffScenario() {
  const sql = getSql()
  const tid = (await createTestTenant(sql)).id
  await linkStaffToTenant(sql, tid, staffUserId)
  const court = await insertCourt(tid)
  const booking = (timeStart: string, timeEnd: string) =>
    insertBooking({ tenantId: tid, courtId: court, timeStart, timeEnd })
  const writeOff = (bookingId: string, amount: number) => sql`
    INSERT INTO booking_write_offs (tenant_id, booking_id, amount, written_off_by)
    VALUES (${tid}, ${bookingId}, ${amount}, ${staffUserId})
  `
  return { tid, booking, writeOff }
}

/**
 * El pool de los tests entra como superusuario (salta RLS). El saldo se mide con
 * el rol de la app, así el subselect ve lo mismo que en producción.
 */
function asAppRole<T>(tid: string, fn: (tx: DbTx) => Promise<T>): Promise<T> {
  return withTenantContext(tid, async (tx) => {
    await tx.execute(drizzleSql`SET LOCAL ROLE turnogol_app`)
    const who = await tx.execute(drizzleSql`SELECT current_user AS role`)
    expect((who as unknown as Array<{ role: string }>)[0]?.role).toBe('turnogol_app')
    return fn(tx)
  })
}

describe('saldo de la grilla con turnos "No pagó"', () => {
  it('un perdido no se le resta a los otros turnos del complejo', async () => {
    const s = await writeOffScenario()
    const perdido = await s.booking('08:00', '09:00')
    const sinCobrar = await s.booking('09:00', '10:00')
    await s.writeOff(perdido, 100000)

    const rows = await asAppRole(s.tid, (tx) => listDayGridBookings(s.tid, FUTURE_DATE, tx))
    const byId = new Map(rows.map((r) => [r.id, r]))

    expect(byId.get(sinCobrar)).toMatchObject({ writtenOff: 0, pending: 800000 })
    expect(byId.get(perdido)).toMatchObject({ writtenOff: 100000, pending: 700000 })
  }, 30_000)

  it('con dos perdidos no lanza y cada turno recibe el suyo', async () => {
    const s = await writeOffScenario()
    const a = await s.booking('08:00', '09:00')
    const b = await s.booking('09:00', '10:00')
    const sinCobrar = await s.booking('10:00', '11:00')
    await s.writeOff(a, 100000)
    await s.writeOff(b, 250000)

    const map = await asAppRole(s.tid, (tx) =>
      sumBookingChargesByBooking(s.tid, [a, b, sinCobrar], tx),
    )

    expect(map.get(a)?.writtenOff).toBe(100000)
    expect(map.get(b)?.writtenOff).toBe(250000)
    expect(map.has(sinCobrar)).toBe(false)
  }, 30_000)
})

describe('sumBookingChargesByBooking — saldo batch de la grilla', () => {
  it('suma los cobros de varios turnos en una sola pasada y omite los que no tienen', async () => {
    const a = await insertBooking({ tenantId, courtId, timeStart: '08:00', timeEnd: '09:00' })
    const b = await insertBooking({ tenantId, courtId, timeStart: '09:00', timeEnd: '10:00' })
    const sinCobros = await insertBooking({
      tenantId,
      courtId,
      timeStart: '10:00',
      timeEnd: '11:00',
    })

    await charge(a, 30000, 'Parcial 1')
    await charge(a, 20000, 'Parcial 2')
    await charge(b, 15000, 'Único')

    const map = await withTenantContext(tenantId, (tx) =>
      sumBookingChargesByBooking(tenantId, [a, b, sinCobros], tx),
    )

    expect(map.get(a)?.total).toBe(50000)
    expect(map.get(b)?.total).toBe(15000)
    expect(map.has(sinCobros)).toBe(false)
  }, 30_000)

  it('excluye la fila de la seña, igual que getBookingCharges', async () => {
    const id = await insertBooking({ tenantId, courtId, timeStart: '11:00', timeEnd: '12:00' })
    await charge(id, 24000, depositCashFlowDescription(id))
    await charge(id, 10000, 'Cobro de mostrador')

    const [map, detalle] = await withTenantContext(tenantId, async (tx) => [
      await sumBookingChargesByBooking(tenantId, [id], tx),
      await getBookingCharges(tenantId, id, tx),
    ])

    expect(map.get(id)?.total).toBe(10000)
    expect(detalle.chargesTotal).toBe(10000)
  }, 30_000)

  it('coincide con getBookingCharges turno por turno — grilla y detalle no pueden divergir', async () => {
    const ids: string[] = []
    for (const [i, hora] of ['12:00', '13:00', '14:00'].entries()) {
      const id = await insertBooking({
        tenantId,
        courtId,
        timeStart: hora,
        timeEnd: `${String(Number(hora.slice(0, 2)) + 1).padStart(2, '0')}:00`,
      })
      await charge(id, 1000 * (i + 1), `Cobro ${i}`)
      await charge(id, 500, depositCashFlowDescription(id))
      ids.push(id)
    }

    await withTenantContext(tenantId, async (tx) => {
      const map = await sumBookingChargesByBooking(tenantId, ids, tx)
      for (const id of ids) {
        const detalle = await getBookingCharges(tenantId, id, tx)
        expect(map.get(id)?.total ?? 0).toBe(detalle.chargesTotal)
      }
    })
  }, 40_000)

  it('ignora un cobro de otra categoría con el mismo booking_id (guard de cantina al turno)', async () => {
    const id = await insertBooking({ tenantId, courtId, timeStart: '15:00', timeEnd: '16:00' })
    await charge(id, 12000, 'Cobro del turno')
    await withTenantContext(tenantId, (tx) =>
      createCashFlow(
        tenantId,
        staffUserId,
        {
          type: 'income',
          category: 'product_sale',
          amount: 3000,
          method: 'cash',
          description: 'Cantina: Agua x2',
          bookingId: id,
        },
        tx,
      ),
    )

    const map = await withTenantContext(tenantId, (tx) =>
      sumBookingChargesByBooking(tenantId, [id], tx),
    )

    // La gaseosa NO baja el saldo del turno.
    expect(map.get(id)?.total).toBe(12000)
  }, 30_000)

  it('no cruza tenants', async () => {
    const mio = await insertBooking({ tenantId, courtId, timeStart: '16:00', timeEnd: '17:00' })
    await charge(mio, 7000, 'Cobro propio')

    const map = await withTenantContext(otherTenantId, (tx) =>
      sumBookingChargesByBooking(otherTenantId, [mio], tx),
    )

    expect(map.has(mio)).toBe(false)
  }, 30_000)

  it('con lista vacía no toca la DB y devuelve un map vacío', async () => {
    const map = await withTenantContext(tenantId, (tx) =>
      sumBookingChargesByBooking(tenantId, [], tx),
    )
    expect(map.size).toBe(0)
  }, 20_000)
})
