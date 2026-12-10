// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
// El diálogo de Cuentas importa sus acciones en vez de recibirlas.
vi.mock('@/app/(admin)/caja/deudas/actions', () => ({
  chargeDebtAction: vi.fn(),
  writeOffBookingAction: vi.fn(),
  undoWriteOffAction: vi.fn(),
}))
vi.mock('@/app/(admin)/caja/cantina/actions', () => ({ settleTabAction: vi.fn() }))
vi.mock('@/app/(admin)/torneos/actions', () => ({ registerInscriptionPaymentAction: vi.fn() }))

import {
  clearSettlementAttempts,
  discardSettlement,
  sendSettlement,
} from '@/app/(admin)/abonados/unconfirmed-settlements'
import BookingActions from '@/app/(admin)/reservas/[id]/BookingActions'
import { useSlotCharges } from '@/components/booking/slot-panel/use-slot-charges'
import BookingCharges from '@/app/(admin)/reservas/[id]/BookingCharges'
import { chargeDebtAction } from '@/app/(admin)/caja/deudas/actions'
import { StreetMoneyChargeDialog } from '@/app/(admin)/caja/deudas/StreetMoneyChargeDialog'
import { BookingCard } from '@/components/booking/BookingCard'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import type { GridBooking } from '@/lib/booking/grid-cells'

/**
 * Un saldado de turno fijo (pack) salió y no se sabe si entró: su reintento puede
 * cobrar los turnos del fijo. Si en el medio se anota el cobro suelto de uno de esos
 * turnos, el reintento lo cobra de nuevo. Mientras el saldado esté en duda, los
 * turnos de ESE fijo no se cobran sueltos (el saldado no nombra turnos: traba por
 * fijo, no por turno).
 */
type ChargeAction = SlotPanelActions['addBookingChargeAction']

const FIJO = 'fijo-1'

function booking(abonadoId: string | null): GridBooking {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    courtId: '22222222-2222-4222-8222-222222222222',
    date: '2026-03-14',
    timeStart: '19:00',
    timeEnd: '20:00',
    status: 'confirmed',
    type: 'spontaneous',
    guestName: 'Juan Pérez',
    playerFirstName: null,
    playerLastName: null,
    priceSnapshot: 10_000_00,
    depositStatus: 'not_required',
    depositAmount: 0,
    totalPaid: 0,
    pending: 10_000_00,
    abonadoId,
  }
}

function renderCharges(abonadoId: string | null, add: ChargeAction) {
  render(
    <BookingCharges
      booking={booking(abonadoId)}
      charges={[]}
      chargesTotal={0}
      actions={{
        addBookingChargeAction: add,
        completeAndChargeBookingAction: vi.fn(),
        chargeDebtAction: vi.fn(),
        markNoShowAction: vi.fn(),
        settleTabAction: vi.fn(),
      }}
    />,
  )
}

async function settlementInDoubt(abonadoId: string) {
  await sendSettlement(
    { abonadoId, kind: 'pack', creditsTotal: 4, paymentOrigin: 'already_settled', amount: 0 },
    async () => {
      throw new TypeError('Failed to fetch')
    },
  )
}

afterEach(() => {
  cleanup()
  clearSettlementAttempts()
})

describe('saldado de un turno fijo en duda y cobro suelto de sus turnos', () => {
  it('no deja cobrar un turno de ese fijo', async () => {
    const add = vi.fn<ChargeAction>().mockResolvedValue({ success: true })
    await settlementInDoubt(FIJO)
    renderCharges(FIJO, add)

    expect(screen.queryByRole('button', { name: /^Cobrar/ })).toBeNull()
    expect(screen.getByText(/saldado sin confirmar/i)).toBeInTheDocument()
    expect(add).not.toHaveBeenCalled()
  })

  it('un turno de otro fijo (o sin fijo) se cobra igual', async () => {
    const add = vi.fn<ChargeAction>().mockResolvedValue({ success: true })
    await settlementInDoubt(FIJO)
    renderCharges('fijo-2', add)
    expect(screen.getByRole('button', { name: /^Cobrar/ })).toBeEnabled()
    cleanup()
    renderCharges(null, add)
    expect(screen.getByRole('button', { name: /^Cobrar/ })).toBeEnabled()
  })

  it('al descartar el saldado, el turno se vuelve a poder cobrar', async () => {
    const add = vi.fn<ChargeAction>().mockResolvedValue({ success: true })
    await settlementInDoubt(FIJO)
    renderCharges(FIJO, add)
    expect(screen.queryByRole('button', { name: /^Cobrar/ })).toBeNull()

    await act(async () => {
      discardSettlement(
        FIJO,
        () => {},
        () => {},
      )
    })
    expect(screen.getByRole('button', { name: /^Cobrar/ })).toBeEnabled()
  })

  it('aunque el formulario ya estuviera abierto, el hook no manda el cobro', async () => {
    const add = vi.fn<ChargeAction>().mockResolvedValue({ success: true })
    const { result } = renderHook(() =>
      useSlotCharges({
        booking: booking(FIJO),
        hasEnded: false,
        actions: { addBookingChargeAction: add } as unknown as SlotPanelActions,
        notifyMutated: vi.fn(),
      }),
    )
    await act(async () => {
      await settlementInDoubt(FIJO)
    })
    expect(result.current.settlementOpen).toBe(true)
    await act(async () => {
      result.current.submitPartialCharge(10_000_00, 'cash')
    })
    expect(add).not.toHaveBeenCalled()
  })

  it('"Marcar completada" (que también cobra) queda deshabilitada', async () => {
    await settlementInDoubt(FIJO)
    const props = {
      bookingId: '11111111-1111-4111-8111-111111111111',
      status: 'confirmed',
      type: 'spontaneous',
      depositStatus: 'not_required',
      depositAmount: 0,
      paymentMethod: null,
      bookingDate: '2026-03-14',
      timeStart: '19:00',
      startsAt: '2026-03-14T22:00:00Z',
      endsAt: '2026-03-14T23:00:00Z',
      cancellationPolicyHours: 24,
      priceSnapshot: 10_000_00,
      chargesTotal: 0,
      pendingCents: 10_000_00,
      guestName: 'Juan',
      guestPhone: null,
      playerName: null,
      playerPhone: null,
      completeAndChargeBookingAction: vi.fn(),
      markNoShowAction: vi.fn(),
      revertNoShowAction: vi.fn(),
      cancelBookingAction: vi.fn(),
    }
    render(<BookingActions {...props} abonadoId={FIJO} />)
    expect(screen.getByRole('button', { name: 'Marcar completada' })).toBeDisabled()
    cleanup()
    render(<BookingActions {...props} abonadoId="fijo-2" />)
    expect(screen.getByRole('button', { name: 'Marcar completada' })).toBeEnabled()
  })

  it('Caja > Cuentas tampoco cobra (ni da por perdido) un turno de ese fijo', async () => {
    await settlementInDoubt(FIJO)
    const row = {
      origin: 'booking',
      refId: 'b1',
      debtorName: 'Juan Pérez',
      pendingCents: 10_000_00,
      paidCents: 0,
      abonadoId: FIJO,
    }
    render(<StreetMoneyChargeDialog row={row as never} onClose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /^Cobrar/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^No pag/ })).toBeNull()
    expect(screen.getByText(/saldado sin confirmar/i)).toBeInTheDocument()
    cleanup()
    const other = { ...row, abonadoId: 'fijo-2' }
    render(<StreetMoneyChargeDialog row={other as never} onClose={vi.fn()} />)
    expect(screen.getAllByRole('button', { name: /^Cobrar/ }).length).toBeGreaterThan(0)
  })

  it.each([
    ['de ese fijo no se tilda', FIJO, 0],
    ['de otro fijo se tilda', 'fijo-2', 1],
  ])('en "Cobrar juntos" de la Grilla, un turno %s', async (_name, abonadoId, times) => {
    await settlementInDoubt(FIJO)
    const onToggle = vi.fn()
    render(
      <BookingCard
        booking={booking(abonadoId)}
        timeStart="19:00"
        isPast={false}
        col={0}
        row={0}
        courtName="Cancha 1"
        batchSelecting
        onToggleBatchSelect={onToggle}
      />,
    )
    fireEvent.click(screen.getByRole('button'))
    expect(onToggle).toHaveBeenCalledTimes(times)
  })

  it('un cobro que ya estaba en duda tampoco se reintenta mientras dure', async () => {
    const add = vi
      .fn<ChargeAction>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ success: true })
    const { result } = renderHook(() =>
      useSlotCharges({
        booking: booking(FIJO),
        hasEnded: false,
        actions: { addBookingChargeAction: add } as unknown as SlotPanelActions,
        notifyMutated: vi.fn(),
      }),
    )
    await act(async () => {
      result.current.submitPartialCharge(10_000_00, 'cash')
    })
    await waitFor(() => expect(result.current.retryTotal).toBe(10_000_00))
    await act(async () => {
      await settlementInDoubt(FIJO)
    })
    await act(async () => {
      result.current.retryUnconfirmedCharge()
    })
    expect(add).toHaveBeenCalledTimes(1)
  })

  it('en el detalle, ese reintento queda deshabilitado y se puede descartar', async () => {
    const add = vi.fn<ChargeAction>().mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderCharges(FIJO, add)
    fireEvent.click(screen.getByRole('button', { name: /^Cobrar/ }))
    const retry = await screen.findByRole('button', { name: /^Reintentar cobro de/ })
    await act(async () => {
      await settlementInDoubt(FIJO)
    })
    expect(retry).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Descartar' })).toBeEnabled()
  })

  it('en Caja > Cuentas ese reintento se esconde mientras dure', async () => {
    vi.mocked(chargeDebtAction).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const row = {
      origin: 'booking',
      refId: 'b1',
      debtorName: 'Juan Pérez',
      pendingCents: 10_000_00,
      paidCents: 0,
      abonadoId: FIJO,
    }
    render(<StreetMoneyChargeDialog row={row as never} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^Cobrar todo en efectivo/ }))
    await screen.findByRole('button', { name: 'Reintentar cobro' })
    await act(async () => {
      await settlementInDoubt(FIJO)
    })
    expect(screen.queryByRole('button', { name: 'Reintentar cobro' })).toBeNull()
    expect(screen.getByText(/saldado sin confirmar/i)).toBeInTheDocument()
  })
})
