/**
 * El primer aviso de MercadoPago queda en la fila de `bookings.payment_id` aunque
 * sea un rechazo: el pago aprobado posterior va en otra fila. La devolución de la
 * cancelación tiene que colgar del aprobado, o el aviso `refunded` no la salda.
 */
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/db/audit', () => ({ insertAuditLog: vi.fn(), insertSystemAuditLog: vi.fn() }))
vi.mock('@/modules/notifications/notification.service', () => ({
  enqueueNotification: vi.fn(),
  enqueueTenantOwnerNotification: vi.fn(),
}))
vi.mock('@/shared/cache/slots-cache', () => ({ invalidateAvailSearch: vi.fn() }))
vi.mock('@/modules/bookings/booking.mappers', () => ({ rowToBookingRow: (r: unknown) => r }))
vi.mock('@/shared/observability', () => ({
  track: { booking: vi.fn(), payment: vi.fn(), webhook: vi.fn() },
}))
vi.mock('@/lib/sentry', () => ({ captureMessage: vi.fn() }))

import { cancelByAdmin } from '@/modules/bookings/booking.cancellation'

type Payment = {
  id: string
  type: 'deposit' | 'refund'
  status: string
  amount: number
  mpPaymentId: string | null
  description: string | null
}

const BOOKING = '11111111-1111-4111-8111-111111111111'
const AMOUNT = 300_000

const deposit = (id: string, status: string): Payment => ({
  id,
  type: 'deposit',
  status,
  amount: AMOUNT,
  mpPaymentId: `mp-${id}`,
  description: null,
})

const refundOf = (paymentId: string): Payment => ({
  id: `refund-${paymentId}`,
  type: 'refund',
  status: 'pending',
  amount: AMOUNT,
  mpPaymentId: null,
  description: `Refund of ${paymentId}`,
})

/** Base en memoria: contesta cada consulta según lo que pide. */
function fakeTx(payments: Payment[]) {
  const inserted: Array<{ description: string; amount: number; method: string }> = []
  const booking = {
    id: BOOKING,
    tenant_id: 'tenant-1',
    court_id: 'court-1',
    player_id: null,
    abonado_id: null,
    settlement_id: null,
    status: 'confirmed',
    deposit_status: 'paid',
    deposit_amount: AMOUNT,
    payment_id: 'first',
    payment_method: 'mercadopago',
    date: '2027-03-10',
    starts_at: new Date(Date.now() + 72 * 3_600_000),
    ends_at: new Date(Date.now() + 73 * 3_600_000),
  }
  const hasRefund = (paymentId: unknown) =>
    payments.some((p) => p.description === `Refund of ${String(paymentId)}`)
  const execute = async (query: SQL) => {
    const { sql, params } = new PgDialect().sqlToQuery(query)
    if (sql.includes('FROM bookings') && sql.includes('FOR UPDATE')) return [booking]
    if (sql.includes('AS refunded')) {
      return payments
        .filter((p) => p.type === 'deposit' && p.status === 'approved')
        .map((p) => ({ id: p.id, amount: p.amount, refunded: hasRefund(p.id) }))
    }
    if (sql.includes('FROM payments') && sql.includes('FOR UPDATE')) {
      return payments.filter((p) => p.id === params[0]).map((p) => ({ ...p, bookingId: BOOKING }))
    }
    if (sql.includes('SUM(amount)')) {
      return [{ total: payments.filter((p) => params.includes(p.description)).length * AMOUNT }]
    }
    if (sql.includes('FROM payments r')) {
      return payments.filter((p) => p.type === 'refund')
    }
    return []
  }
  const tx = {
    execute,
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => [{ status: 'active', settings: {} }] }) }),
    }),
    insert: () => ({
      values: (v: { description: string; amount: number; method: string }) => {
        inserted.push(v)
        return { returning: async () => [{ id: 'new-refund' }] }
      },
    }),
    update: () => ({ set: () => ({ where: () => ({ returning: async () => [booking] }) }) }),
  }
  return { tx: tx as never, inserted }
}

async function cancel(payments: Payment[]) {
  const { tx, inserted } = fakeTx(payments)
  await cancelByAdmin(BOOKING, 'staff-1', 'other', 'complejo', tx)
  return inserted.map(({ description, amount, method }) => ({ description, amount, method }))
}

const expected = (paymentId: string) => ({
  description: `Refund of ${paymentId}`,
  amount: AMOUNT,
  method: 'mercadopago',
})

beforeEach(() => vi.clearAllMocks())

describe('devolución al cancelar cuando el primer intento de pago no salió', () => {
  it.each(['rejected', 'pending', 'in_process'])(
    'primer intento %s: cuelga del pago aprobado, no queda como manual',
    async (status) => {
      const inserted = await cancel([deposit('first', status), deposit('paid', 'approved')])
      expect(inserted).toEqual([expected('paid')])
    },
  )

  it('con un segundo pago ya a devolver, también se anota la seña original', async () => {
    const inserted = await cancel([
      deposit('first', 'rejected'),
      deposit('paid', 'approved'),
      deposit('twice', 'approved'),
      refundOf('twice'),
    ])
    expect(inserted).toEqual([expected('paid')])
  })

  it('si el que ya tiene devolución es el de `payment_id`, anota el otro', async () => {
    const inserted = await cancel([
      deposit('first', 'approved'),
      deposit('paid', 'approved'),
      refundOf('first'),
    ])
    expect(inserted).toEqual([expected('paid')])
  })

  it('con un solo pago aprobado en `payment_id` anota ese', async () => {
    expect(await cancel([deposit('first', 'approved')])).toEqual([expected('first')])
  })

  it('si todos los pagos aprobados ya tienen devolución, no anota otra', async () => {
    const inserted = await cancel([
      deposit('first', 'rejected'),
      deposit('paid', 'approved'),
      refundOf('paid'),
    ])
    expect(inserted).toEqual([])
  })

  it('sin ningún pago aprobado sigue la devolución manual', async () => {
    const inserted = await cancel([deposit('first', 'rejected')])
    expect(inserted).toEqual([
      { description: `Manual refund of booking ${BOOKING}`, amount: AMOUNT, method: 'other' },
    ])
  })
})
