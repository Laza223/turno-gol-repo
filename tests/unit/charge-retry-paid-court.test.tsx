// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

import { HoyChargeModal } from '@/app/(admin)/dashboard/_components/HoyChargeModal'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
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
 * El modal de cobro de Hoy y de la Grilla. Con un cobro sin confirmar y la cancha ya sin
 * saldo (había entrado, o lo cobraron desde otro dispositivo) "Reintentar cobro" sigue a
 * la vista: tiene que llegar al servidor, que es el único que sabe cuál de las dos fue.
 */

const PRICE = 2_400_000
const REASON =
  'No anotamos este reintento: el saldo del turno cambió y ahora el turno ya está pago.'

const UNPAID: GridBooking = {
  ...toGridBooking(booking(), player()),
  priceSnapshot: PRICE,
  depositAmount: 0,
  depositStatus: 'not_required',
  totalPaid: 0,
  pending: PRICE,
}
const PAID: GridBooking = { ...UNPAID, totalPaid: PRICE, pending: 0 }

type ChargeAction = 'chargeDebtAction' | 'completeAndChargeBookingAction' | 'addBookingChargeAction'

/** El primer envío se queda sin respuesta; el reintento contesta `answer`. */
function chargeServer(answer: () => unknown) {
  const calls: { action: ChargeAction; input: object }[] = []
  const as = (action: ChargeAction) => async (input: object) => {
    calls.push({ action, input })
    if (calls.length === 1) throw new TypeError('Failed to fetch')
    return answer()
  }
  const actions = {
    chargeDebtAction: as('chargeDebtAction'),
    completeAndChargeBookingAction: as('completeAndChargeBookingAction'),
    addBookingChargeAction: as('addBookingChargeAction'),
    markNoShowAction: vi.fn(),
  } as unknown as SlotPanelActions
  return { actions, calls }
}

function modal(b: GridBooking, hasEnded: boolean, actions: SlotPanelActions) {
  return (
    <HoyChargeModal
      booking={b}
      courtName="Cancha 1"
      courts={[
        {
          id: b.courtId,
          name: 'Cancha 1',
          status: 'online',
          capacity: 10,
          pricing: { rules: [] } as never,
        },
      ]}
      dayBookings={[]}
      daySlots={[]}
      nowMs={Date.now()}
      isRefreshing={false}
      onClose={vi.fn()}
      onMutated={vi.fn()}
      hasEnded={hasEnded}
      actions={actions}
    />
  )
}

const RETRY = /^Reintentar cobro de/
const retryButton = () => screen.queryByRole('button', { name: RETRY })

async function clickRetry() {
  const retry = await screen.findByRole('button', { name: RETRY })
  await waitFor(() => expect(retry).toBeEnabled())
  fireEvent.click(retry)
}

/** Cobra todo, se corta la red y la pantalla se refresca con la cancha ya paga. */
async function loseChargeThenSeeItPaid(
  server: ReturnType<typeof chargeServer>,
  {
    before,
    after,
    hasEnded,
  }: { before: GridBooking['status']; after: GridBooking['status']; hasEnded: boolean },
) {
  const view = render(modal({ ...UNPAID, status: before }, hasEnded, server.actions))
  fireEvent.click(screen.getByRole('button', { name: /^Cobrar .*24\.000/ }))
  await screen.findByRole('button', { name: RETRY })
  view.rerender(modal({ ...PAID, status: after }, hasEnded, server.actions))
}

const CASES = [
  {
    turn: 'un turno ya jugado',
    before: 'completed',
    after: 'completed',
    hasEnded: true,
    retriedBy: 'chargeDebtAction',
  },
  {
    turn: 'un turno terminado que ese cobro dio por jugado',
    before: 'confirmed',
    after: 'completed',
    hasEnded: true,
    retriedBy: 'chargeDebtAction',
  },
  {
    // El primer envío fue un adelanto y el turno terminó en el medio: el reintento
    // no lo da por jugado.
    turn: 'un turno terminado que sigue confirmado',
    before: 'confirmed',
    after: 'confirmed',
    hasEnded: true,
    retriedBy: 'addBookingChargeAction',
  },
  {
    turn: 'un adelanto',
    before: 'confirmed',
    after: 'confirmed',
    hasEnded: false,
    retriedBy: 'addBookingChargeAction',
  },
] as const

beforeEach(() => {
  vi.clearAllMocks()
  clearChargeAttempts()
  publishOpenSettlements([])
})
afterEach(cleanup)

describe('"Reintentar cobro" con la cancha ya sin saldo', () => {
  it.each(CASES)('$turn: manda el mismo cobro y, si había entrado, es éxito', async (c) => {
    const server = chargeServer(() => ({ success: true }))
    await loseChargeThenSeeItPaid(server, c)

    await clickRetry()

    await waitFor(() => expect(retryButton()).toBeNull())
    expect(server.calls).toHaveLength(2)
    // La misma clave y las mismas líneas: el servidor lo reconoce y no lo anota dos veces.
    expect(server.calls[1]).toEqual({
      action: c.retriedBy,
      input: { ...server.calls[0]!.input, expectedPendingCents: PRICE, expectedPaidCents: 0 },
    })
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: expect.stringMatching(/^Cobro registrado de \$\s24\.000$/),
      variant: 'success',
    })
    expect(getChargeAttempt(UNPAID.id)).toBeNull()
  })

  it.each(CASES)('$turn: si no había entrado, sale el aviso del servidor', async (c) => {
    const server = chargeServer(() => rejectChangedBalance(REASON))
    await loseChargeThenSeeItPaid(server, c)

    await clickRetry()

    await waitFor(() => expect(retryButton()).toBeNull())
    expect(toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: REASON, variant: 'destructive' }),
    )
    expect(getChargeAttempt(UNPAID.id)).toBeNull()
  })

  it('con cantina en el mismo cobro: la salda con su clave y reintenta la cancha', async () => {
    setChargeAttempt(UNPAID.id, {
      key: 'k1',
      charges: [{ amount: PRICE, method: 'cash' }],
      total: PRICE,
      legs: [{ tabId: 't1', total: 500_000, key: 'leg-1', method: 'cash' }],
      owed: PRICE,
      paid: 0,
      sending: false,
      inDoubt: true,
      rejection: null,
    })
    const settleTabAction = vi.fn(async () => ({ success: true as const, total: 500_000 }))
    const chargeDebtAction = vi.fn(async () => ({ success: true as const }))
    render(
      modal({ ...PAID, status: 'completed' }, true, {
        ...chargeServer(() => ({ success: true })).actions,
        chargeDebtAction,
        settleTabAction,
      }),
    )

    await clickRetry()

    await waitFor(() => expect(retryButton()).toBeNull())
    expect(settleTabAction).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ tabId: 't1', clientIdempotencyKey: 'leg-1' }),
    )
    expect(chargeDebtAction).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ clientIdempotencyKey: 'k1', expectedPendingCents: PRICE }),
    )
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: expect.stringMatching(/^Cobro registrado de \$\s29\.000$/),
      variant: 'success',
    })
  })

  it('con el saldado de su turno fijo sin confirmar espera y lo dice; resuelto, sale', async () => {
    const server = chargeServer(() => ({ success: true }))
    const fixed = { abonadoId: 'ab-1' }
    const view = render(modal({ ...UNPAID, ...fixed }, false, server.actions))
    fireEvent.click(screen.getByRole('button', { name: /^Cobrar .*24\.000/ }))
    await screen.findByRole('button', { name: RETRY })
    view.rerender(modal({ ...PAID, ...fixed }, false, server.actions))

    act(() => publishOpenSettlements(['ab-1']))

    // Deshabilitado y con el motivo a la vista: nunca un botón que no hace nada.
    expect(screen.getByRole('button', { name: RETRY })).toBeDisabled()
    expect(screen.getByText(/turno fijo con un saldado sin confirmar/)).toBeInTheDocument()

    act(() => publishOpenSettlements([]))
    await clickRetry()

    await waitFor(() => expect(retryButton()).toBeNull())
    expect(server.calls).toHaveLength(2)
  })

  it('con "No los van a pagar" ya no queda resto: ni lo anuncia ni lo anota', async () => {
    setChargeAttempt(UNPAID.id, {
      key: 'k1',
      charges: [{ amount: 1_000_000, method: 'cash' }],
      total: 1_000_000,
      legs: [],
      owed: PRICE,
      paid: 0,
      sending: false,
      inDoubt: true,
      rejection: null,
      writeOffRest: true,
    })
    const writeOffBookingAction = vi.fn()
    const chargeDebtAction = vi.fn(async () => ({ success: true as const }))
    render(
      modal({ ...PAID, status: 'completed' }, true, {
        ...chargeServer(() => ({ success: true })).actions,
        chargeDebtAction,
        writeOffBookingAction,
        undoWriteOffAction: vi.fn(),
      }),
    )

    expect(screen.getByRole('button', { name: RETRY })).not.toHaveTextContent('No pagó')
    await clickRetry()

    await waitFor(() => expect(retryButton()).toBeNull())
    expect(chargeDebtAction).toHaveBeenCalledTimes(1)
    expect(writeOffBookingAction).not.toHaveBeenCalled()
    expect(screen.queryByText(/no pudimos anotar/)).toBeNull()
  })
})
