// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { Component, type ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BatchSettlementDialog } from '@/components/booking/grid/BatchSettlementDialog'
import { formatArs } from '@/lib/format'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type {
  SettleBookingsBatchInput,
  SettlementActionResult,
} from '@/modules/settlements/settlement.types'

type SettleAction = (input: SettleBookingsBatchInput) => Promise<SettlementActionResult>

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))

// El borde de error de la pantalla: si un corte de red llega hasta acá, la grilla entera se cambia
// por la pantalla de error.
class Boundary extends Component<{ children: ReactNode }, { caught: string | null }> {
  state = { caught: null as string | null }
  static getDerivedStateFromError(e: Error) {
    return { caught: e.message }
  }
  render() {
    return this.state.caught ? <p>PANTALLA DE ERROR {this.state.caught}</p> : this.props.children
  }
}

const CHANGED =
  'No anotamos el cobro. El saldo de estos turnos cambió y ahora faltan $ 50. Fijate en Caja qué ya entró antes de cobrar de nuevo.'

function booking(id: string, price: number, paid: number): GridBooking {
  return {
    id,
    courtId: 'c1',
    timeStart: '10:00',
    priceSnapshot: price,
    totalPaid: paid,
    pending: price - paid,
    guestName: 'Equipo',
  } as unknown as GridBooking
}

function settledOutcome(): SettlementActionResult {
  return { success: true, settlement: {} as never, coveredBookingIds: [] }
}

function mount(opts: {
  bookings: GridBooking[]
  settleAction: (input: SettleBookingsBatchInput) => Promise<SettlementActionResult>
  onSuccess?: () => void
  onStale?: () => void
}) {
  return render(
    <Boundary>
      <BatchSettlementDialog
        bookings={opts.bookings}
        courts={[]}
        settleAction={opts.settleAction}
        onClose={() => {}}
        onSuccess={opts.onSuccess ?? (() => {})}
        {...(opts.onStale ? { onStale: opts.onStale } : {})}
      />
    </Boundary>,
  )
}

const slide = () => fireEvent.click(screen.getByRole('button', { name: /^Cobrar/ }))

describe('"Cobrar juntos": manda lo que el staff vio', () => {
  it('con el cobro va lo que faltaba y lo ya cobrado de todos los turnos', async () => {
    const settleAction = vi.fn<SettleAction>(async () => settledOutcome())
    mount({
      bookings: [booking('a', 100_00, 40_00), booking('b', 100_00, 0)],
      settleAction,
    })

    slide()

    await waitFor(() => expect(settleAction).toHaveBeenCalledTimes(1))
    expect(settleAction.mock.calls[0]![0]).toMatchObject({
      paymentOrigin: 'caja',
      amount: 160_00,
      expectedPendingCents: 160_00,
      expectedPaidCents: 40_00,
    })
  })

  it('"Ya estaban saldados" no manda nada para comparar: no mueve Caja', async () => {
    const settleAction = vi.fn<SettleAction>(async () => settledOutcome())
    mount({ bookings: [booking('a', 100_00, 100_00)], settleAction })

    fireEvent.click(screen.getByRole('button', { name: /Marcar saldados/ }))

    await waitFor(() => expect(settleAction).toHaveBeenCalledTimes(1))
    const sent = settleAction.mock.calls[0]![0]
    expect(sent.paymentOrigin).toBe('already_settled')
    expect(sent).not.toHaveProperty('expectedPendingCents')
  })
})

describe('"Cobrar juntos": el saldo cambió mientras la ventana estaba abierta', () => {
  it('muestra el aviso, pone el saldo de ahora, pide la grilla al día y deja volver a deslizar', async () => {
    const onStale = vi.fn()
    const onSuccess = vi.fn()
    const settleAction = vi
      .fn<(input: SettleBookingsBatchInput) => Promise<SettlementActionResult>>()
      .mockResolvedValueOnce({
        success: false,
        error: CHANGED,
        changedBalance: { pendingCents: 50_00, paidCents: 50_00 },
      })
      .mockResolvedValueOnce(settledOutcome())
    mount({ bookings: [booking('a', 100_00, 0)], settleAction, onStale, onSuccess })

    slide()

    expect(await screen.findByText(CHANGED)).toBeInTheDocument()
    expect(onStale).toHaveBeenCalledTimes(1)
    expect(onSuccess).not.toHaveBeenCalled()
    // El monto pasó al saldo de ahora: el botón dice lo que se va a cobrar.
    expect(screen.getByRole('button', { name: /^Cobrar/ }).textContent).toContain(formatArs(50_00))

    slide()

    await waitFor(() => expect(settleAction).toHaveBeenCalledTimes(2))
    const [first, second] = settleAction.mock.calls.map((c) => c[0])
    expect(first).toMatchObject({
      amount: 100_00,
      expectedPendingCents: 100_00,
      expectedPaidCents: 0,
    })
    expect(second).toMatchObject({
      amount: 50_00,
      expectedPendingCents: 50_00,
      expectedPaidCents: 50_00,
    })
    // Lo primero no se anotó: es la misma clave, y el servidor la reconoce si hiciera falta.
    expect(second!.clientIdempotencyKey).toBe(first!.clientIdempotencyKey)
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
  })

  it('un rechazo que no es de saldo no toca el monto, pero pide la grilla al día', async () => {
    const onStale = vi.fn()
    const settleAction = vi.fn(async () => ({
      success: false as const,
      error: 'Alguno de los turnos seleccionados ya está pago.',
    }))
    mount({ bookings: [booking('a', 100_00, 0)], settleAction, onStale })

    slide()

    expect(await screen.findByText(/ya está pago/)).toBeInTheDocument()
    // Las filas tienen que mostrar cuál es el turno que ya está pago.
    expect(onStale).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /^Cobrar/ }).textContent).toContain(formatArs(100_00))
  })
})

describe('"Ya estaban saldados" con un corte de red', () => {
  it('avisa en la ventana y no cambia la pantalla por la de error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const settleAction = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
    mount({ bookings: [booking('a', 100_00, 100_00)], settleAction })

    fireEvent.click(screen.getByRole('button', { name: /Marcar saldados/ }))

    expect(await screen.findByText(/No pudimos confirmar si se hizo/)).toBeInTheDocument()
    expect(screen.queryByText(/PANTALLA DE ERROR/)).toBeNull()
    // Con el aviso a la vista el botón ya responde: no queda trabado a la espera.
    expect(screen.getByRole('button', { name: /Marcar saldados/ })).toBeEnabled()
  })
})
