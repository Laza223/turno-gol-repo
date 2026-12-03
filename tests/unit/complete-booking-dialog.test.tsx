// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import CompleteBookingDialog from '@/app/(admin)/reservas/CompleteBookingDialog'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

afterEach(cleanup)

const BOOKING = {
  id: 'b1',
  priceSnapshot: 2_000_000,
  depositAmount: 0,
  depositStatus: 'not_required',
  paymentMethod: null,
  guestName: 'Juan Pérez',
  guestPhone: '+54 9 11 5555-5555',
  chargesTotal: 0,
}

describe('"Dar por jugado" con saldo — sin nota libre (Ley 25.326, 2026-12-01)', () => {
  it('avisa el saldo y deja el WhatsApp, sin ningún campo para escribir', () => {
    render(
      <CompleteBookingDialog
        booking={BOOKING}
        label="Cancha 1 · 20:00"
        onClose={vi.fn()}
        completeAndChargeAction={vi.fn()}
      />,
    )
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText(/Falta cobrar/)).toBeInTheDocument()
    expect(dialog.getByRole('link', { name: 'WhatsApp' })).toBeInTheDocument()
    expect(dialog.queryByRole('textbox')).toBeNull()
  })

  it('al confirmar manda solo el turno y la clave, sin texto', async () => {
    const completeAndChargeAction = vi.fn(async () => ({ success: false as const, error: 'x' }))
    render(
      <CompleteBookingDialog
        booking={BOOKING}
        label="Cancha 1 · 20:00"
        onClose={vi.fn()}
        completeAndChargeAction={completeAndChargeAction}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dar por jugado (queda saldo)' }))

    await waitFor(() => expect(completeAndChargeAction).toHaveBeenCalledTimes(1))
    expect(completeAndChargeAction).toHaveBeenCalledWith({
      bookingId: 'b1',
      charges: [],
      clientIdempotencyKey: expect.any(String),
    })
  })
})
