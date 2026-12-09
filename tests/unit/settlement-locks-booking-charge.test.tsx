// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import {
  clearSettlementAttempts,
  discardSettlement,
  sendSettlement,
} from '@/app/(admin)/abonados/unconfirmed-settlements'
import BookingCharges from '@/app/(admin)/reservas/[id]/BookingCharges'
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
    fireEvent.click(screen.getByRole('button', { name: /^Cobrar/ }))
  })
})
