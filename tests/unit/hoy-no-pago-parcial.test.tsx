// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))

import { HoyChargeModal } from '@/app/(admin)/dashboard/_components/HoyChargeModal'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import { toast } from '@/hooks/use-toast'
import { booking, toGridBooking } from '@/test/fixtures/booking'
import { player } from '@/test/fixtures/player'

/**
 * "No pagó" de una parte (G9, docs/planning/2026-12-06-grilla-compu/): con un pago de
 * menos en un turno ya jugado aparece "¿Y los $ X que faltan?". "Los cobro después"
 * (de entrada) deja el turno debiendo como siempre; "No los van a pagar" cobra lo
 * puesto y anota el resto como "No pagó" en el mismo toque.
 */
function makeActions(overrides: Partial<SlotPanelActions> = {}): SlotPanelActions {
  return {
    chargeDebtAction: vi.fn(async () => ({ success: true as const })),
    completeAndChargeBookingAction: vi.fn(async () => ({ success: true as const })),
    addBookingChargeAction: vi.fn(async () => ({ success: true as const })),
    markNoShowAction: vi.fn(async () => ({ success: true as const })),
    writeOffBookingAction: vi.fn(async () => ({ success: true as const, amount: 400_000 })),
    undoWriteOffAction: vi.fn(async () => ({ success: true as const })),
    ...overrides,
  }
}

const COURTS = [
  {
    id: 'court-1',
    name: 'Cancha 1',
    status: 'online' as const,
    capacity: 10,
    pricing: { rules: [] } as never,
  },
]

// Con mouse: Enter en el monto cobra (con el dedo, lo que cierra el turno se desliza).
beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q === '(pointer: fine)',
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    onchange: null,
    dispatchEvent: () => false,
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.mocked(toast).mockClear()
})

function renderModal(actions: SlotPanelActions, { hasEnded = true, onWrittenOff = vi.fn() } = {}) {
  render(
    <HoyChargeModal
      booking={{
        ...toGridBooking(booking(), player()),
        priceSnapshot: 4_000_000,
        totalPaid: 0,
        pending: 4_000_000,
      }}
      courtName="Cancha 1"
      courts={COURTS}
      dayBookings={[]}
      daySlots={[]}
      nowMs={Date.now()}
      isRefreshing={false}
      onClose={vi.fn()}
      onMutated={vi.fn()}
      hasEnded={hasEnded}
      actions={actions}
      onWrittenOff={onWrittenOff}
    />,
  )
}

async function typeAmount(text: string) {
  const input = (await screen.findByRole('textbox', { name: 'Monto' })) as HTMLInputElement
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: text } })
  return input
}

describe('"¿Y los $ X que faltan?" en el cobro de un turno jugado', () => {
  it('con todo lo que falta no aparece', async () => {
    renderModal(makeActions())
    await screen.findByRole('textbox', { name: 'Monto' })
    expect(screen.queryByRole('group', { name: /que faltan/ })).toBeNull()
  })

  it('en un turno que todavía no se jugó no aparece', async () => {
    renderModal(makeActions(), { hasEnded: false })
    await typeAmount('36000')
    expect(screen.getByRole('button', { name: /Sumar pago de/ })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /que faltan/ })).toBeNull()
  })

  it('aparece con "Los cobro después" elegido, y así solo cobra lo puesto', async () => {
    const actions = makeActions()
    renderModal(actions)
    await typeAmount('36000')

    const box = screen.getByRole('group', { name: /que faltan/ })
    expect(box).toHaveTextContent('¿Y los $ 4.000 que faltan?')
    expect(screen.getByRole('button', { name: 'Los cobro después' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    fireEvent.click(screen.getByRole('button', { name: /Sumar pago de/ }))
    await waitFor(() =>
      expect(actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
        expect.objectContaining({ charges: [expect.objectContaining({ amount: 3_600_000 })] }),
      ),
    )
    expect(actions.writeOffBookingAction).not.toHaveBeenCalled()
  })

  it('"No los van a pagar" cobra lo puesto y anota el resto como "No pagó"', async () => {
    const actions = makeActions()
    const onWrittenOff = vi.fn()
    renderModal(actions, { onWrittenOff })
    const input = await typeAmount('36000')

    fireEvent.click(screen.getByRole('button', { name: 'No los van a pagar' }))
    expect(screen.getByText(/Cobrar \$\s36\.000 · no pagó \$\s4\.000/)).toBeInTheDocument()

    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() =>
      expect(actions.writeOffBookingAction).toHaveBeenCalledWith({
        bookingId: expect.any(String),
        expectedPendingCents: 400_000,
      }),
    )
    expect(actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
      expect.objectContaining({ charges: [expect.objectContaining({ amount: 3_600_000 })] }),
    )
    // Primero el cobro, después el "No pagó": el resto se calcula sobre lo que entró.
    const chargeOrder = vi.mocked(actions.completeAndChargeBookingAction).mock
      .invocationCallOrder[0]
    const writeOffOrder = vi.mocked(actions.writeOffBookingAction!).mock.invocationCallOrder[0]
    expect(chargeOrder).toBeLessThan(writeOffOrder ?? 0)
    expect(onWrittenOff).toHaveBeenCalledWith(expect.any(String), 400_000)
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringMatching(/Cobro registrado de \$\s36\.000 · No pagó \$\s4\.000/),
        action: expect.objectContaining({ label: 'Deshacer' }),
      }),
    )
  })

  it('si el cobro falla, no anota nada como "No pagó"', async () => {
    const actions = makeActions({
      completeAndChargeBookingAction: vi.fn(async () => ({
        success: false as const,
        error: 'El turno cambió.',
      })),
    })
    renderModal(actions)
    const input = await typeAmount('36000')
    fireEvent.click(screen.getByRole('button', { name: 'No los van a pagar' }))
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(await screen.findByText('El turno cambió.')).toBeInTheDocument()
    expect(actions.writeOffBookingAction).not.toHaveBeenCalled()
  })

  it('si el "No pagó" falla, lo cobrado queda y avisa que el resto sigue debiendo', async () => {
    const actions = makeActions({
      writeOffBookingAction: vi.fn(async () => ({
        success: false as const,
        error: 'El saldo cambió, revisá antes de marcar "No pagó".',
      })),
    })
    renderModal(actions)
    const input = await typeAmount('36000')
    fireEvent.click(screen.getByRole('button', { name: 'No los van a pagar' }))
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(
      await screen.findByText(/Se cobró \$\s36\.000, pero no pudimos anotar/),
    ).toBeInTheDocument()
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringMatching(/^Cobro registrado de \$\s36\.000$/),
      }),
    )
  })
  it('un cobro sin confirmar se reintenta diciendo que también anota el "No pagó"', async () => {
    const completeAndChargeBookingAction = vi
      .fn<SlotPanelActions['completeAndChargeBookingAction']>()
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockResolvedValue({ success: true })
    const actions = makeActions({ completeAndChargeBookingAction })
    renderModal(actions)
    const input = await typeAmount('36000')
    fireEvent.click(screen.getByRole('button', { name: 'No los van a pagar' }))
    fireEvent.keyDown(input, { key: 'Enter' })

    const retry = await screen.findByRole('button', {
      name: /Reintentar cobro de \$\s36\.000 y anotar \$\s4\.000 como No pagó/,
    })
    expect(actions.writeOffBookingAction).not.toHaveBeenCalled()

    fireEvent.click(retry)
    await waitFor(() =>
      expect(actions.writeOffBookingAction).toHaveBeenCalledWith({
        bookingId: expect.any(String),
        expectedPendingCents: 400_000,
      }),
    )
    // La misma clave: si el primero había entrado, no se cobra dos veces.
    const [first, second] = completeAndChargeBookingAction.mock.calls
    expect(second?.[0].clientIdempotencyKey).toBe(first?.[0].clientIdempotencyKey)
  })
})
