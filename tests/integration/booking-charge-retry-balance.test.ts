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
  settleBookingsBatchAction,
} from '@/app/(admin)/reservas/actions'
import { chargeDebtAction, writeOffBookingAction } from '@/app/(admin)/caja/deudas/actions'
import { WRITTEN_OFF_CHARGE_ERROR } from '@/modules/bookings/booking.write-off'
import { formatArs } from '@/lib/format'

const PRICE = 100_00
const HALF = 50_00
/** La plata del turno que veía la pantalla al primer envío: nada cobrado. */
const FIRST_SEND = { expectedPendingCents: PRICE, expectedPaidCents: 0 }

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

/** El rechazo que lee el staff: dice que no se anotó y cuánto falta ahora. */
function changedBalance(pendingCents: number) {
  const left = pendingCents > 0 ? `faltan ${formatArs(pendingCents)}` : 'el turno ya está pago'
  return {
    success: false,
    balanceChanged: true,
    error: `No anotamos este reintento: el saldo del turno cambió y ahora ${left}. Fijate en Caja si ese cobro ya figura antes de cobrar de nuevo.`,
  }
}

/** Hasta que algún pedido quede esperando el lock del turno. */
async function waitForLockWait() {
  for (let i = 0; i < 200; i++) {
    const [w] = await getSql()<{ n: string }[]>`
      SELECT COUNT(*)::text AS n FROM pg_stat_activity
      WHERE wait_event_type = 'Lock' AND query ILIKE '%FOR UPDATE%' AND pid <> pg_backend_pid()
    `
    if (Number(w!.n) > 0) return
    await new Promise((r) => setTimeout(r, 25))
  }
  throw new Error('el reintento nunca quedó esperando el lock del turno')
}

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
      ...FIRST_SEND,
    })

    expect(retry).toEqual(changedBalance(HALF))
    expect(await caja(bookingId)).toEqual({ total: HALF, rows: 1 })
    expect(await bookingStatus(bookingId)).toBe(status)
  })

  it('si en el medio se cobró todo → lo rechaza diciendo que ya no falta nada', async () => {
    const { bookingId } = await setup(status)
    expect((await otherDevice(status, bookingId, PRICE)).success).toBe(true)

    const retry = await send({
      bookingId,
      charges: [{ amount: HALF, method: 'cash' }],
      clientIdempotencyKey: randomUUID(),
      ...FIRST_SEND,
    })

    expect(retry).toEqual(changedBalance(0))
    expect(await caja(bookingId)).toEqual({ total: PRICE, rows: 1 })
  })

  it('si en el medio lo marcaron "ya estaba saldado" → no anota nada', async () => {
    const { bookingId } = await setup(status)
    const settled = await settleBookingsBatchAction({
      bookingIds: [bookingId],
      paymentOrigin: 'already_settled',
      amount: 0,
    })
    expect(settled.success).toBe(true)

    const retry = await send({
      bookingId,
      charges: [{ amount: HALF, method: 'cash' }],
      clientIdempotencyKey: randomUUID(),
      ...FIRST_SEND,
    })

    expect(retry).toEqual(changedBalance(0))
    expect(await caja(bookingId)).toEqual({ total: 0, rows: 0 })
  })

  it('el otro cobro todavía no commiteó cuando llega el reintento → lo espera y no anota nada', async () => {
    const { sql, tenantId, staffId, bookingId } = await setup(status)

    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    let lockTaken!: () => void
    const locked = new Promise<void>((r) => (lockTaken = r))

    // El cobro del otro dispositivo: tiene el turno bloqueado y ya insertó su
    // línea, pero no commiteó.
    const other = sql.begin(async (t) => {
      await t`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`
      await t`
        INSERT INTO cash_flows (tenant_id, type, category, amount, method, description,
          booking_id, registered_by, occurred_at, client_idempotency_key)
        VALUES (${tenantId}, 'income', 'booking', ${HALF}, 'transfer', 'Cobro de turno',
          ${bookingId}, ${staffId}, NOW(), ${`${randomUUID()}-0`})
      `
      lockTaken()
      await gate
    })
    await locked

    const retry = send({
      bookingId,
      charges: [{ amount: HALF, method: 'cash' }],
      clientIdempotencyKey: randomUUID(),
      ...FIRST_SEND,
    })
    await waitForLockWait()
    release()
    await other

    expect(await retry).toEqual(changedBalance(HALF))
    expect(await caja(bookingId)).toEqual({ total: HALF, rows: 1 })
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

    const retry = await send({ ...input, ...FIRST_SEND })

    expect(retry.success).toBe(true)
    expect(await caja(bookingId)).toEqual({ total: 60_00, rows: 3 })
  })

  it('el primer envío no entró y el saldo sigue igual → el reintento se registra', async () => {
    const { bookingId } = await setup(status)

    const retry = await send({
      bookingId,
      charges: [{ amount: HALF, method: 'cash' }],
      clientIdempotencyKey: randomUUID(),
      ...FIRST_SEND,
    })

    expect(retry.success).toBe(true)
    expect(await caja(bookingId)).toEqual({ total: HALF, rows: 1 })
  })
})

describe('reintento de cobro: estados que cambiaron en el medio', () => {
  /** El staff de los dos dispositivos puede ser la misma cuenta, o no. */
  it.each(['la misma cuenta', 'otra cuenta'])(
    'otro dispositivo (%s) terminó y cobró el turno → dice que cambió el saldo, no solo el estado',
    async (who) => {
      const { sql, tenantId, bookingId } = await setup('confirmed')
      if (who === 'otra cuenta') {
        const other = await createTestStaffUser(sql)
        await linkStaffToTenant(sql, tenantId, other.id)
        vi.mocked(requireOperatorStaff).mockResolvedValueOnce({
          ok: true,
          user: { staffUserId: other.id },
          tenant: { id: tenantId },
        } as never)
      }
      const done = await completeAndChargeBookingAction({
        bookingId,
        charges: [{ amount: HALF, method: 'transfer' }],
        clientIdempotencyKey: randomUUID(),
      })
      expect(done.success).toBe(true)

      const retry = await completeAndChargeBookingAction({
        bookingId,
        charges: [{ amount: HALF, method: 'cash' }],
        clientIdempotencyKey: randomUUID(),
        ...FIRST_SEND,
      })

      expect(retry).toEqual(changedBalance(HALF))
      expect(await caja(bookingId)).toEqual({ total: HALF, rows: 1 })
    },
  )

  // El precio de un turno solo se cambia mientras está confirmado.
  it.each(ACTIONS.filter((a) => a.status === 'confirmed'))(
    '$name: otro cobró todo y después subieron el precio por lo mismo → no anota nada',
    async ({ send }) => {
      const { sql, bookingId } = await setup('confirmed')
      expect((await otherDevice('confirmed', bookingId, PRICE)).success).toBe(true)
      await sql.begin(async (t) => {
        await t`SELECT set_config('app.booking_edit', 'on', true)`
        await t`UPDATE bookings SET price_snapshot = ${PRICE * 2} WHERE id = ${bookingId}`
      })

      // Falta lo mismo que al primer envío; lo cobrado delata el cobro del medio.
      const retry = await send({
        bookingId,
        charges: [{ amount: PRICE, method: 'cash' }],
        clientIdempotencyKey: randomUUID(),
        ...FIRST_SEND,
      })

      expect(retry).toEqual(changedBalance(PRICE))
      expect(await caja(bookingId)).toEqual({ total: PRICE, rows: 1 })
    },
  )

  it('si en el medio lo dieron por perdido → lo dice con ese nombre, no "pago"', async () => {
    const { bookingId } = await setup('completed')
    expect((await writeOffBookingAction({ bookingId, expectedPendingCents: PRICE })).success).toBe(
      true,
    )

    const retry = await chargeDebtAction({
      bookingId,
      charges: [{ amount: HALF, method: 'cash' }],
      clientIdempotencyKey: randomUUID(),
      ...FIRST_SEND,
    })

    expect(retry).toEqual({ success: false, balanceChanged: true, error: WRITTEN_OFF_CHARGE_ERROR })
    expect(await caja(bookingId)).toEqual({ total: 0, rows: 0 })
  })

  // Un turno jugado es terminal: cancelarlo solo se puede desde confirmado.
  it.each(ACTIONS.filter((a) => a.status === 'confirmed'))(
    '$name: un turno cancelado en el medio contesta por el estado, no por el saldo',
    async ({ send }) => {
      const { sql, bookingId } = await setup('confirmed')
      await sql`UPDATE bookings SET status = 'canceled_no_refund' WHERE id = ${bookingId}`

      const retry = await send({
        bookingId,
        charges: [{ amount: HALF, method: 'cash' }],
        clientIdempotencyKey: randomUUID(),
        ...FIRST_SEND,
      })

      expect(retry.success).toBe(false)
      expect(retry).not.toHaveProperty('balanceChanged')
      expect(await caja(bookingId)).toEqual({ total: 0, rows: 0 })
    },
  )
})
