import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { closeSql, getSql } from '@/shared/db/client'
import {
  cleanupAll,
  createTestPlayer,
  createTestStaffUser,
  createTestTenant,
  ensureRoles,
  linkStaffToTenant,
} from '../helpers/tenant'

// Un cobro sale de una tablet, la respuesta se pierde y NO había entrado; el mismo
// turno se cobra desde otro dispositivo y después se toca "Reintentar" en la
// primera. La clave no está registrada y el saldo todavía alcanza: sin comparar el
// saldo, la plata queda anotada dos veces. Postgres real: lo decide el orden entre
// el FOR UPDATE del turno y la lectura de la clave.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('unexpected redirect')
  }),
}))
vi.mock('@/modules/staff/guards', () => ({ requireOperatorStaff: vi.fn() }))

import { requireOperatorStaff } from '@/modules/staff/guards'
import {
  addBookingChargeAction,
  completeAndChargeBookingAction,
} from '@/app/(admin)/reservas/actions'
import { chargeDebtAction } from '@/app/(admin)/caja/deudas/actions'

const PRICE = 100_00
const HALF = 50_00

async function setup(status: 'confirmed' | 'completed' = 'confirmed') {
  const sql = getSql()
  const tenant = await createTestTenant(sql)
  const player = await createTestPlayer(sql)
  const staff = await createTestStaffUser(sql)
  await linkStaffToTenant(sql, tenant.id, staff.id)
  const [court] = await sql<{ id: string }[]>`
    INSERT INTO courts (tenant_id, name, capacity, pricing, status)
    VALUES (
      ${tenant.id}, ${'Cancha Reintento'}, ${10},
      ${sql.json({ rules: [{ days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], from: '08:00', to: '23:00', price: PRICE }] })},
      'online'
    )
    RETURNING id
  `
  const [booking] = await sql<{ id: string }[]>`
    INSERT INTO bookings (
      tenant_id, court_id, player_id, date, time_start, time_end, starts_at, ends_at,
      price_snapshot, deposit_amount, deposit_status, payment_method, status
    )
    VALUES (
      ${tenant.id}, ${court!.id}, ${player.id}, ${'2020-01-01'}::date, ${'10:00'}::time, ${'11:00'}::time,
      ${'2020-01-01 10:00:00-03'}::timestamptz, ${'2020-01-01 11:00:00-03'}::timestamptz,
      ${PRICE}, 0, 'not_required', NULL, ${status}
    )
    RETURNING id
  `
  vi.mocked(requireOperatorStaff).mockResolvedValue({
    ok: true,
    user: { staffUserId: staff.id },
    tenant: { id: tenant.id },
  } as never)
  return { sql, tenantId: tenant.id, staffId: staff.id, bookingId: booking!.id }
}

async function caja(bookingId: string): Promise<{ total: number; rows: number }> {
  const [r] = await getSql()<{ total: string; rows: string }[]>`
    SELECT COALESCE(SUM(amount), 0)::text AS total, COUNT(*)::text AS rows
    FROM cash_flows WHERE booking_id = ${bookingId}
  `
  return { total: Number(r!.total), rows: Number(r!.rows) }
}

async function bookingStatus(bookingId: string): Promise<string> {
  const [r] = await getSql()<
    { status: string }[]
  >`SELECT status FROM bookings WHERE id = ${bookingId}`
  return r!.status
}

beforeAll(async () => {
  await ensureRoles()
})
beforeEach(async () => {
  vi.clearAllMocks()
  await cleanupAll()
})
afterAll(async () => {
  await cleanupAll()
  await closeSql()
})

/** Las tres actions de cobro de turno, con el estado del que parte cada una. */
const ACTIONS = [
  { name: 'addBookingChargeAction', status: 'confirmed', send: addBookingChargeAction },
  {
    name: 'completeAndChargeBookingAction',
    status: 'confirmed',
    send: completeAndChargeBookingAction,
  },
  { name: 'chargeDebtAction', status: 'completed', send: chargeDebtAction },
] as const

/** El cobro que entra desde el otro dispositivo, sin pasar de estado el turno. */
function otherDevice(status: 'confirmed' | 'completed', bookingId: string, amount: number) {
  const input = {
    bookingId,
    charges: [{ amount, method: 'transfer' as const }],
    clientIdempotencyKey: randomUUID(),
  }
  return status === 'completed' ? chargeDebtAction(input) : addBookingChargeAction(input)
}

describe.each(ACTIONS)('reintento de cobro con el saldo cambiado: $name', ({ status, send }) => {
  it('el primer envío no entró y otro dispositivo cobró en el medio → no anota nada', async () => {
    const { bookingId } = await setup(status)
    const other = await otherDevice(status, bookingId, HALF)
    expect(other.success).toBe(true)

    const retry = await send({
      bookingId,
      charges: [{ amount: HALF, method: 'cash' }],
      clientIdempotencyKey: randomUUID(),
      expectedPendingCents: PRICE,
    })

    expect(retry.success).toBe(false)
    expect(await caja(bookingId)).toEqual({ total: HALF, rows: 1 })
    expect(await bookingStatus(bookingId)).toBe(status)
  })

  it('el primer envío SÍ había entrado → contesta éxito aunque el saldo haya cambiado, sin duplicar', async () => {
    const { bookingId } = await setup(status)
    const input = {
      bookingId,
      charges: [
        { amount: 20_00, method: 'cash' as const },
        { amount: 30_00, method: 'transfer' as const },
      ],
      clientIdempotencyKey: randomUUID(),
    }
    expect((await send(input)).success).toBe(true)
    const after = await bookingStatus(bookingId)
    expect((await otherDevice(after as 'confirmed' | 'completed', bookingId, 10_00)).success).toBe(
      true,
    )

    const retry = await send({ ...input, expectedPendingCents: PRICE })

    expect(retry.success).toBe(true)
    expect(await caja(bookingId)).toEqual({ total: 60_00, rows: 3 })
  })

  it('el primer envío no entró y el saldo sigue igual → el reintento se registra', async () => {
    const { bookingId } = await setup(status)

    const retry = await send({
      bookingId,
      charges: [{ amount: HALF, method: 'cash' }],
      clientIdempotencyKey: randomUUID(),
      expectedPendingCents: PRICE,
    })

    expect(retry.success).toBe(true)
    expect(await caja(bookingId)).toEqual({ total: HALF, rows: 1 })
  })
})
