// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { CobrarVariosDialog } from '@/app/(admin)/dashboard/_components/CobrarVariosDialog'
import type { HoyCourt } from '@/app/(admin)/dashboard/_components/HoyChargeModal'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import type { BoardBooking } from '@/lib/dashboard/today-board'

/**
 * "Cobrar varios" con menos ruido (G8, docs/planning/2026-12-06-grilla-compu/): un solo
 * verde por tarjeta, "No pagó" como link al lado de "Otro monto", "Otro monto" de menos
 * pregunta por el resto (G9) y "Saldar varios" pasa al pie como "Elegir turnos".
 */
const NOW_MS = Date.parse('2026-09-18T00:05:00Z') // 21:05 ART

const COURTS: HoyCourt[] = [
  {
    id: 'c1',
    name: 'Cancha 1',
    status: 'online',
    capacity: 10,
    pricing: { rules: [] } as unknown as HoyCourt['pricing'],
  },
]

/** Turno ya jugado y sin cobrar: $ 60.000, 10 jugadores. */
function ended(): BoardBooking {
  return {
    id: 'b1',
    courtId: 'c1',
    date: '2026-09-17',
    timeStart: '20:00',
    timeEnd: '21:00',
    startsAtMs: Date.parse('2026-09-17T23:00:00Z'),
    endsAtMs: Date.parse('2026-09-18T00:00:00Z'),
    status: 'confirmed',
    type: 'spontaneous',
    guestName: 'Lucía Méndez',
    playerFirstName: null,
    playerLastName: null,
    priceSnapshot: 6_000_000,
    depositStatus: 'not_required',
    depositAmount: 0,
    totalPaid: 0,
    pending: 6_000_000,
  } as BoardBooking
}

function makeActions(): SlotPanelActions {
  const ok = () => vi.fn(async () => ({ success: true as const }))
  return {
    chargeDebtAction: ok(),
    completeAndChargeBookingAction: ok(),
    addBookingChargeAction: ok(),
    markNoShowAction: ok(),
    writeOffBookingAction: vi.fn(async () => ({ success: true as const, amount: 1_000_000 })),
    undoWriteOffAction: ok(),
  }
}

function renderDialog(actions: SlotPanelActions, onPickMany?: () => void) {
  const onClose = vi.fn()
  render(
    <CobrarVariosDialog
      bookings={[ended()]}
      courts={COURTS}
      nowMs={NOW_MS}
      actions={actions}
      onMutated={vi.fn()}
      onOpenBooking={vi.fn()}
      onClose={onClose}
      onPickMany={onPickMany}
    />,
  )
  return { onClose, card: screen.getByRole('group', { name: /Lucía Méndez/ }) }
}

afterEach(cleanup)

describe('Cobrar varios (G8)', () => {
  it('"No pagó" queda como link y "Pagó uno" deja de ser verde', () => {
    const { card } = renderDialog(makeActions())
    const noPago = within(card).getByRole('button', { name: 'No pagó' })
    // El link no lleva ícono ni ancho completo: es chico, al lado de "Otro monto".
    expect(noPago.querySelector('svg')).toBeNull()
    expect(noPago.className).not.toContain('w-full')
    const pagoUno = within(card).getByRole('button', { name: /Pagó uno/ })
    expect(pagoUno.className).toContain('border')
  })

  it('el pie "Elegir turnos" cierra y pasa a elegir turnos', () => {
    const onPickMany = vi.fn()
    renderDialog(makeActions(), onPickMany)
    fireEvent.click(screen.getByRole('button', { name: 'Elegir turnos' }))
    expect(onPickMany).toHaveBeenCalledTimes(1)
  })

  it('sin forma de saldar varios, no ofrece el pie', () => {
    renderDialog(makeActions())
    expect(screen.queryByRole('button', { name: 'Elegir turnos' })).toBeNull()
  })

  it('"Otro monto" de menos pregunta por el resto y "No los van a pagar" lo anota', async () => {
    const actions = makeActions()
    const { card } = renderDialog(actions)
    fireEvent.click(within(card).getByRole('button', { name: 'Otro monto' }))
    fireEvent.change(within(card).getByRole('textbox', { name: /Otro monto para/ }), {
      target: { value: '50000' },
    })

    expect(within(card).getByRole('group', { name: /que faltan/ })).toHaveTextContent(
      '¿Y los $ 10.000 que faltan?',
    )
    expect(within(card).getByRole('button', { name: 'Los cobro después' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    fireEvent.click(within(card).getByRole('button', { name: 'No los van a pagar' }))
    const slide = within(card).getByRole('button', {
      name: /Cobrar \$\s50\.000 · no pagó \$\s10\.000/,
    })
    fireEvent.click(slide)

    await waitFor(() =>
      expect(actions.writeOffBookingAction).toHaveBeenCalledWith({
        bookingId: 'b1',
        expectedPendingCents: 1_000_000,
      }),
    )
    expect(actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
      expect.objectContaining({ charges: [expect.objectContaining({ amount: 5_000_000 })] }),
    )
  })
})
