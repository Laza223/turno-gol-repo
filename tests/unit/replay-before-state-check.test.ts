import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import type * as BookingService from '@/modules/bookings/booking.service'
import type * as CashflowService from '@/modules/cashflow/cashflow.service'

// Un envío que YA entró, con la respuesta perdida, se reintenta con la misma
// clave. Si el chequeo de estado (del turno, del stock) corre antes que el de la
// clave, el reintento sale rechazado como si nada hubiera entrado, y además no
// hay forma de que ese reintento se resuelva: el estado no vuelve atrás.

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/modules/staff/guards', () => ({
  requireOperatorStaff: vi.fn(),
  requireAdminStaffAction: vi.fn(),
}))
vi.mock('@/shared/rate-limit/server-action', () => ({ adminRateLimited: vi.fn() }))
vi.mock('@/shared/db/client', () => ({ withTenantContext: vi.fn(), getDb: vi.fn() }))
vi.mock('@/modules/cashflow/cashflow.service', async (importOriginal) => ({
  ...(await importOriginal<typeof CashflowService>()),
  createCashFlow: vi.fn(),
  chargeSplitPayment: vi.fn(),
}))
// `findCompletionReplay` REAL; solo `completeBooking` imita su regla: un turno
// que ya no está confirmado no se completa.
vi.mock('@/modules/bookings/booking.service', async (importOriginal) => {
  const { BookingNotInConfirmedError } = await import('@/modules/bookings/booking.errors')
  return {
    ...(await importOriginal<typeof BookingService>()),
    completeBooking: vi.fn(async (bookingId: string) => {
      throw new BookingNotInConfirmedError(bookingId)
    }),
  }
})

import { chargeDebtAction } from '@/app/(admin)/caja/deudas/actions'
import {
  addBookingChargeAction,
  completeAndChargeBookingAction,
} from '@/app/(admin)/reservas/actions'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { adminRateLimited } from '@/shared/rate-limit/server-action'
import { withTenantContext, type DbTx } from '@/shared/db/client'
import { createCashFlow } from '@/modules/cashflow/cashflow.service'
import { registerExit } from '@/modules/canteen/stock.service'
import { InsufficientStockError } from '@/modules/canteen/canteen.errors'

const BOOKING_ID = '11111111-1111-4111-8111-111111111111'
const KEY = '33333333-3333-4333-8333-333333333333'
const CHARGES = [{ amount: 6_000_00, method: 'cash' as const }]
const REGISTERED = {
  key: `${KEY}-0`,
  amount: 6_000_00,
  method: 'cash',
  bookingTeam: null,
  bookingId: BOOKING_ID,
}

/** tx que contesta según lo que se le pregunta, no según el orden. */
function fakeTx(opts: { status: string; registered: boolean; registeredFor?: string }) {
  const dialect = new PgDialect()
  const booking = {
    id: BOOKING_ID,
    status: opts.status,
    type: 'spontaneous',
    priceSnapshot: 24_000_00,
    depositAmount: 0,
    depositStatus: 'not_required',
    settlementId: null,
    completedByStaff: 'staff-otro',
  }
  const tx = {
    execute: vi.fn(async (query: SQL) => {
      const text = dialect.sqlToQuery(query).sql
      if (text.includes('client_idempotency_key'))
        return opts.registered
          ? [{ ...REGISTERED, bookingId: opts.registeredFor ?? BOOKING_ID }]
          : []
      if (text.includes('FROM bookings')) return [booking]
      return []
    }),
    select: () => ({
      from: () => ({ where: () => ({ limit: () => ({ for: async () => [booking] }) }) }),
    }),
  }
  vi.mocked(withTenantContext).mockImplementation((async (
    _id: string,
    cb: (t: never) => Promise<unknown>,
  ) => cb(tx as never)) as never)
  return tx
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireOperatorStaff).mockResolvedValue({
    ok: true,
    user: { staffUserId: 'staff-1' },
    tenant: { id: 'tenant-1' },
  } as never)
  vi.mocked(adminRateLimited).mockResolvedValue(null as never)
  vi.mocked(createCashFlow).mockResolvedValue({ id: 'cf-1' } as never)
})

const input = { bookingId: BOOKING_ID, charges: CHARGES, clientIdempotencyKey: KEY }

describe.each([
  ['saldar un turno jugado', chargeDebtAction, 'no_show'],
  ['adelantar un cobro', addBookingChargeAction, 'canceled_no_refund'],
  ['terminar y cobrar', completeAndChargeBookingAction, 'no_show'],
] as const)('%s: el turno cambió de estado después', (_label, action, status) => {
  it('el reintento de un cobro que ya entró contesta éxito', async () => {
    fakeTx({ status, registered: true })
    expect(await action(input)).toMatchObject({ success: true })
  })

  it('un cobro que NO entró se sigue rechazando', async () => {
    fakeTx({ status, registered: false })
    expect(await action(input)).toMatchObject({ success: false })
    expect(vi.mocked(createCashFlow)).not.toHaveBeenCalled()
  })
})

it('terminar y cobrar: la clave registrada contra OTRO turno no pasa por reintento', async () => {
  fakeTx({
    status: 'canceled_no_refund',
    registered: true,
    registeredFor: '22222222-2222-4222-8222-222222222222',
  })
  expect(await completeAndChargeBookingAction(input)).toMatchObject({ success: false })
  expect(vi.mocked(createCashFlow)).not.toHaveBeenCalled()
})

describe('registerExit: la salida que ya entró dejó menos stock del que pide', () => {
  const exit = {
    productId: '44444444-4444-4444-8444-444444444444',
    units: 6,
    reason: 'waste' as const,
    note: 'latas vencidas',
    clientIdempotencyKey: KEY,
  }

  function stockTx(registered: boolean) {
    const dialect = new PgDialect()
    return {
      execute: vi.fn(async (query: SQL) => {
        const text = dialect.sqlToQuery(query).sql
        if (text.includes('FROM canteen_products'))
          return [{ id: exit.productId, name: 'Agua', stock: 4 }]
        if (text.includes('FROM stock_movements')) return registered ? [{ id: 'mov-1' }] : []
        return []
      }),
    } as unknown as DbTx
  }

  it('el reintento contesta que ya estaba', async () => {
    await expect(registerExit('tenant-1', 'staff-1', exit, stockTx(true))).resolves.toEqual({
      duplicate: true,
    })
  })

  it('una salida nueva sin stock se sigue rechazando', async () => {
    await expect(registerExit('tenant-1', 'staff-1', exit, stockTx(false))).rejects.toBeInstanceOf(
      InsufficientStockError,
    )
  })
})
