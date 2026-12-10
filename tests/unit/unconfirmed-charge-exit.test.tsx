// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import type * as NextNavigation from 'next/navigation'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn(), push: vi.fn() } }))
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof NextNavigation>()),
  useRouter: () => router,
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

import { StreetMoneyChargeDialog } from '@/app/(admin)/caja/deudas/StreetMoneyChargeDialog'
import { CobrarVariosDialog } from '@/app/(admin)/dashboard/_components/CobrarVariosDialog'
import type { CanteenPickerActions } from '@/app/(admin)/dashboard/_components/CanteenPicker'
import { HoyChargeModal, type HoyCourt } from '@/app/(admin)/dashboard/_components/HoyChargeModal'
import { HoyShell } from '@/app/(admin)/dashboard/_components/HoyShell'
import { VenderDialog } from '@/app/(admin)/dashboard/_components/VenderDialog'
import {
  clearSettlementAttempts,
  sendSettlement,
} from '@/app/(admin)/abonados/unconfirmed-settlements'
import BookingActions from '@/app/(admin)/reservas/[id]/BookingActions'
import BookingCharges from '@/app/(admin)/reservas/[id]/BookingCharges'
import { BookingCard } from '@/components/booking/BookingCard'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import {
  getChargeAttempt,
  setChargeAttempt,
  type ChargeAttempt,
} from '@/components/booking/slot-panel/unconfirmed-charges'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import type { BoardBooking } from '@/lib/dashboard/today-board'
import { canteenProduct } from '@/test/fixtures'

/**
 * Un cobro salió y su respuesta no volvió: puede haber entrado. La clave que impide
 * registrarlo dos veces vivía en el componente que lo mandó, así que cualquier salida
 * que lo desmontara la perdía, y volver a cobrar la parte la anotaba de nuevo.
 * Decisión del dueño (2026-12-03): se puede salir y la duda queda guardada.
 *
 * Caja Rápida (2026-12-04): el cobro por jugador ya no es una pestaña con "Pagó uno" sino
 * el contador "N jug." + el botón "Sumar pago de $ X"; con la duda abierta el bloque de
 * cobro desaparece y queda solo el reintento. Las acciones del turno (saldar, no pagó,
 * cancelar, ausente, editar) viven en el menú "Más acciones del turno" y la cantina en
 * "Sumar cantina al turno". Las tarjetas de "Cobrar varios" conservan su "Pagó uno".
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
function ended(overrides: Partial<BoardBooking> = {}): BoardBooking {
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
    ...overrides,
  } as BoardBooking
}

const ok = () => vi.fn(async () => ({ success: true as const }))

/** El primer cobro entra en el servidor y su respuesta se pierde. */
function lostResponseServer() {
  const keys: string[] = []
  const ledger = new Set<string>()
  const action = vi.fn(async (input: { clientIdempotencyKey?: string }) => {
    keys.push(input.clientIdempotencyKey!)
    ledger.add(input.clientIdempotencyKey!)
    if (keys.length === 1) throw new TypeError('Failed to fetch')
    return { success: true as const }
  })
  return { action: action as never, ledger, keys }
}

function chargeActions(overrides: Partial<SlotPanelActions> = {}): SlotPanelActions {
  const lost = async () => {
    throw new TypeError('Failed to fetch')
  }
  return {
    chargeDebtAction: vi.fn(lost),
    completeAndChargeBookingAction: vi.fn(lost),
    addBookingChargeAction: vi.fn(lost),
    markNoShowAction: ok(),
    cancelBookingAction: ok() as never,
    writeOffBookingAction: vi.fn(async () => ({ success: true as const, amount: 1 })),
    undoWriteOffAction: ok(),
    settleBookingsBatchAction: ok() as never,
    editBookingAction: ok() as never,
    getBookingEditDetailAction: ok() as never,
    ...overrides,
  }
}

function shell(
  actions: SlotPanelActions,
  bookings: BoardBooking[] = [ended()],
  courts: HoyCourt[] = COURTS,
) {
  return (
    <HoyShell
      bookings={bookings}
      earlier={{ bookings: [], count: 0, pendingCents: 0 }}
      courts={courts}
      daySlots={[]}
      dayIsClosed={false}
      canManageCourts
      serverNowMs={NOW_MS}
      cancellationPolicyHours={24}
      actions={actions}
    />
  )
}

const PRODUCT = canteenProduct()

/** El catálogo de "Sumar cantina al turno": un producto, y anotarlo cuesta lo que él. */
function canteenActions(createTabAction: () => Promise<unknown> = ok()): CanteenPickerActions {
  return {
    listCatalogAction: vi.fn(async () => ({ success: true as const, products: [PRODUCT] })),
    createTabAction,
  } as unknown as CanteenPickerActions
}

function modal(
  actions: SlotPanelActions,
  props: { onClose?: () => void; canteen?: CanteenPickerActions } = {},
) {
  return (
    <HoyChargeModal
      booking={ended()}
      courtName="Cancha 1"
      courts={COURTS}
      dayBookings={[ended()]}
      daySlots={[]}
      nowMs={NOW_MS}
      isRefreshing={false}
      actions={actions}
      canteen={props.canteen}
      onClose={props.onClose ?? vi.fn()}
      onMutated={vi.fn()}
    />
  )
}

/** Un cobro de $ 6.000 que salió desde otra pantalla y quedó en duda. */
function doubt(overrides: Partial<ChargeAttempt> = {}) {
  setChargeAttempt('b1', {
    key: 'k1',
    charges: [{ amount: 600_000, method: 'cash' }],
    total: 600_000,
    legs: [],
    owed: 6_000_000,
    sending: false,
    inDoubt: true,
    rejection: null,
    ...overrides,
  })
}

const retryButton = () => screen.queryByRole('button', { name: /^Reintentar cobro de/ })
const findRetry = () => screen.findByRole('button', { name: /^Reintentar cobro de/ })

/** El contador de jugadores ("1 jug. $ 6.000"): elige cobrar lo de un jugador. */
const playersToggle = () => screen.getByRole('button', { name: /\d+ jug\./ })

async function perPlayerTab() {
  fireEvent.click(await screen.findByRole('button', { name: /\d+ jug\./ }))
}

const PAY_ONE = /^Sumar pago de/

/** Salir con la duda y cobrar piden datos nuevos; mientras llegan, nada responde. */
async function refreshed(times = 1) {
  await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(times))
}

const tabsBack = () => waitFor(() => expect(playersToggle()).toBeEnabled())

async function clickWhenBack(button: HTMLElement) {
  await waitFor(() => expect(button).toBeEnabled())
  fireEvent.click(button)
}

async function payOneAndLoseConnection() {
  await perPlayerTab()
  fireEvent.click(await screen.findByRole('button', { name: PAY_ONE }))
  await findRetry()
}

const openBooking = (name: RegExp = /Lucía Méndez/) =>
  fireEvent.click(screen.getAllByRole('button', { name })[0]!)

const pressEscape = () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

const closeButton = () => screen.getByRole('button', { name: 'Cerrar' })

/** Radix escucha el toque de afuera recién una tarea después de montar el diálogo. */
async function tapOutside() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
  fireEvent.pointerDown(document.body)
  fireEvent.click(document.body)
}

beforeEach(() => {
  vi.clearAllMocks()
  // La comprobación de que hay camino al servidor antes de refrescar.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response()),
  )
})
afterEach(() => {
  cleanup()
  clearSettlementAttempts()
})

describe('Hoy: salir con un cobro sin confirmar', () => {
  it('cerrar el turno y volver a abrirlo no anota dos veces la misma parte', async () => {
    const server = lostResponseServer()
    render(shell(chargeActions({ completeAndChargeBookingAction: server.action })))

    openBooking()
    await payOneAndLoseConnection()
    pressEscape()
    expect(screen.queryByRole('dialog')).toBeNull()
    await refreshed()

    openBooking()
    const retry = await findRetry()
    // Con la duda abierta no se arma otro cobro: ni contador de jugadores ni botón de cobrar.
    expect(screen.queryByRole('form', { name: 'Cobrar' })).toBeNull()
    expect(screen.queryByRole('button', { name: /\d+ jug\./ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Cobrar \$/ })).toBeNull()
    expect(screen.queryByRole('button', { name: PAY_ONE })).toBeNull()
    await clickWhenBack(retry)

    await waitFor(() => expect(server.keys).toHaveLength(2))
    expect(server.keys[1]).toBe(server.keys[0])
    expect(server.ledger.size).toBe(1)
  })

  it('pasar a otro turno deja cobrarlo, y al volver al primero sigue su reintento', async () => {
    const server = lostResponseServer()
    const second = ended({ id: 'b2', courtId: 'c2', guestName: 'Pedro Sosa' })
    const courts = [...COURTS, { ...COURTS[0]!, id: 'c2', name: 'Cancha 2' }]
    render(
      shell(
        chargeActions({ completeAndChargeBookingAction: server.action }),
        [ended(), second],
        courts,
      ),
    )

    openBooking()
    await payOneAndLoseConnection()
    fireEvent.click(screen.getByRole('button', { name: /^Siguiente para cobrar/ }))
    expect(retryButton()).toBeNull()
    await refreshed()
    await tabsBack()
    await perPlayerTab()
    fireEvent.click(screen.getByRole('button', { name: PAY_ONE }))
    await waitFor(() => expect(server.keys).toHaveLength(2))
    expect(server.keys[1]).not.toBe(server.keys[0])

    await refreshed(2)
    await tabsBack()
    pressEscape()
    expect(screen.queryByRole('dialog')).toBeNull()
    openBooking()
    await clickWhenBack(await findRetry())
    await waitFor(() => expect(server.keys).toHaveLength(3))
    expect(server.keys[2]).toBe(server.keys[0])
  })

  it('"Cobrar varios" → "Ver todo el turno": mismo reintento, y lo próximo va con otra clave', async () => {
    const server = lostResponseServer()
    const actions = chargeActions({ completeAndChargeBookingAction: server.action })
    const second = ended({ id: 'b2', courtId: 'c2', guestName: 'Pedro Sosa' })
    const courts = [...COURTS, { ...COURTS[0]!, id: 'c2', name: 'Cancha 2' }]
    render(shell(actions, [ended(), second], courts))

    fireEvent.click(screen.getByRole('button', { name: /^Cobrar los/ }))
    const card = () => screen.getByRole('group', { name: /Lucía Méndez/, hidden: true })
    fireEvent.click(within(card()).getByRole('button', { name: /^Pagó uno/ }))
    await within(card()).findByRole('button', { name: /^Reintentar cobro de/ })

    fireEvent.click(within(card()).getByRole('button', { name: 'Ver todo el turno' }))
    const full = () => screen.getAllByRole('dialog').at(-1)!
    fireEvent.click(await within(full()).findByRole('button', { name: /^Reintentar cobro de/ }))
    await waitFor(() => expect(server.keys).toHaveLength(2))
    expect(server.keys[1]).toBe(server.keys[0])

    // La tarjeta de abajo, que mandó el primero, ya no lo ofrece; lo que cobre
    // ahora es plata nueva y no puede heredar la clave.
    await waitFor(() =>
      expect(
        within(card()).queryByRole('button', { name: /^Reintentar cobro de/, hidden: true }),
      ).toBeNull(),
    )
    await waitFor(() =>
      expect(within(full()).getByRole('button', { name: 'Cerrar' })).toBeEnabled(),
    )
    fireEvent.click(within(full()).getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
    const payOne = () => within(card()).getByRole('button', { name: /^Pagó uno/, hidden: true })
    await waitFor(() => expect(payOne()).toBeEnabled())
    fireEvent.click(payOne())
    await waitFor(() => expect(server.keys).toHaveLength(3))
    expect(server.keys[2]).not.toBe(server.keys[0])
  })
})

describe('modal de un turno con un cobro sin confirmar', () => {
  it.each([
    ['Esc', async () => pressEscape()],
    ['la X', async () => fireEvent.click(closeButton())],
    ['tocar afuera', tapOutside],
  ])('%s cierra, y al reabrir sigue el reintento', async (_name, leave) => {
    const actions = chargeActions()
    const onClose = vi.fn()
    const view = render(modal(actions, { onClose }))
    await payOneAndLoseConnection()
    await leave()
    expect(onClose).toHaveBeenCalledTimes(1)

    view.unmount()
    render(modal(actions))
    expect(retryButton()).toBeEnabled()
  })

  // El ⋯ junta saldar, no pagó, cancelar, ausente, editar y reprogramar: apagado el botón,
  // ninguna se puede abrir. Cantina es su propio botón.
  it.each(['Más acciones del turno', 'Sumar cantina al turno'])(
    '"%s" queda trabado, también al reabrir',
    async (label) => {
      const actions = chargeActions({
        listBookingConsumosAction: vi.fn(async () => ({ success: true as const, consumos: [] })),
        settleTabAction: ok() as never,
        cancelTabAction: ok() as never,
      })
      const canteen = canteenActions()
      const view = render(modal(actions, { canteen }))
      await waitFor(() => expect(screen.getByRole('button', { name: label })).toBeEnabled())
      await payOneAndLoseConnection()
      expect(screen.getByRole('button', { name: label })).toBeDisabled()
      view.unmount()
      render(modal(actions, { canteen }))
      expect(screen.getByRole('button', { name: label })).toBeDisabled()
    },
  )

  it('el menú de editar queda trabado', async () => {
    render(modal(chargeActions()))
    const menu = () => screen.getByRole('button', { name: 'Más acciones del turno' })
    expect(menu()).toBeEnabled()
    await payOneAndLoseConnection()
    expect(menu()).toBeDisabled()
  })

  it('un envío que sigue en camino cuando la pantalla se va no deja mandar otro', async () => {
    let fail!: (err: Error) => void
    const completeAndChargeBookingAction = vi.fn(
      () => new Promise<never>((_resolve, reject) => (fail = reject)),
    )
    const actions = chargeActions({ completeAndChargeBookingAction })
    const view = render(modal(actions))
    await perPlayerTab()
    fireEvent.click(screen.getByRole('button', { name: PAY_ONE }))
    view.unmount()

    const onClose = vi.fn()
    render(modal(actions, { onClose }))
    await perPlayerTab()
    // El cobro va saliendo desde la otra pantalla: este botón no se usó, así que dice lo
    // suyo ("Sumar pago de…") pero queda trabado.
    expect(screen.getByRole('button', { name: /Procesando|^Sumar pago de|^Cobrar/ })).toBeDisabled()
    // El envío salió de otra pantalla: esta se puede cerrar igual.
    pressEscape()
    expect(onClose).toHaveBeenCalledTimes(1)

    await act(async () => fail(new TypeError('Failed to fetch')))
    expect(await findRetry()).toBeEnabled()
    expect(completeAndChargeBookingAction).toHaveBeenCalledTimes(1)
  })
})

describe('refrescar con un cobro guardado', () => {
  async function leaveWithDoubt() {
    render(shell(chargeActions()))
    openBooking()
    await payOneAndLoseConnection()
    router.refresh.mockClear()
    pressEscape()
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
  }

  it('con camino al servidor, salir refresca', async () => {
    await leaveWithDoubt()
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })

  it('sin camino al servidor no refresca: Next recargaría la página y se olvidaría', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    await leaveWithDoubt()
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(router.refresh).not.toHaveBeenCalled()
  })
})

describe('descartar un cobro sin confirmar', () => {
  it('está sin esperar un rechazo, avisa el riesgo y deja el turno libre', async () => {
    const actions = chargeActions()
    const view = render(modal(actions))
    await payOneAndLoseConnection()
    expect(screen.getByText(/fijate en Caja si ya figura/)).toBeInTheDocument()

    await clickWhenBack(screen.getByRole('button', { name: 'Descartar' }))

    expect(retryButton()).toBeNull()
    // El turno quedó libre: el menú vuelve a andar y ofrece saldar.
    const more = screen.getByRole('button', { name: 'Más acciones del turno' })
    await waitFor(() => expect(more).toBeEnabled())
    fireEvent.pointerDown(more, { button: 0, ctrlKey: false })
    fireEvent.click(more)
    expect(
      await screen.findByRole('menuitem', { name: 'Ya lo pagó antes (mes o pack)' }),
    ).toBeInTheDocument()
    view.unmount()
    render(modal(actions))
    expect(retryButton()).toBeNull()
  })

  it('sin red no descarta: se quedaría sin releer el saldo', async () => {
    render(modal(chargeActions()))
    await payOneAndLoseConnection()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    await clickWhenBack(screen.getByRole('button', { name: 'Descartar' }))

    expect(screen.getByText('Sin conexión: descartalo cuando vuelva.')).toBeInTheDocument()
    expect(retryButton()).toBeInTheDocument()
    vi.restoreAllMocks()
  })

  it('en "Cobrar varios" también está, y no traba la salida esperando datos que no cambian', () => {
    doubt()
    const onClose = vi.fn()
    render(
      <CobrarVariosDialog
        bookings={[ended()]}
        courts={COURTS}
        nowMs={NOW_MS}
        actions={chargeActions()}
        onMutated={vi.fn()}
        onOpenBooking={vi.fn()}
        onClose={onClose}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(retryButton()).toBeNull()
    fireEvent.click(closeButton())
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('con un saldado de turno fijo en duda y sin camino al servidor no descarta', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    await sendSettlement(
      {
        abonadoId: 'fijo-1',
        kind: 'pack',
        creditsTotal: 4,
        paymentOrigin: 'already_settled',
        amount: 0,
      },
      async () => {
        throw new TypeError('Failed to fetch')
      },
    )
    doubt()
    render(modal(chargeActions()))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    })

    expect(getChargeAttempt('b1')).not.toBeNull()
    expect(screen.getByText('Sin conexión: descartalo cuando vuelva.')).toBeInTheDocument()
  })

  it.each([
    ['sin camino al servidor no descarta ninguno', false],
    ['con respuesta descarta solo el pedido', true],
  ])('habiendo otra duda guardada, %s', async (_name, reachable) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        if (!reachable) throw new TypeError('Failed to fetch')
        return new Response()
      }),
    )
    doubt()
    setChargeAttempt('b2', getChargeAttempt('b1'))
    render(modal(chargeActions()))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    })

    expect(getChargeAttempt('b1') === null).toBe(reachable)
    expect(getChargeAttempt('b2')).not.toBeNull()
    expect(screen.queryByText('Sin conexión: descartalo cuando vuelva.') === null).toBe(reachable)
  })
})

describe('"Cobrar varios" con un cobro sin confirmar', () => {
  function many(actions: SlotPanelActions, onClose = vi.fn()) {
    return (
      <CobrarVariosDialog
        bookings={[ended()]}
        courts={COURTS}
        nowMs={NOW_MS}
        actions={actions}
        onMutated={vi.fn()}
        onOpenBooking={vi.fn()}
        onClose={onClose}
      />
    )
  }

  async function loseCharge() {
    fireEvent.click(screen.getByRole('button', { name: /^Pagó uno/ }))
    await findRetry()
  }

  it('cerrar el diálogo y reabrirlo conserva el reintento', async () => {
    const actions = chargeActions()
    const onClose = vi.fn()
    const view = render(many(actions, onClose))
    await loseCharge()
    await waitFor(() => expect(retryButton()).toBeEnabled())
    fireEvent.click(closeButton())
    expect(onClose).toHaveBeenCalledTimes(1)
    view.unmount()
    render(many(actions))
    expect(retryButton()).toBeEnabled()
  })

  it('"No pagó" queda trabado', async () => {
    render(many(chargeActions()))
    await loseCharge()
    expect(screen.getByRole('button', { name: 'No pagó' })).toBeDisabled()
  })
})

describe('/reservas/[id] con un cobro sin confirmar', () => {
  const page = (actions: SlotPanelActions) => (
    <BookingCharges
      booking={ended()}
      charges={[]}
      chargesTotal={0}
      actions={{ settleTabAction: vi.fn(), ...actions }}
    />
  )

  it('irse de la página y volver muestra el reintento, sin ofrecer saldar ni esconderlo', async () => {
    const server = lostResponseServer()
    const actions = chargeActions({ addBookingChargeAction: server.action })
    const view = render(page(actions))
    fireEvent.click(screen.getByRole('button', { name: /^Cobrar/ }))
    await findRetry()
    view.unmount()

    render(page(actions))
    expect(retryButton()).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ya lo pagó antes (mes o pack)' })).toBeNull()
  })

  it('hasta que llegan los datos nuevos no se puede volver a cobrar', async () => {
    let arrive!: () => void
    router.refresh.mockImplementationOnce(() => new Promise<void>((resolve) => (arrive = resolve)))
    doubt()
    render(page(chargeActions()))
    // Sin el formulario no hay con qué cobrar: vuelve recién con los datos nuevos.
    const add = () => screen.getByRole('button', { name: /^Cobrar/ })

    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Descartar' })).toBeNull())
    expect(
      screen.queryByRole('button', { name: /^Cobrar/ })?.hasAttribute('disabled') ?? true,
    ).toBe(true)

    // Se contesta antes de terminar: una transición colgada traba las de otros archivos.
    await act(async () => arrive())
    await waitFor(() => expect(add()).toBeEnabled())
  })

  it('un cobro con consumos que salió desde Hoy se reintenta desde acá', async () => {
    const ok = async () => ({ success: true as const })
    const settleTabAction = vi.fn(async () => ({ success: true as const, total: 500_000 }))
    const completeAndChargeBookingAction = vi.fn(ok)
    doubt({ legs: [{ tabId: 't1', total: 500_000, key: 'leg-1', method: 'cash' }] })
    render(page(chargeActions({ settleTabAction, completeAndChargeBookingAction })))

    fireEvent.click(await findRetry())

    await waitFor(() => expect(completeAndChargeBookingAction).toHaveBeenCalledTimes(1))
    expect(settleTabAction).toHaveBeenCalledWith(
      expect.objectContaining({ tabId: 't1', clientIdempotencyKey: 'leg-1' }),
    )
    expect(completeAndChargeBookingAction).toHaveBeenCalledWith(
      expect.objectContaining({ clientIdempotencyKey: 'k1' }),
    )
  })

  it.each([
    [6_000_000, true],
    [0, false],
  ])('con $%i pendientes, "Cancelar reserva" trabado: %s', async (pendingCents, locked) => {
    const actions = chargeActions()
    render(
      <>
        {page(actions)}
        <BookingActions
          bookingId="b1"
          status="confirmed"
          depositStatus="not_required"
          depositAmount={0}
          paymentMethod={null}
          priceSnapshot={6_000_000}
          chargesTotal={0}
          pendingCents={pendingCents}
          guestName="Lucía Méndez"
          guestPhone={null}
          bookingDate="2026-09-17"
          timeStart="20:00"
          cancellationPolicyHours={24}
          completeAndChargeBookingAction={vi.fn()}
          markNoShowAction={vi.fn()}
          revertNoShowAction={vi.fn()}
          cancelBookingAction={vi.fn()}
        />
      </>,
    )
    const cancel = () => screen.getByRole('button', { name: 'Cancelar reserva' })
    expect(cancel()).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: /^Cobrar/ }))
    await findRetry()
    expect(cancel().hasAttribute('disabled')).toBe(locked)
  })
})

describe('cantina de un turno con una anotada sin confirmar', () => {
  it('un corte al anotar avisa y, al reintentar, viaja con la misma clave: no se anota dos veces', async () => {
    const createTabAction = vi
      .fn<(input: { clientIdempotencyKey: string }) => Promise<unknown>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ success: true, tabId: 't1', total: PRODUCT.price })
    const actions = chargeActions({
      listBookingConsumosAction: vi.fn(async () => ({ success: true as const, consumos: [] })),
      settleTabAction: ok() as never,
      cancelTabAction: ok() as never,
    })
    render(modal(actions, { canteen: canteenActions(createTabAction as never) }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Sumar cantina al turno' })).toBeEnabled(),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Sumar cantina al turno' }))
    fireEvent.click(await screen.findByRole('button', { name: `Uno más de ${PRODUCT.name}` }))
    const sumar = () => screen.getByRole('button', { name: /a la cuenta$/ })
    fireEvent.click(sumar())

    expect(await screen.findByText(/Se cortó la conexión/)).toBeInTheDocument()
    expect(createTabAction).toHaveBeenCalledTimes(1)
    // Ni se fue de la pantalla ni se perdió lo elegido: sigue en el catálogo para reintentar.
    expect(router.push).not.toHaveBeenCalled()
    await waitFor(() => expect(sumar()).toBeEnabled())
    fireEvent.click(sumar())

    await waitFor(() => expect(createTabAction).toHaveBeenCalledTimes(2))
    const [first, second] = createTabAction.mock.calls.map((c) => c[0].clientIdempotencyKey)
    expect(second).toBe(first)
  })
})

describe('Vender: F2 con el fiado abierto', () => {
  async function openTab(createTabAction: () => Promise<unknown>) {
    const product = canteenProduct()
    const sellTicketAction = vi.fn(async () => ({ success: true as const, total: product.price }))
    render(
      <Dialog open>
        <DialogContent>
          <VenderDialog
            products={[product]}
            topProductIds={[]}
            sellTicketAction={sellTicketAction as never}
            createTabAction={createTabAction as never}
            onUnconfirmedChange={vi.fn()}
            onSold={vi.fn()}
            onDiscarded={vi.fn()}
          />
        </DialogContent>
      </Dialog>,
    )
    const catalog = screen.getByTestId('canteen-catalog')
    fireEvent.click(within(catalog).getByRole('button', { name: new RegExp(`^${product.name}`) }))
    fireEvent.click(screen.getByRole('button', { name: 'Anotar como fiado' }))
    return { sellTicketAction, name: await screen.findByLabelText('¿A nombre de quién?') }
  }

  it('mientras se escribe el nombre no vende', async () => {
    const { sellTicketAction, name } = await openTab(vi.fn())
    await act(async () => {
      fireEvent.keyDown(name, { key: 'F2' })
    })
    expect(sellTicketAction).not.toHaveBeenCalled()
  })

  it('con el fiado en camino no vende lo mismo', async () => {
    // Se contesta al final: una acción async que no termina nunca deja trabadas las
    // transiciones de React de los archivos que corren después.
    let answer!: () => void
    const createTabAction = vi.fn(
      () => new Promise((resolve) => (answer = () => resolve({ success: false, error: 'x' }))),
    )
    const { sellTicketAction, name } = await openTab(createTabAction)
    fireEvent.change(name, { target: { value: 'Juan' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Anotar fiado ·/ }))
    })
    expect(createTabAction).toHaveBeenCalledTimes(1)
    await act(async () => {
      fireEvent.keyDown(screen.getByRole('button', { name: 'Anotando…' }), { key: 'F2' })
    })
    expect(sellTicketAction).not.toHaveBeenCalled()
    await act(async () => answer())
  })
})

describe('las otras puertas a un turno con un cobro sin confirmar', () => {
  const row = {
    origin: 'booking' as const,
    refId: 'b1',
    debtorName: 'Lucía Méndez',
    pendingCents: 6_000_000,
    paidCents: 0,
  }

  it('Caja > Cuentas no lo cobra ni lo da por perdido: lleva al turno', () => {
    doubt()
    render(<StreetMoneyChargeDialog row={row as never} onClose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /^Cobrar/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^No pag/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ir al turno' }))
    expect(router.push).toHaveBeenCalledWith('/reservas/b1')
  })

  it.each([
    ['con la duda', true],
    ['sin ella', false],
  ])('en la Grilla, %s: ni se salda con otros ni se arrastra', (_name, blocked) => {
    if (blocked) doubt()
    const onToggle = vi.fn()
    const onDrag = vi.fn()
    const card = (batchSelecting: boolean) => (
      <BookingCard
        booking={ended() as never}
        timeStart="20:00"
        isPast={false}
        col={0}
        row={0}
        courtName="Cancha 1"
        canDrag
        onDragPointerDown={onDrag}
        batchSelecting={batchSelecting}
        onToggleBatchSelect={onToggle}
      />
    )
    const view = render(card(false))
    fireEvent.pointerDown(screen.getByRole('button'))
    expect(onDrag).toHaveBeenCalledTimes(blocked ? 0 : 1)
    view.rerender(card(true))
    fireEvent.click(screen.getByRole('button'))
    expect(onToggle).toHaveBeenCalledTimes(blocked ? 0 : 1)
  })

  it.each([
    ['con un turno abierto mientras tanto no corre', true, 0],
    ['con la pizarra a la vista corre', false, 1],
  ])('el refresco de Hoy %s', async (_name, opens, refreshes) => {
    doubt()
    let answer!: () => void
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (answer = () => resolve(new Response())))),
    )
    render(shell(chargeActions()))
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    if (opens) openBooking()
    await act(async () => answer())
    expect(router.refresh).toHaveBeenCalledTimes(refreshes)
  })
})
