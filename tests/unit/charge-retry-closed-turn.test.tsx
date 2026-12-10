// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { HoyChargeModal } from '@/app/(admin)/dashboard/_components/HoyChargeModal'
import BookingCharges from '@/app/(admin)/reservas/[id]/BookingCharges'
import type { BookingChargeEntry } from '@/components/booking/slot-panel/actions'
import {
  clearChargeAttempts,
  getChargeAttempt,
  publishOpenSettlements,
  setChargeAttempt,
} from '@/components/booking/slot-panel/unconfirmed-charges'
import { toast } from '@/hooks/use-toast'
import type { GridBooking } from '@/lib/booking/grid-cells'
import { rejectChangedBalance } from '@/shared/types/action-result'
import { booking, toGridBooking } from '@/test/fixtures/booking'
import { player } from '@/test/fixtures/player'

/**
 * Un cobro sin confirmar se reintenta o se descarta aunque al turno ya no se le pueda
 * cobrar: la cancha quedó paga (había entrado, o la cobraron desde otro dispositivo),
 * lo saldaron o lo marcaron ausente. Escondido, anular un pago contestaba "Primero
 * resolvé el cobro que quedó sin confirmar" sin dónde resolverlo.
 */

const PRICE = 2_400_000
const REASON = 'No anotamos este reintento: el saldo del turno cambió.'

const BASE: GridBooking = {
  ...toGridBooking(booking(), player()),
  status: 'completed',
  priceSnapshot: PRICE,
  depositAmount: 0,
  depositStatus: 'not_required',
}
const PAID: GridBooking = { ...BASE, totalPaid: PRICE, pending: 0 }
const SETTLED: GridBooking = {
  ...BASE,
  totalPaid: 0,
  pending: 0,
  settlementId: 's1',
  settlementOrigin: 'already_settled',
}
const NO_SHOW: GridBooking = { ...BASE, status: 'no_show', totalPaid: 0, pending: PRICE }

const PAYMENT: BookingChargeEntry = {
  id: 'cf1',
  amount: PRICE,
  method: 'cash',
  team: null,
  players: null,
  occurredAt: '2026-03-14T23:00:00.000Z',
  voidable: true,
}

function server(answer: object = { success: true }) {
  return {
    chargeDebtAction: vi.fn(async () => answer),
    completeAndChargeBookingAction: vi.fn(async () => answer),
    addBookingChargeAction: vi.fn(async () => answer),
    markNoShowAction: vi.fn(),
    settleTabAction: vi.fn(),
  }
}

function page(b: GridBooking, actions: object) {
  return render(
    <BookingCharges
      booking={b}
      charges={[]}
      chargesTotal={b.totalPaid ?? 0}
      actions={actions as never}
    />,
  )
}

function modal(b: GridBooking, actions: object) {
  return render(
    <HoyChargeModal
      booking={b}
      courtName="Cancha 1"
      courts={[]}
      dayBookings={[]}
      daySlots={[]}
      nowMs={Date.now()}
      isRefreshing={false}
      onClose={vi.fn()}
      onMutated={vi.fn()}
      hasEnded
      actions={actions as never}
    />,
  )
}

const RETRY = /^Reintentar cobro de/
const retryButton = () => screen.queryByRole('button', { name: RETRY })
const clickRetry = () => fireEvent.click(screen.getByRole('button', { name: RETRY }))
const VOID = /^Anular pago de/

beforeEach(() => {
  vi.clearAllMocks()
  clearChargeAttempts()
  // Un cobro de todo el turno que salió y cuya respuesta no volvió.
  setChargeAttempt(BASE.id, {
    key: 'k1',
    charges: [{ amount: PRICE, method: 'cash' }],
    total: PRICE,
    legs: [],
    owed: PRICE,
    paid: 0,
    sending: false,
    inDoubt: true,
    rejection: null,
  })
})
afterEach(cleanup)

const SAME_CHARGE = {
  bookingId: BASE.id,
  charges: [{ amount: PRICE, method: 'cash' }],
  clientIdempotencyKey: 'k1',
  expectedPendingCents: PRICE,
  expectedPaidCents: 0,
}

describe.each([
  {
    screenName: '/reservas/[id], turno jugado y ya pago',
    open: page,
    b: PAID,
    retriedBy: 'chargeDebtAction',
  },
  {
    screenName: '/reservas/[id], turno confirmado y ya pago',
    open: page,
    b: { ...PAID, status: 'confirmed' },
    retriedBy: 'addBookingChargeAction',
  },
  {
    screenName: '/reservas/[id], turno saldado',
    open: page,
    b: SETTLED,
    retriedBy: 'chargeDebtAction',
  },
  {
    screenName: 'modal de Hoy y Grilla, turno saldado',
    open: modal,
    b: SETTLED,
    retriedBy: 'chargeDebtAction',
  },
  {
    screenName: 'modal de Hoy y Grilla, turno marcado ausente',
    open: modal,
    b: NO_SHOW,
    retriedBy: 'addBookingChargeAction',
  },
] as const)('$screenName, con un cobro sin confirmar', ({ open, b, retriedBy }) => {
  it('reintenta el mismo cobro y, si había entrado, es éxito', async () => {
    const actions = server()
    open(b, actions)

    clickRetry()

    await waitFor(() => expect(retryButton()).toBeNull())
    expect(actions[retriedBy]).toHaveBeenCalledExactlyOnceWith(SAME_CHARGE)
    expect(toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ variant: 'success' }))
    expect(getChargeAttempt(b.id)).toBeNull()
  })

  it('si no había entrado, sale el aviso del servidor', async () => {
    open(b, server(rejectChangedBalance(REASON)))

    clickRetry()

    await waitFor(() => expect(retryButton()).toBeNull())
    expect(toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: REASON, variant: 'destructive' }),
    )
    expect(getChargeAttempt(b.id)).toBeNull()
  })

  it('se puede descartar sin mandar nada', () => {
    const actions = server()
    open(b, actions)

    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))

    expect(retryButton()).toBeNull()
    expect(getChargeAttempt(b.id)).toBeNull()
    expect(actions[retriedBy]).not.toHaveBeenCalled()
  })
})

describe('un turno que no admite cobros nuevos', () => {
  it('muestra por qué no entró el reintento y lo da por resuelto', async () => {
    const error = 'No se puede cobrar una reserva en este estado.'
    modal(NO_SHOW, server({ success: false, error }))

    clickRetry()

    expect(await screen.findByText(error)).toBeInTheDocument()
    expect(retryButton()).toBeNull()
    expect(getChargeAttempt(NO_SHOW.id)).toBeNull()
  })
})

describe('con un saldado del turno fijo también sin confirmar', () => {
  afterEach(() => publishOpenSettlements([]))

  // Ese saldado traba los cobros sueltos porque podrían sumar plata dos veces; sin nada
  // que cobrar el reintento no suma, y trabarlo dejaría un botón que no hace nada.
  it.each([
    ['/reservas/[id]', page],
    ['el modal de Hoy y Grilla', modal],
  ])('en %s el reintento de un turno ya pago sale igual', async (_name, open) => {
    publishOpenSettlements(['fijo-1'])
    const actions = server()
    open({ ...PAID, abonadoId: 'fijo-1' }, actions)

    clickRetry()

    await waitFor(() => expect(retryButton()).toBeNull())
    expect(actions.chargeDebtAction).toHaveBeenCalledExactlyOnceWith(SAME_CHARGE)
  })
})

describe('anular un pago con un cobro sin confirmar', () => {
  it.each([
    ['/reservas/[id]', page],
    ['el modal de Hoy y Grilla', modal],
  ])('en %s la × espera, y descartado el cobro se puede anular', async (_name, open) => {
    const voidBookingChargeAction = vi.fn(async () => ({ success: true, amount: PRICE }))
    open(PAID, {
      ...server(),
      listBookingChargesAction: vi.fn(async () => ({ success: true, charges: [PAYMENT] })),
      voidBookingChargeAction,
    })
    expect(await screen.findByRole('button', { name: VOID })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(screen.getByRole('button', { name: VOID })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: VOID }))
    fireEvent.click(await screen.findByRole('button', { name: 'Anular pago' }))

    await waitFor(() =>
      expect(voidBookingChargeAction).toHaveBeenCalledExactlyOnceWith({
        bookingId: PAID.id,
        cashFlowId: PAYMENT.id,
      }),
    )
  })
})
