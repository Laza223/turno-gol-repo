import { beforeEach, describe, expect, it, vi } from 'vitest'

// El servicio detrás de `cancelMyBookingAction`: resultado tipado, sin `revalidatePath`, `after` ni
// textos. La action (mensajes, revalidación y despacho de mails) la cubre
// `mis-reservas-cancel-action.test.ts`; acá se mira lo que el servicio le entrega a cualquier llamador.

const { preRow, inTenantTx, cancelByPlayer } = vi.hoisted(() => ({
  preRow: { current: undefined as unknown },
  // `true` mientras corre el callback de `withTenantContext`.
  inTenantTx: { current: false },
  cancelByPlayer: vi.fn(),
}))

vi.mock('@/shared/db/client', () => ({
  withPlayerContext: async (_id: string, run: (tx: unknown) => unknown) =>
    run({ execute: async () => (preRow.current ? [preRow.current] : []) }),
  withTenantContext: async (_id: string, run: (tx: unknown) => unknown) => {
    inTenantTx.current = true
    try {
      return await run({})
    } finally {
      inTenantTx.current = false
    }
  },
}))
vi.mock('@/modules/bookings/booking.cancellation', () => ({ cancelByPlayer }))

import { cancelBookingForPlayer } from '@/modules/bookings/booking.player-cancel'
import {
  BookingAlreadyEndedError,
  BookingNotCancelableError,
  BookingNotInConfirmedError,
  BookingNotOwnedByPlayerError,
  TenantInactiveError,
} from '@/modules/bookings/booking.errors'

const BOOKING = '11111111-1111-1111-1111-111111111111'
const run = () =>
  cancelBookingForPlayer({ bookingId: BOOKING, playerId: 'p1', reasonCode: 'other' })

/** Una fila de `bookings` con TODOS los campos, incluidos los internos del staff. */
const fullRow = (status: string) => ({
  id: BOOKING,
  status,
  date: new Date('2026-08-20'),
  timeStart: '10:00:00',
  timeEnd: '11:00:00',
  depositStatus: 'refunded',
  depositAmount: 150000,
  priceSnapshot: 500000,
  canceledReason: null,
  canceledAt: new Date('2026-08-19'),
  notesInternal: 'dato del staff',
  createdByStaff: 'staff-1',
  guestPhone: '1155550000',
})

beforeEach(() => {
  vi.clearAllMocks()
  inTenantTx.current = false
  preRow.current = {
    tenant_id: 'tenant-1',
    deposit_status: 'paid',
    deposit_amount: 150000,
    tenant_name: 'Complejo Norte',
    tenant_phone: '+54 9 2323 346976',
    tenant_whatsapp: null,
    tenant_email: 'contacto@complejo.test',
  }
})

describe('cancelBookingForPlayer', () => {
  it('reserva que el jugador no ve (ajena o inexistente): not_found, sin cancelar', async () => {
    preRow.current = undefined
    expect(await run()).toEqual({ ok: false, reason: 'not_found' })
    expect(cancelByPlayer).not.toHaveBeenCalled()
  })

  it('cancela bajo el contexto del complejo de la reserva y pasa los datos tal cual', async () => {
    let inTx: boolean | null = null
    cancelByPlayer.mockImplementation(async () => {
      inTx = inTenantTx.current
      return { booking: fullRow('canceled_no_refund'), notificationIds: ['n1'] }
    })
    await run()
    expect(inTx).toBe(true)
    expect(cancelByPlayer).toHaveBeenCalledWith(BOOKING, 'p1', 'other', expect.anything())
  })

  it('devuelve solo la vista reducida de la reserva: nada interno del staff ni el precio', async () => {
    cancelByPlayer.mockResolvedValue({
      booking: fullRow('canceled_no_refund'),
      notificationIds: [],
    })
    const r = await run()
    if (!r.ok) throw new Error('esperaba éxito')
    expect(Object.keys(r.booking).sort()).toEqual([
      'canceledAt',
      'canceledReason',
      'date',
      'depositAmount',
      'depositStatus',
      'id',
      'status',
      'timeEnd',
      'timeStart',
    ])
  })

  it('con devolución: arma el contacto del complejo y devuelve los ids de mail para despachar después', async () => {
    cancelByPlayer.mockResolvedValue({
      booking: fullRow('canceled_refunded'),
      notificationIds: ['n1', 'n2'],
    })
    expect(await run()).toMatchObject({
      ok: true,
      replayed: false,
      tenantId: 'tenant-1',
      notificationIds: ['n1', 'n2'],
      refund: {
        amountCents: 150000,
        state: 'pending',
        settledMethod: null,
        settledAt: null,
        bookingCode: '11111111',
        dateLabel: '20/08',
        timeLabel: '10:00',
        tenantName: 'Complejo Norte',
        tenantWhatsapp: null,
        tenantPhone: '+54 9 2323 346976',
        tenantEmail: 'contacto@complejo.test',
      },
    })
  })

  it('fuera de política (sin devolución): sin refund, pero igual los mails', async () => {
    cancelByPlayer.mockResolvedValue({
      booking: fullRow('canceled_no_refund'),
      notificationIds: ['n1'],
    })
    const r = await run()
    expect(r).toMatchObject({ ok: true, refund: null, notificationIds: ['n1'] })
  })

  it('reintento de una cancelación ya hecha: éxito sin mails ni aviso de devolución', async () => {
    // Aunque el estado sea `canceled_refunded`: la lista ya muestra el estado real de la devolución.
    cancelByPlayer.mockResolvedValue({
      booking: fullRow('canceled_refunded'),
      notificationIds: ['n1'],
      replayed: true,
    })
    expect(await run()).toMatchObject({
      ok: true,
      replayed: true,
      notificationIds: [],
      refund: null,
    })
  })

  describe('errores de negocio → resultado', () => {
    it('reserva de otro jugador', async () => {
      cancelByPlayer.mockRejectedValue(new BookingNotOwnedByPlayerError(BOOKING, 'p1'))
      expect(await run()).toEqual({ ok: false, reason: 'not_owned' })
    })

    it('estado que no se cancela, con el detalle de qué le pasó', async () => {
      cancelByPlayer.mockRejectedValue(new BookingNotCancelableError(BOOKING, 'completed', 'admin'))
      expect(await run()).toEqual({
        ok: false,
        reason: 'not_cancelable',
        state: { status: 'completed', canceledBy: 'admin' },
      })
    })

    it('no está confirmada, sin más detalle', async () => {
      cancelByPlayer.mockRejectedValue(new BookingNotInConfirmedError(BOOKING))
      expect(await run()).toEqual({ ok: false, reason: 'not_cancelable', state: null })
    })

    it('el turno ya terminó', async () => {
      cancelByPlayer.mockRejectedValue(new BookingAlreadyEndedError(BOOKING))
      expect(await run()).toEqual({ ok: false, reason: 'already_ended' })
    })

    it('complejo inactivo', async () => {
      cancelByPlayer.mockRejectedValue(new TenantInactiveError('tenant-1', 'blocked'))
      expect(await run()).toEqual({ ok: false, reason: 'tenant_inactive' })
    })
  })

  it('un error inesperado se propaga (el catch está afuera de la transacción: la tx hace rollback)', async () => {
    cancelByPlayer.mockRejectedValue(new Error('se cayó la base'))
    await expect(run()).rejects.toThrow('se cayó la base')
    expect(inTenantTx.current).toBe(false)
  })
})
