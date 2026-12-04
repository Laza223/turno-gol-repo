// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
// StreetMoneyChargeDialog importa las Server Actions directo (no por prop).
vi.mock('@/app/(admin)/caja/deudas/actions', () => ({
  chargeDebtAction: vi.fn(),
  writeOffBookingAction: vi.fn(),
  undoWriteOffAction: vi.fn(),
}))
vi.mock('@/app/(admin)/caja/cantina/actions', () => ({ settleTabAction: vi.fn() }))
vi.mock('@/app/(admin)/torneos/actions', () => ({ registerInscriptionPaymentAction: vi.fn() }))

import { TicketPanel } from '@/app/(admin)/caja/cantina/TicketPanel'
import { FiadosList } from '@/app/(admin)/caja/cantina/FiadosList'
import { RegisterMovementModal } from '@/app/(admin)/caja/cantina/RegisterMovementModal'
import { StockEntryDialog } from '@/app/(admin)/caja/productos/StockEntryDialog'
import { StockExitDialog } from '@/app/(admin)/caja/productos/StockExitDialog'
import { StreetMoneyChargeDialog } from '@/app/(admin)/caja/deudas/StreetMoneyChargeDialog'
import { chargeDebtAction } from '@/app/(admin)/caja/deudas/actions'
import { registerInscriptionPaymentAction } from '@/app/(admin)/torneos/actions'
import { useSlotCharges } from '@/components/booking/slot-panel/use-slot-charges'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import { canteenProduct, canteenTab } from '@/test/fixtures'
import { booking, toGridBooking } from '@/test/fixtures/booking'
import { player } from '@/test/fixtures/player'
import type { StreetMoneyRow } from '@/modules/cashflow/street-money.service'

/**
 * Un envío entra, la respuesta se pierde y el REINTENTO es rechazado antes de que
 * el servidor mire la clave de idempotencia (límite de pedidos, rol, plan). Ese
 * rechazo no dice nada sobre el primer envío: si la pantalla lo toma como
 * definitivo, el envío siguiente sale con clave nueva y se registra dos veces.
 */

const RATE_LIMIT = 'Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.'

type Keyed = { clientIdempotencyKey?: string }

/**
 * Imita la REGLA del servidor: 1° la operación entra y la respuesta se pierde,
 * 2° se rechaza sin mirar la clave, 3° en adelante entra salvo que la clave ya
 * esté registrada.
 */
function fakeServer(ok: Record<string, unknown> = {}) {
  const ledger = new Set<string>()
  const keys: string[] = []
  const action = vi.fn(async (input: Keyed) => {
    const key = input.clientIdempotencyKey!
    keys.push(key)
    if (keys.length === 1) {
      ledger.add(key)
      throw new TypeError('Failed to fetch')
    }
    if (keys.length === 2) return { success: false, error: RATE_LIMIT, keyUnchecked: true }
    ledger.add(key)
    return { success: true, ...ok }
  })
  return { action: action as never, ledger, keys }
}

/** Lo que la persona puede tocar para volver a mandar: el reintento si sigue, si no el de siempre. */
function pressAgain(retry: string | RegExp, usual: string | RegExp) {
  const button =
    screen.queryAllByRole('button', { name: retry })[0] ??
    screen.getAllByRole('button', { name: usual })[0]!
  fireEvent.click(button)
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('cobro de un turno (useSlotCharges)', () => {
  it('conserva la clave del cobro sin confirmar', async () => {
    const server = fakeServer()
    const b = {
      ...toGridBooking(booking({ status: 'completed' }), player()),
      priceSnapshot: 2_400_000,
      totalPaid: 0,
      pending: 2_400_000,
    }
    const actions: SlotPanelActions = {
      chargeDebtAction: server.action,
      completeAndChargeBookingAction: vi.fn(),
      addBookingChargeAction: vi.fn(),
      markNoShowAction: vi.fn(),
    }
    const onRejected = vi.fn()
    const { result } = renderHook(() =>
      useSlotCharges({
        booking: b,
        hasEnded: true,
        actions,
        notifyMutated: vi.fn(),
        resetLastId: vi.fn(),
        onRejected,
      }),
    )

    await act(async () => result.current.submitPartialCharge(600_000, 'cash'))
    await waitFor(() => expect(result.current.retryTotal).toBe(600_000))
    await act(async () => result.current.retryUnconfirmedCharge())
    await waitFor(() => expect(server.keys).toHaveLength(2))
    await waitFor(() => expect(result.current.isPending).toBe(false))
    // `onRejected` es "no se cobró" y refresca: en Hoy el turno pagado saldría de
    // la lista y el modal se cerraría con el aviso de reintento adentro.
    expect(onRejected).not.toHaveBeenCalled()
    await act(async () => {
      if (result.current.retryTotal !== null) result.current.retryUnconfirmedCharge()
      else result.current.submitPartialCharge(600_000, 'cash')
    })

    await waitFor(() => expect(server.keys).toHaveLength(3))
    expect(server.ledger.size).toBe(1)
  })

  it('el rechazo del reintento en un consumo anotado no libera la clave del turno', async () => {
    const turn = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    let legCalls = 0
    const settle = vi.fn(async () => {
      legCalls++
      return legCalls === 1
        ? { success: true, total: 600_000 }
        : { success: false, error: RATE_LIMIT, keyUnchecked: true }
    })
    const b = {
      ...toGridBooking(booking({ status: 'completed' }), player()),
      priceSnapshot: 2_400_000,
      totalPaid: 0,
      pending: 2_400_000,
    }
    const actions: SlotPanelActions = {
      chargeDebtAction: turn as never,
      completeAndChargeBookingAction: vi.fn(),
      addBookingChargeAction: vi.fn(),
      markNoShowAction: vi.fn(),
      listBookingConsumosAction: vi.fn(async () => ({
        success: true as const,
        consumos: [{ tabId: 'tab-1', totalAmount: 600_000, items: [{ name: 'Birra', qty: 2 }] }],
      })),
      settleTabAction: settle as never,
      cancelTabAction: vi.fn(),
    }
    const onRejected = vi.fn()
    const { result } = renderHook(() =>
      useSlotCharges({
        booking: b,
        hasEnded: true,
        actions,
        notifyMutated: vi.fn(),
        resetLastId: vi.fn(),
        onRejected,
        withConsumos: true,
      }),
    )
    await waitFor(() => expect(result.current.consumosLoading).toBe(false))
    await act(async () =>
      result.current.setLines([{ id: 'l1', amountCents: 600_000, method: 'cash' } as never]),
    )

    await act(async () => result.current.submitCharge())
    await waitFor(() => expect(result.current.retryTotal).not.toBeNull())
    await act(async () => result.current.retryUnconfirmedCharge())
    await waitFor(() => expect(legCalls).toBe(2))

    // El turno pudo haber entrado: no se puede mandar otro cobro con esa clave.
    await waitFor(() => expect(result.current.isPending).toBe(false))
    expect(result.current.retryTotal).toBe(1_200_000)
    expect(onRejected).not.toHaveBeenCalled()
  })
})

describe('cantina', () => {
  const product = canteenProduct()
  const productButton = () =>
    screen.getAllByRole('button', { name: new RegExp(`^${product.name}`) })[0]!

  it('una venta no se registra dos veces', async () => {
    const server = fakeServer({ total: product.price })
    render(
      <TicketPanel
        products={[product]}
        sellTicketAction={server.action}
        createTabAction={vi.fn()}
      />,
    )

    fireEvent.click(productButton())
    pressAgain(/^Reintentar cobro de/, /^Cobrar/)
    await screen.findAllByRole('button', { name: /^Reintentar cobro de/ })
    pressAgain(/^Reintentar cobro de/, /^Cobrar/)
    await screen.findAllByText(RATE_LIMIT, { exact: false })
    pressAgain(/^Reintentar cobro de/, /^Cobrar/)

    await waitFor(() => expect(server.keys).toHaveLength(3))
    expect(server.ledger.size).toBe(1)
  })

  it('un fiado no se anota dos veces', async () => {
    const server = fakeServer({ debtorName: 'Capitán', total: product.price })
    render(
      <TicketPanel
        products={[product]}
        sellTicketAction={vi.fn()}
        createTabAction={server.action}
      />,
    )

    fireEvent.click(productButton())
    fireEvent.click(screen.getByRole('button', { name: 'Anotar como fiado' }))
    const dialog = within(await screen.findByRole('dialog'))
    fireEvent.change(dialog.getByLabelText('¿A nombre de quién?'), { target: { value: 'Capitán' } })
    fireEvent.click(dialog.getByRole('button', { name: /^Anotar fiado/ }))
    await dialog.findByRole('button', { name: 'Reintentar fiado' })
    fireEvent.click(dialog.getByRole('button', { name: 'Reintentar fiado' }))
    await dialog.findByText(RATE_LIMIT, { exact: false })
    fireEvent.click(
      dialog.queryByRole('button', { name: 'Reintentar fiado' }) ??
        dialog.getByRole('button', { name: /^Anotar fiado/ }),
    )

    await waitFor(() => expect(server.keys).toHaveLength(3))
    expect(server.ledger.size).toBe(1)
  })

  it('el cobro de un fiado conserva su clave', async () => {
    const tab = canteenTab()
    const server = fakeServer({ total: tab.totalAmount })
    render(<FiadosList tabs={[tab]} settleTabAction={server.action} cancelTabAction={vi.fn()} />)

    fireEvent.click(screen.getAllByRole('button', { name: (n) => n.startsWith('Cobrar') })[0]!)
    const dialog = within(await screen.findByRole('dialog'))
    const again = () =>
      fireEvent.click(
        dialog.queryByRole('button', { name: 'Reintentar cobro' }) ??
          dialog.getByRole('button', { name: /^Cobrar (?!todo)/ }),
      )
    fireEvent.click(dialog.getByRole('button', { name: /^Cobrar todo en efectivo/ }))
    await dialog.findByRole('button', { name: 'Reintentar cobro' })
    again()
    await dialog.findByText(RATE_LIMIT, { exact: false })
    again()

    await waitFor(() => expect(server.keys).toHaveLength(3))
    expect(server.ledger.size).toBe(1)
  })
})

describe('caja y stock', () => {
  it('un movimiento de caja no se carga dos veces', async () => {
    const server = fakeServer({ cashFlow: {} })
    render(
      <RegisterMovementModal
        open
        onClose={vi.fn()}
        date="2026-06-10"
        cutoffMins={0}
        createCashFlowAction={server.action}
      />,
    )
    fireEvent.change(screen.getByLabelText('Monto (pesos)'), { target: { value: '1234' } })
    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'Hielo' } })
    fireEvent.submit(screen.getByRole('button', { name: /^Guardar/ }).closest('form')!)
    await screen.findByRole('button', { name: 'Reintentar movimiento' })
    pressAgain('Reintentar movimiento', /^Guardar/)
    await screen.findByText(RATE_LIMIT, { exact: false })
    pressAgain('Reintentar movimiento', /^Guardar/)

    await waitFor(() => expect(server.keys).toHaveLength(3))
    expect(server.ledger.size).toBe(1)
  })

  it('una reposición no se registra dos veces', async () => {
    const server = fakeServer()
    render(
      <StockEntryDialog
        product={canteenProduct()}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        registerPurchaseAction={server.action}
      />,
    )
    pressAgain('Reintentar reposición', 'Registrar reposición')
    await screen.findByRole('button', { name: 'Reintentar reposición' })
    pressAgain('Reintentar reposición', 'Registrar reposición')
    await screen.findByText(RATE_LIMIT, { exact: false })
    pressAgain('Reintentar reposición', 'Registrar reposición')

    await waitFor(() => expect(server.keys).toHaveLength(3))
    expect(server.ledger.size).toBe(1)
  })

  it('una salida de stock no se registra dos veces', async () => {
    const server = fakeServer()
    render(
      <StockExitDialog
        product={canteenProduct()}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        registerStockExitAction={server.action}
      />,
    )
    fireEvent.change(screen.getByLabelText('Detalle (obligatorio)'), {
      target: { value: 'latas vencidas' },
    })
    pressAgain('Reintentar salida', 'Registrar salida')
    await screen.findByRole('button', { name: 'Reintentar salida' })
    pressAgain('Reintentar salida', 'Registrar salida')
    await screen.findByText(RATE_LIMIT, { exact: false })
    pressAgain('Reintentar salida', 'Registrar salida')

    await waitFor(() => expect(server.keys).toHaveLength(3))
    expect(server.ledger.size).toBe(1)
  })
})

describe('StreetMoneyChargeDialog', () => {
  const row = (origin: StreetMoneyRow['origin']): StreetMoneyRow =>
    ({
      origin,
      refId: '11111111-1111-4111-8111-111111111111',
      debtorName: 'Martina Sosa',
      pendingCents: 2_400_000,
      paidCents: 0,
      since: new Date('2026-06-10T21:00:00Z'),
      courtName: 'Cancha 1',
      date: '2026-06-10',
      timeStart: '18:00',
      timeEnd: '19:00',
      playerId: null,
      contactPhone: null,
    }) as StreetMoneyRow

  // Cobro PARCIAL: uno por el total lo frena el servidor por saldo; una parte, no.
  it.each([
    ['turno', 'booking', chargeDebtAction],
    ['inscripción de torneo', 'tournament', registerInscriptionPaymentAction],
  ] as const)(
    'una parte del cobro de un %s no se registra dos veces',
    async (_l, origin, mocked) => {
      const server = fakeServer()
      vi.mocked(mocked).mockImplementation(server.action)
      render(<StreetMoneyChargeDialog row={row(origin)} onClose={vi.fn()} />)
      const usual = /^Cobrar (?!todo)/

      fireEvent.change(screen.getByLabelText(/^Monto/), { target: { value: '6000' } })
      pressAgain('Reintentar cobro', usual)
      await screen.findByRole('button', { name: 'Reintentar cobro' })
      pressAgain('Reintentar cobro', usual)
      await screen.findByText(RATE_LIMIT, { exact: false })
      pressAgain('Reintentar cobro', usual)

      await waitFor(() => expect(server.keys).toHaveLength(3))
      expect(server.ledger.size).toBe(1)
    },
  )
})

describe('el reintento rechazado muestra el motivo y se puede descartar', () => {
  const NOTICE = /no sabemos si la salida de 1 ×/
  const discard = () => screen.queryByRole('button', { name: 'Descartar' })

  async function renderRejectedExit() {
    const server = fakeServer()
    const onClose = vi.fn()
    const onSaved = vi.fn()
    const product = canteenProduct()
    const props = { onClose, onSaved, registerStockExitAction: server.action }
    const view = render(<StockExitDialog product={product} {...props} />)
    fireEvent.change(screen.getByLabelText('Detalle (obligatorio)'), {
      target: { value: 'latas vencidas' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar salida' }))
    await screen.findByRole('button', { name: 'Reintentar salida' })
    // Con solo un corte de red no hay nada que descartar.
    expect(discard()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar salida' }))
    await screen.findByText(RATE_LIMIT)
    return { server, onClose, onSaved, product, props, ...view }
  }

  it('motivo, aviso y reintento juntos', async () => {
    await renderRejectedExit()
    expect(screen.getByText(NOTICE)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintentar salida' })).toBeEnabled()
    expect(discard()).toBeEnabled()
    // Una salida no toca la caja: mandarlo a mirar ahí la haría cargar de nuevo.
    expect(screen.getByText(/fijate en Movimientos de stock si ya figura/)).toBeInTheDocument()
  })

  it('"Descartar" refresca, cierra y el envío siguiente va con clave nueva', async () => {
    const { server, onClose, onSaved, product, props, rerender } = await renderRejectedExit()

    fireEvent.click(discard()!)
    expect(onSaved).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()

    rerender(<StockExitDialog product={null} {...props} />)
    rerender(<StockExitDialog product={product} {...props} />)
    expect(screen.queryByText(NOTICE)).toBeNull()
    fireEvent.change(screen.getByLabelText('Detalle (obligatorio)'), {
      target: { value: 'latas vencidas' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar salida' }))
    await waitFor(() => expect(server.keys).toHaveLength(3))
    expect(server.keys[2]).not.toBe(server.keys[0])
  })

  it('"Descartar" vacía el ticket y deja cerrar el modal de cantina', async () => {
    const product = canteenProduct()
    const server = fakeServer({ total: product.price })
    const onUnconfirmedChange = vi.fn()
    render(
      <TicketPanel
        products={[product]}
        sellTicketAction={server.action}
        createTabAction={vi.fn()}
        onUnconfirmedChange={onUnconfirmedChange}
      />,
    )
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(`^${product.name}`) })[0]!)
    fireEvent.click(screen.getAllByRole('button', { name: /^Cobrar/ })[0]!)
    fireEvent.click((await screen.findAllByRole('button', { name: /^Reintentar cobro de/ }))[0]!)
    fireEvent.click((await screen.findAllByRole('button', { name: 'Descartar' }))[0]!)

    expect(screen.queryByRole('button', { name: /^Reintentar cobro de/ })).toBeNull()
    expect(screen.getByText('Buscá o tocá un producto para empezar')).toBeInTheDocument()
    expect(onUnconfirmedChange).toHaveBeenLastCalledWith(false)
  })

  it('"Descartar" un cobro de turno refresca y el siguiente va con clave nueva', async () => {
    const server = fakeServer()
    const notifyMutated = vi.fn()
    const resetLastId = vi.fn()
    const b = {
      ...toGridBooking(booking({ status: 'completed' }), player()),
      priceSnapshot: 2_400_000,
      totalPaid: 0,
      pending: 2_400_000,
    }
    const actions: SlotPanelActions = {
      chargeDebtAction: server.action,
      completeAndChargeBookingAction: vi.fn(),
      addBookingChargeAction: vi.fn(),
      markNoShowAction: vi.fn(),
    }
    const { result } = renderHook(() =>
      useSlotCharges({ booking: b, hasEnded: true, actions, notifyMutated, resetLastId }),
    )
    await act(async () => result.current.submitPartialCharge(600_000, 'cash'))
    await waitFor(() => expect(result.current.retryTotal).toBe(600_000))
    expect(result.current.retryRejection).toBeNull()
    await act(async () => result.current.retryUnconfirmedCharge())
    await waitFor(() => expect(result.current.retryRejection).toBe(RATE_LIMIT))

    act(() => result.current.discardUnconfirmedCharge())

    expect(result.current.retryTotal).toBeNull()
    expect(notifyMutated).toHaveBeenCalled()
    expect(resetLastId).toHaveBeenCalled()
    await act(async () => result.current.submitPartialCharge(600_000, 'cash'))
    await waitFor(() => expect(server.keys).toHaveLength(3))
    expect(server.keys[2]).not.toBe(server.keys[0])
  })

  it('un rechazo dado después de mirar la clave sí resuelve el reintento', async () => {
    const action = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ success: false, error: 'Ese producto ya no existe.' })
    render(
      <StockEntryDialog
        product={canteenProduct()}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        registerPurchaseAction={action}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Registrar reposición' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar reposición' }))

    await screen.findByText('Ese producto ya no existe.')
    expect(screen.queryByRole('button', { name: 'Reintentar reposición' })).toBeNull()
    expect(discard()).toBeNull()
  })

  it('un primer envío rechazado sin mirar la clave no deja nada sin confirmar', async () => {
    const action = vi
      .fn()
      .mockResolvedValue({ success: false, error: RATE_LIMIT, keyUnchecked: true })
    render(
      <StockEntryDialog
        product={canteenProduct()}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        registerPurchaseAction={action}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Registrar reposición' }))

    await screen.findByText(RATE_LIMIT)
    expect(screen.queryByRole('button', { name: 'Reintentar reposición' })).toBeNull()
    expect(discard()).toBeNull()
  })
})
