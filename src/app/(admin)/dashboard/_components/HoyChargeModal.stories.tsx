import { useState, useTransition } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { BookingChargeEntry, SlotPanelActions } from '@/components/booking/slot-panel/actions'
import type { BookingConsumo, CanteenProductRow } from '@/modules/canteen/canteen.types'
import type { BoardBooking } from '@/lib/dashboard/today-board'
import { rejectChangedBalance, rejectUncheckedKey } from '@/shared/types/action-result'
import { HoyChargeModal, type HoyCourt } from './HoyChargeModal'
import type { CanteenPickerActions } from './CanteenPicker'

/**
 * La Caja Rápida (docs/decisions/2026-12-04-caja-rapida.md). El punto de estas stories
 * no es el aspecto sino el comportamiento, que es donde está el riesgo (plata):
 *  - cada atajo (Todo, un equipo, N jugadores, monto a mano) llama a la acción
 *    correcta con el monto, el equipo y los jugadores correctos;
 *  - la × de un pago lo anula con confirmación;
 *  - el modal SE QUEDA ABIERTO después de cobrar y muestra el saldo nuevo;
 *  - dos cobros seguidos nunca viajan con la misma clave de idempotencia;
 *  - mientras los datos se refrescan, los controles de cobro están apagados.
 *
 * El "Harness" hace de servidor: aplica lo que cobran las acciones y, al
 * refrescar, devuelve el turno con el saldo nuevo — igual que `router.refresh()`.
 *
 * Reloj FIJO (viernes 18/09/2026, 21:05 ART): "Terminó hace 5 min" es parte de
 * lo que se asevera.
 */
const DAY = '2026-09-18'
const art = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number)
  return Date.parse(`${DAY}T00:00:00Z`) + ((h ?? 0) + 3) * 3_600_000 + (m ?? 0) * 60_000
}
const NOW_MS = art('21:05')

/** Cuánto tarda el refresco simulado: lo justo para ver el estado "bloqueado". */
const REFRESH_MS = 30

const COURTS: HoyCourt[] = [
  {
    id: 'c1',
    name: 'Cancha 1',
    status: 'online',
    capacity: 10,
    pricing: { rules: [] } as unknown as HoyCourt['pricing'],
  },
]

/** $60.000, terminó hace 5 minutos, sin nada cobrado: el caso del mostrador. */
function terminado(over: Partial<BoardBooking> = {}): BoardBooking {
  return {
    id: 'b1',
    courtId: 'c1',
    date: DAY,
    timeStart: '20:00',
    timeEnd: '21:00',
    startsAtMs: art('20:00'),
    endsAtMs: art('21:00'),
    status: 'confirmed',
    type: 'spontaneous',
    guestName: null,
    playerFirstName: 'Juan',
    playerLastName: 'Pérez',
    priceSnapshot: 6_000_000,
    depositStatus: 'not_required',
    depositAmount: 0,
    totalPaid: 0,
    pending: 6_000_000,
    ...over,
  } as BoardBooking
}

/** El mismo turno pero todavía en juego: cobrar es un adelanto, no da por jugado. */
function enJuego(over: Partial<BoardBooking> = {}): BoardBooking {
  return terminado({
    timeStart: '21:00',
    timeEnd: '22:00',
    startsAtMs: art('21:00'),
    endsAtMs: art('22:00'),
    ...over,
  })
}

type Charged = { amount: number; method: string; team?: 1 | 2; players?: number }[]

/** Lo cobrado que el refresco simulado todavía no aplicó, en total y por equipo. */
type Pending = { current: number; team1: number; team2: number }

/** Lo que el "servidor" de las stories recuerda entre llamadas: pagos y cantina anotada. */
type ServerState = { charges: BookingChargeEntry[]; consumos: BookingConsumo[] }

type MockedActions = SlotPanelActions & {
  chargeDebtAction: ReturnType<typeof fn>
  completeAndChargeBookingAction: ReturnType<typeof fn>
  addBookingChargeAction: ReturnType<typeof fn>
  writeOffBookingAction: ReturnType<typeof fn>
  undoWriteOffAction: ReturnType<typeof fn>
  voidBookingChargeAction: ReturnType<typeof fn>
  settleTabAction: ReturnType<typeof fn>
}

/**
 * Cada acción de cobro es un `fn` real (se puede aseverar cuántas veces y con
 * qué) que además anota la plata para que el refresco simulado la aplique.
 */
function makeActions(
  charged: Pending,
  server: ServerState,
  fail?: string,
  networkError = false,
  rejectRetry?: string,
  changedOnRetry?: string,
): MockedActions {
  // Por clave, no por cantidad de llamadas: volver a correr la story monta el
  // modal con una clave nueva y arranca otra vez por el corte.
  const cut = new Set<string>()
  const collect = async (input: { charges: Charged; clientIdempotencyKey?: string }) => {
    // Se corta la conexión: el cobro pudo haber entrado o no, y no se sabe cuál.
    if (networkError) throw new Error('Failed to fetch')
    if (rejectRetry || changedOnRetry) {
      const key = input.clientIdempotencyKey ?? ''
      if (cut.has(key)) {
        if (rejectRetry) return rejectUncheckedKey(rejectRetry)
        // Lo que cobró el otro dispositivo: llega con el próximo refresco.
        charged.current = 3_000_000
        return rejectChangedBalance(changedOnRetry!)
      }
      cut.add(key)
      throw new Error('Failed to fetch')
    }
    if (fail) return { success: false as const, error: fail }
    for (const c of input.charges) {
      charged.current += c.amount
      if (c.team === 1) charged.team1 += c.amount
      if (c.team === 2) charged.team2 += c.amount
      server.charges.push({
        id: `cf-${server.charges.length + 1}`,
        amount: c.amount,
        method: c.method as BookingChargeEntry['method'],
        team: c.team ?? null,
        players: c.players ?? null,
        occurredAt: new Date(NOW_MS).toISOString(),
        voidable: true,
      })
    }
    return { success: true as const }
  }
  return {
    chargeDebtAction: fn(collect),
    completeAndChargeBookingAction: fn(collect),
    addBookingChargeAction: fn(collect),
    writeOffBookingAction: fn(async (input: { expectedPendingCents: number }) => ({
      success: true as const,
      amount: input.expectedPendingCents,
    })),
    undoWriteOffAction: fn(async () => ({ success: true as const })),
    markNoShowAction: fn(async () => ({ success: true as const })),
    revertNoShowAction: fn(async () => ({ success: true as const })),
    cancelBookingAction: fn(async () => ({ success: true as const })),
    listRescheduleSlotsAction: fn(async () => ({
      success: true as const,
      slots: [],
      minDate: DAY,
      maxDate: DAY,
    })),
    rescheduleBookingAction: fn(async () => ({ success: true })),
    releaseBlockAction: fn(async () => ({ success: true as const })),
    confirmDepositPaymentAction: fn(async () => ({ success: true as const })),
    editBookingAction: fn(async () => ({ success: true as const })),
    getBookingEditDetailAction: fn(async () => ({
      success: true as const,
      guestPhone: null,
      createdByStaff: null,
    })),
    listBookingChargesAction: fn(async () => ({
      success: true as const,
      charges: [...server.charges],
    })),
    // Anular: el "servidor" saca el pago y la plata vuelve a faltar en el próximo refresco.
    voidBookingChargeAction: fn(async (input: { cashFlowId: string }) => {
      const entry = server.charges.find((c) => c.id === input.cashFlowId)
      if (!entry) return { success: false as const, error: 'Ese pago ya no está.' }
      server.charges = server.charges.filter((c) => c !== entry)
      charged.current -= entry.amount
      if (entry.team === 1) charged.team1 -= entry.amount
      if (entry.team === 2) charged.team2 -= entry.amount
      return { success: true as const, amount: entry.amount }
    }),
    listBookingConsumosAction: fn(async () => ({
      success: true as const,
      consumos: [...server.consumos],
    })),
    settleTabAction: fn(async (input: { tabId: string }) => {
      const tab = server.consumos.find((c) => c.tabId === input.tabId)
      server.consumos = server.consumos.filter((c) => c.tabId !== input.tabId)
      return { success: true as const, total: tab?.totalAmount ?? 0 }
    }),
    cancelTabAction: fn(async (input: { tabId: string }) => {
      server.consumos = server.consumos.filter((c) => c.tabId !== input.tabId)
      return { success: true as const }
    }),
  }
}

const PRODUCTS: CanteenProductRow[] = [
  {
    id: 'p-cerveza',
    tenantId: 't1',
    name: 'Cerveza',
    price: 250_000,
    cost: null,
    stock: 24,
    minStock: null,
    isActive: true,
    sortOrder: 0,
    category: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  },
  {
    id: 'p-agua',
    tenantId: 't1',
    name: 'Agua',
    price: 150_000,
    cost: null,
    stock: null,
    minStock: null,
    isActive: true,
    sortOrder: 1,
    category: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  },
]

/** "+ Cantina": el catálogo y anotar al turno, contra el mismo "servidor". */
function makeCanteen(server: ServerState): CanteenPickerActions & {
  createTabAction: ReturnType<typeof fn>
} {
  return {
    listCatalogAction: fn(async () => ({ success: true as const, products: PRODUCTS })),
    createTabAction: fn(
      async (input: { lines: { productId: string; qty: number }[]; bookingId: string }) => {
        const items = input.lines.map((l) => ({
          name: PRODUCTS.find((p) => p.id === l.productId)?.name ?? '?',
          qty: l.qty,
        }))
        const totalAmount = input.lines.reduce(
          (sum, l) => sum + (PRODUCTS.find((p) => p.id === l.productId)?.price ?? 0) * l.qty,
          0,
        )
        server.consumos.push({ tabId: `tab-${server.consumos.length + 1}`, totalAmount, items })
        return {
          success: true as const,
          tabId: `tab-${server.consumos.length}`,
          total: totalAmount,
        }
      },
    ),
  } as unknown as CanteenPickerActions & { createTabAction: ReturnType<typeof fn> }
}

type HarnessProps = {
  initial: BoardBooking
  actions: MockedActions
  canteen: CanteenPickerActions & { createTabAction: ReturnType<typeof fn> }
  /** Plata que las acciones cobraron y el refresco simulado todavía no aplicó. */
  charged: Pending
  onClose: () => void
  /** Se llama cada vez que el modal pide refrescar la pantalla. */
  onRefresh: () => void
  forceRefreshing?: boolean
}

function Harness({
  initial,
  actions,
  canteen,
  charged,
  onClose,
  onRefresh,
  forceRefreshing = false,
}: HarnessProps) {
  const [booking, setBooking] = useState(initial)
  const [refreshing, startRefresh] = useTransition()

  // Lo que hace `router.refresh()` en `HoyShell`: un rato después llega el turno con el
  // saldo nuevo, y en ese rato `isRefreshing` está prendido. Va en una transición y no
  // con un `setState` suelto en un timer, para que el saldo nuevo y el desbloqueo del
  // cobro se pinten juntos: suelto, en una máquina cargada el saldo llegaba primero, con
  // los botones todavía en "Procesando…", y el clic siguiente de la story se perdía.
  function onMutated() {
    onRefresh()
    startRefresh(async () => {
      await new Promise((resolve) => setTimeout(resolve, REFRESH_MS))
      // Se lee y se vacía ANTES del updater: React puede correr un updater dos veces,
      // y adentro tiene que ser puro.
      const paid = { ...charged }
      charged.current = 0
      charged.team1 = 0
      charged.team2 = 0
      // Después del `await` hay que volver a abrir la transición.
      startRefresh(() =>
        setBooking((b) => {
          // Con una anulación `paid.current` es negativo: la plata vuelve a faltar.
          const pending = Math.max(0, (b.pending ?? 0) - paid.current)
          const totalPaid = (b.totalPaid ?? 0) + paid.current
          // El servidor suma aparte lo cobrado a cada equipo (`booking_team`).
          const team1Paid = (b.team1Paid ?? 0) + paid.team1
          const team2Paid = (b.team2Paid ?? 0) + paid.team2
          return {
            ...b,
            totalPaid,
            pending,
            team1Paid,
            team2Paid,
            // Cobrar un turno terminado lo da por jugado, como el servidor. Sin plata
            // de por medio (refresco tras un rechazo) el estado no cambia.
            status:
              paid.current > 0 && b.status === 'confirmed' && b.endsAtMs <= NOW_MS
                ? 'completed'
                : b.status,
          }
        }),
      )
    })
  }

  return (
    <HoyChargeModal
      booking={booking}
      courtName="Cancha 1"
      courts={COURTS}
      dayBookings={[booking]}
      daySlots={[]}
      nowMs={NOW_MS}
      isRefreshing={refreshing || forceRefreshing}
      actions={actions}
      canteen={canteen}
      onClose={onClose}
      onMutated={onMutated}
    />
  )
}

const meta = {
  title: 'Admin/Dashboard/HoyChargeModal',
  component: Harness,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Harness>

export default meta
type Story = StoryObj<typeof meta>

/**
 * El diálogo. Entra con una animación de opacidad (`fade-in`): mientras dura,
 * `toBeVisible` falla sobre todo lo que tiene adentro, así que se espera a que
 * termine antes de aseverar nada.
 */
async function openDialog() {
  const element = await screen.findByRole('dialog')
  await waitFor(() => expect(element).toBeVisible())
  return within(element)
}

/** Arma los args de una story: el turno, acciones espía nuevas y el cierre espía. */
function scenario(
  initial: BoardBooking,
  opts: {
    fail?: string
    forceRefreshing?: boolean
    networkError?: boolean
    rejectRetry?: string
    /** Pagos que el turno ya tenía al abrir. */
    charges?: BookingChargeEntry[]
    /** Cantina ya anotada al turno. */
    consumos?: BookingConsumo[]
    /** El reintento llega con el saldo cambiado: el motivo que contesta el servidor. */
    changedOnRetry?: string
  } = {},
): HarnessProps {
  const charged = { current: 0, team1: 0, team2: 0 }
  const server: ServerState = {
    charges: [...(opts.charges ?? [])],
    consumos: [...(opts.consumos ?? [])],
  }
  return {
    initial,
    charged,
    actions: makeActions(
      charged,
      server,
      opts.fail,
      opts.networkError,
      opts.rejectRetry,
      opts.changedOnRetry,
    ),
    canteen: makeCanteen(server),
    onClose: fn(),
    onRefresh: fn(),
    forceRefreshing: opts.forceRefreshing,
  }
}

/** Abre el ⋯ de la cabecera y devuelve el menú (va en un portal, fuera del diálogo). */
async function openMenu(dialog: ReturnType<typeof within>) {
  await userEvent.click(dialog.getByRole('button', { name: 'Más acciones del turno' }))
  return within(await screen.findByRole('menu'))
}

/**
 * "Todo" sobre un turno que terminó: un solo botón con el monto, da por jugado y cobra.
 * El modal SIGUE ABIERTO y dice "Pagado"; "Listo" lo cierra.
 */
export const CobrarTodoQuedaPagado: Story = {
  args: scenario(terminado()),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await expect(dialog.getByText('Juan Pérez')).toBeVisible()
    await expect(dialog.getByText(/Cancha 1 F5 · 20:00 a 21:00/)).toBeVisible()
    await expect(dialog.getByText(/Terminó hace 5 min/)).toBeVisible()
    await expect(dialog.getByText('Falta cobrar')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Todo' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await userEvent.click(dialog.getByRole('button', { name: /^Cobrar \$\s60\.000$/ }))
    await waitFor(() =>
      expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledTimes(1),
    )
    await expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: 'b1',
        charges: [{ amount: 6_000_000, method: 'cash' }],
      }),
    )

    // Sigue abierto, y ahora dice que está pagado, con el pago en la lista.
    await waitFor(() => expect(dialog.getByText('Pagado')).toBeVisible())
    await waitFor(() =>
      expect(dialog.getByRole('region', { name: 'Pagos del turno' })).toHaveTextContent(
        /60\.000 · Efectivo/,
      ),
    )
    await expect(args.onClose).not.toHaveBeenCalled()
    await userEvent.click(dialog.getByRole('button', { name: 'Listo' }))
    await expect(args.onClose).toHaveBeenCalledTimes(1)
  },
}

/**
 * Equipo 1 y después Equipo 2. El primero es un pago parcial ("Sumar pago de"): viaja
 * con su equipo y el modal queda abierto con el Equipo 2 ya elegido. Como el turno
 * quedó jugado, el segundo cobro va por la acción de saldo, no por la de terminar.
 */
export const EquipoUnoYDespuesEquipoDos: Story = {
  args: scenario(terminado()),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('button', { name: 'Equipo 1' }))
    await userEvent.click(dialog.getByRole('button', { name: /^Sumar pago de \$\s30\.000$/ }))
    await waitFor(() =>
      expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
        expect.objectContaining({ charges: [{ amount: 3_000_000, method: 'cash', team: 1 }] }),
      ),
    )

    // El Equipo 1 queda quieto con su tilde y el Equipo 2 elegido, con lo que resta.
    await waitFor(() => expect(dialog.getByText('Equipo 1 pagó')).toBeVisible())
    await expect(dialog.getByRole('button', { name: 'Equipo 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    const cta = dialog.getByRole('button', { name: /^Cobrar \$\s30\.000$/ })
    await waitFor(() => expect(cta).toBeEnabled())

    await userEvent.click(cta)
    await waitFor(() => expect(args.actions.chargeDebtAction).toHaveBeenCalledTimes(1))
    await expect(args.actions.chargeDebtAction).toHaveBeenCalledWith(
      expect.objectContaining({ charges: [{ amount: 3_000_000, method: 'cash', team: 2 }] }),
    )
    await waitFor(() => expect(dialog.getByText('Pagado')).toBeVisible())
  },
}

/**
 * De a un jugador, con Enter. Sobre un turno EN JUEGO, así los dos cobros van por la
 * misma acción y se puede aseverar lo que importa: cada uno viaja con SU clave de
 * idempotencia y con cuántos jugadores pagó. Después de un pago por jugador queda
 * otro jugador elegido (decisión del dueño): Enter otra vez cobra al siguiente.
 */
export const JugadoresUnoPorUnoConEnter: Story = {
  args: scenario(enJuego()),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('button', { name: 'Un jugador más' }))
    const amount = dialog.getByRole('textbox')
    await waitFor(() => expect(amount).toHaveValue('6.000'))
    await expect(dialog.getByRole('button', { name: /^Sumar pago de \$\s6\.000$/ })).toBeEnabled()

    await userEvent.click(amount)
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(args.actions.addBookingChargeAction).toHaveBeenCalledTimes(1))

    // Llegó el saldo nuevo: sigue elegido un jugador, listo para el siguiente.
    await waitFor(() =>
      expect(dialog.getByRole('region', { name: 'Resumen del cobro' })).toHaveTextContent(
        /54\.000/,
      ),
    )
    await waitFor(() => expect(dialog.getByRole('textbox')).toHaveValue('6.000'))
    await waitFor(() => expect(dialog.getByRole('textbox')).toBeEnabled())
    await userEvent.click(dialog.getByRole('textbox'))
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(args.actions.addBookingChargeAction).toHaveBeenCalledTimes(2))

    const [first, second] = (
      args.actions.addBookingChargeAction as unknown as {
        mock: { calls: Array<[{ clientIdempotencyKey: string; charges: Charged }]> }
      }
    ).mock.calls.map((call) => call[0])
    await expect(first!.charges).toEqual([{ amount: 600_000, method: 'cash', players: 1 }])
    await expect(second!.charges).toEqual([{ amount: 600_000, method: 'cash', players: 1 }])
    await expect(first!.clientIdempotencyKey).not.toEqual(second!.clientIdempotencyKey)
  },
}

/** Monto a mano: menos que todo es "Sumar pago de"; más de lo que falta no se puede. */
export const MontoAMano: Story = {
  args: scenario(terminado()),
  play: async ({ args }) => {
    const dialog = await openDialog()
    const amount = dialog.getByRole('textbox')
    await userEvent.clear(amount)
    await userEvent.type(amount, '70000')
    await expect(dialog.getByRole('alert')).toHaveTextContent(/Es más de lo que falta/)
    await expect(dialog.getByRole('button', { name: /^Cobrar/ })).toBeDisabled()

    await userEvent.clear(amount)
    await userEvent.type(amount, '25000')
    await userEvent.click(dialog.getByRole('radio', { name: 'Transferencia' }))
    await userEvent.click(dialog.getByRole('button', { name: /^Sumar pago de \$\s25\.000$/ }))
    await waitFor(() =>
      expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
        expect.objectContaining({ charges: [{ amount: 2_500_000, method: 'transfer' }] }),
      ),
    )
    // Queda precargado lo que resta, con el mismo medio.
    await waitFor(() => expect(dialog.getByRole('textbox')).toHaveValue('35.000'))
    await expect(dialog.getByRole('radio', { name: 'Transferencia' })).toBeChecked()
  },
}

/** Con seña y un pago: los renglones chicos y la línea "Total · Cobrado". */
export const ConSenaYUnPago: Story = {
  args: scenario(
    terminado({
      depositStatus: 'paid',
      depositAmount: 1_200_000,
      paymentMethod: 'mercadopago',
      totalPaid: 4_200_000,
      pending: 1_800_000,
      team1Paid: 3_000_000,
    }),
    {
      charges: [
        {
          id: 'cf-equipo-1',
          amount: 3_000_000,
          method: 'cash',
          team: 1,
          players: null,
          occurredAt: new Date(NOW_MS).toISOString(),
          voidable: true,
        },
      ],
    },
  ),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.getByText(/Total \$\s60\.000 · Cobrado \$\s42\.000/)).toBeVisible()
    const pagos = await dialog.findByRole('region', { name: 'Pagos del turno' })
    await waitFor(() => expect(pagos).toHaveTextContent(/12\.000 · Seña · Mercado Pago/))
    await waitFor(() => expect(pagos).toHaveTextContent(/30\.000 · Efectivo · Equipo 1/))
    // La seña no se anula desde acá: la pagó el jugador.
    await expect(within(pagos).getAllByRole('button', { name: /^Anular pago/ })).toHaveLength(1)
  },
}

/**
 * La × de un pago lo anula, con confirmación. Lo anulado vuelve a faltar y el pago
 * sale de la lista.
 */
export const AnularUnPago: Story = {
  args: scenario(
    terminado({
      status: 'completed',
      totalPaid: 3_000_000,
      pending: 3_000_000,
      team1Paid: 3_000_000,
    }),
    {
      charges: [
        {
          id: 'cf-equipo-1',
          amount: 3_000_000,
          method: 'cash',
          team: 1,
          players: null,
          occurredAt: new Date(NOW_MS).toISOString(),
          voidable: true,
        },
      ],
    },
  ),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(
      await dialog.findByRole('button', { name: /^Anular pago de \$\s30\.000 en efectivo$/ }),
    )
    const confirm = within(await screen.findByRole('dialog', { name: '¿Anular este pago?' }))
    // El diálogo entra con animación: se espera a que termine de aparecer.
    await waitFor(() => expect(confirm.getByText(/30\.000 en efectivo · Equipo 1/)).toBeVisible())
    await expect(args.actions.voidBookingChargeAction).not.toHaveBeenCalled()

    await userEvent.click(confirm.getByRole('button', { name: 'Anular pago' }))
    await waitFor(() =>
      expect(args.actions.voidBookingChargeAction).toHaveBeenCalledWith({
        bookingId: 'b1',
        cashFlowId: 'cf-equipo-1',
      }),
    )
    await waitFor(() =>
      expect(dialog.getByRole('region', { name: 'Resumen del cobro' })).toHaveTextContent(
        /60\.000/,
      ),
    )
    await expect(dialog.queryByRole('button', { name: /^Anular pago/ })).toBeNull()
  },
}

/** Lo que pagó el Equipo 2 queda del Equipo 2 al volver a abrir el turno otro rato. */
export const AbreConElEquipo2YaPagado: Story = {
  args: scenario(terminado({ totalPaid: 3_000_000, pending: 3_000_000, team2Paid: 3_000_000 })),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.getByText('Equipo 2 pagó')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Equipo 1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(dialog.getByRole('button', { name: /^Cobrar \$\s30\.000$/ })).toBeVisible()
  },
}

/** Sin nada que cobrar: "Pagado" y "Listo", ningún campo de cobro. */
export const YaPagado: Story = {
  args: scenario(terminado({ status: 'completed', totalPaid: 6_000_000, pending: 0 })),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.getByText('Pagado')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Listo' })).toBeVisible()
    await expect(dialog.queryByRole('textbox')).toBeNull()
  },
}

/**
 * El servidor rechaza el cobro: el modal refresca (el turno pudo haber cambiado
 * del otro lado), y el aviso queda a la vista y el modal abierto.
 */
export const ErrorDeCobro: Story = {
  args: scenario(terminado(), { fail: 'La caja no acepta cobros en este momento.' }),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('button', { name: /^Cobrar \$\s60\.000$/ }))
    await waitFor(() =>
      expect(dialog.getByText('La caja no acepta cobros en este momento.')).toBeVisible(),
    )
    await waitFor(() => expect(args.onRefresh).toHaveBeenCalledTimes(1))
    // Y se puede volver a intentar.
    await waitFor(() =>
      expect(dialog.getByRole('button', { name: /^Cobrar \$\s60\.000$/ })).toBeEnabled(),
    )
    // El refresco no se lleva el motivo.
    await expect(dialog.getByText('La caja no acepta cobros en este momento.')).toBeVisible()
    await expect(args.onClose).not.toHaveBeenCalled()
  },
}

/**
 * Un cobro que se corta por la red: no se sabe si entró. El ⋯ queda apagado (nada
 * cambia el turno por otro lado) y cerrar se puede igual: la duda queda guardada con
 * el turno. Con camino al servidor, cerrar además refresca la pantalla.
 */
export const CerrarConUnCobroSinConfirmarRefresca: Story = {
  args: scenario(terminado(), { networkError: true }),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('button', { name: /^Cobrar \$\s60\.000$/ }))
    await waitFor(() => expect(dialog.getByText(/Se cortó la conexión/)).toBeVisible())
    await expect(dialog.getByRole('button', { name: /Reintentar cobro/ })).toBeVisible()
    await expect(args.onRefresh).not.toHaveBeenCalled()
    await expect(dialog.getByRole('button', { name: 'Más acciones del turno' })).toBeDisabled()

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(args.onClose).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(args.onRefresh).toHaveBeenCalledTimes(1))
  },
}

/**
 * El cobro se corta y el reintento lo rechazan sin mirar la clave: sigue sin
 * saberse si entró. Quedan a la vista el motivo, el aviso y "Reintentar", y abajo
 * la salida "Descartar" con el riesgo escrito.
 */
export const ReintentoRechazadoOfreceDescartar: Story = {
  args: scenario(terminado(), {
    rejectRetry: 'Demasiadas operaciones en poco tiempo. Esperá unos segundos e intentá de nuevo.',
  }),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('button', { name: /^Cobrar \$\s60\.000$/ }))
    await userEvent.click(await dialog.findByRole('button', { name: /Reintentar cobro/ }))
    await waitFor(() => expect(dialog.getByText(/Demasiadas operaciones/)).toBeVisible())
    await expect(dialog.getByText(/Se cortó la conexión/)).toBeVisible()
    await waitFor(() =>
      expect(dialog.getByRole('button', { name: /Reintentar cobro/ })).toBeEnabled(),
    )
    await expect(dialog.getByRole('button', { name: 'Descartar' })).toBeEnabled()
    // No se sabe si entró: la pantalla no se refresca como ante un rechazo común.
    await expect(args.onRefresh).not.toHaveBeenCalled()
  },
}

/**
 * El cobro se corta, otro dispositivo cobra la mitad y acá se reintenta: no se anota.
 * Se va "Reintentar", llega el saldo nuevo y el motivo queda en un aviso que se
 * cierra sin cerrar el turno.
 */
export const ReintentoConElSaldoCambiado: Story = {
  args: scenario(terminado(), {
    changedOnRetry:
      'No anotamos este reintento: el saldo del turno cambió y ahora faltan $ 30.000. Fijate en Caja si ese cobro ya figura antes de cobrar de nuevo.',
  }),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(
      dialog.getByRole('button', { name: /Cobrar \$\s60\.000 y dar por jugado/ }),
    )
    await userEvent.click(await dialog.findByRole('button', { name: /Reintentar cobro/ }))

    const notice = await waitFor(() => {
      const element = document.querySelector<HTMLElement>('[data-toast]')
      if (!element) throw new Error('Todavía no apareció el aviso.')
      return element
    })
    await expect(notice).toHaveTextContent(/No anotamos este reintento/)
    await expect(args.actions.completeAndChargeBookingAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ expectedPendingCents: 6_000_000, expectedPaidCents: 0 }),
    )
    await waitFor(() =>
      expect(dialog.getByRole('button', { name: /^Cobrar \$\s30\.000/ })).toBeEnabled(),
    )
    await expect(dialog.queryByRole('button', { name: /Reintentar cobro/ })).toBeNull()

    // El aviso persiste: se cierra a mano, y no puede quedar para la story que sigue.
    await userEvent.click(notice.querySelector<HTMLElement>('[toast-close]')!)
    await waitFor(() => expect(document.querySelector('[data-toast]')).toBeNull())
    await expect(args.onClose).not.toHaveBeenCalled()
  },
}

/** Mientras los datos se refrescan, ningún control de cobro se puede tocar. */
export const RefrescandoBloqueaElCobro: Story = {
  args: scenario(terminado(), { forceRefreshing: true }),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.getByRole('button', { name: /^Cobrar \$\s60\.000$/ })).toBeDisabled()
    await expect(dialog.getByRole('textbox')).toBeDisabled()
    await expect(dialog.getByRole('button', { name: 'Sumar cantina al turno' })).toBeDisabled()
  },
}

/** Una seña sin pagar no se cobra en el mostrador: no hay campo ni botón de cobro. */
export const EsperandoSena: Story = {
  args: scenario(enJuego({ status: 'pending_payment' })),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.queryByRole('textbox')).toBeNull()
    await expect(dialog.queryByRole('button', { name: /^Cobrar/ })).toBeNull()
  },
}

/**
 * Esperando seña CON monto (paso 3, docs/decisions/2026-09-24-navegacion-panel.md):
 * "Cobrar seña $X" abre el mismo diálogo de método que ya usaba /reservas.
 */
export const EsperandoSenaConMontoOfreceCobrarla: Story = {
  args: scenario(
    enJuego({ status: 'pending_payment', depositStatus: 'pending', depositAmount: 450_000 }),
  ),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('button', { name: /^Cobrar seña \$\s4\.500$/ }))

    const body = within(document.body)
    const confirm = await body.findByRole('dialog', { name: 'Cobrar seña' })
    await expect(within(confirm).getByRole('radio', { name: 'Efectivo' })).toBeChecked()
    await userEvent.click(within(confirm).getByRole('button', { name: /^Cobrar \$\s4\.500$/ }))

    await waitFor(() =>
      expect(args.actions.confirmDepositPaymentAction).toHaveBeenCalledWith('b1', 'cash'),
    )
  },
}

/** Un bloqueo de mantenimiento no se cobra: se libera desde el ⋯. */
export const Bloqueo: Story = {
  args: scenario(enJuego({ type: 'block', priceSnapshot: 0, pending: 0, guestName: null })),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await expect(dialog.queryByRole('textbox')).toBeNull()
    await expect(dialog.queryByRole('button', { name: /^Cobrar/ })).toBeNull()

    const menu = await openMenu(dialog)
    await userEvent.click(menu.getByRole('menuitem', { name: 'Liberar bloqueo' }))
    const confirm = await within(document.body).findByRole('dialog', {
      name: 'Liberar bloqueo',
    })
    await userEvent.click(within(confirm).getByRole('button', { name: 'Liberar cancha' }))

    await waitFor(() => expect(args.actions.releaseBlockAction).toHaveBeenCalledWith('b1'))
  },
}

/** Un ausente no debe plata (veto "No-show NO es deuda") pero tampoco está "Pagado". */
export const Ausente: Story = {
  args: scenario(terminado({ status: 'no_show', depositStatus: 'captured', pending: 0 })),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.queryByText('Pagado')).toBeNull()
    const menu = await openMenu(dialog)
    // El menú entra con animación: se espera a que termine de aparecer.
    await waitFor(() =>
      expect(menu.getByRole('menuitem', { name: 'Deshacer ausencia' })).toBeVisible(),
    )
  },
}

/** Una hora de torneo no se cobra por turno. */
export const HoraDeTorneo: Story = {
  args: scenario(
    enJuego({
      type: 'tournament',
      tournamentId: 't1',
      priceSnapshot: 0,
      pending: 0,
      guestName: 'Copa',
    }),
  ),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.getByText(/Esta hora la ocupa un torneo/)).toBeVisible()
    await expect(dialog.getByRole('link', { name: 'Ir al torneo' })).toBeVisible()
  },
}

/** Jugado y con $25.000 sin cobrar: "No pagó" está en el ⋯, con confirmación y el monto que se vio. */
export const NoPagoDesdeElMenu: Story = {
  args: scenario(terminado({ status: 'completed', totalPaid: 3_500_000, pending: 2_500_000 })),
  play: async ({ args }) => {
    const dialog = await openDialog()
    const menu = await openMenu(dialog)
    await userEvent.click(menu.getByRole('menuitem', { name: /^No pagó/ }))

    const confirm = await within(document.body).findByRole('dialog', { name: /¿No pagó/ })
    await expect(confirm).toHaveTextContent(/El turno se cierra con lo que entró \(\$\s35\.000\)/)
    await expect(args.actions.writeOffBookingAction).not.toHaveBeenCalled()

    await userEvent.click(within(confirm).getByRole('button', { name: 'Sí, no pagó' }))
    await waitFor(() =>
      expect(args.actions.writeOffBookingAction).toHaveBeenCalledWith({
        bookingId: 'b1',
        expectedPendingCents: 2_500_000,
      }),
    )
  },
}

/** Si el turno todavía no terminó no hay nada que dar por perdido. */
export const NoPagoOcultoSiNoTermino: Story = {
  args: scenario(enJuego({ totalPaid: 1_000_000, pending: 5_000_000 })),
  play: async () => {
    const dialog = await openDialog()
    const menu = await openMenu(dialog)
    await expect(menu.queryByRole('menuitem', { name: /^No pagó/ })).toBeNull()
  },
}

/** Dado por perdido: "No pagó $X" en tono neutro, nunca "Pagado". */
export const TurnoPerdido: Story = {
  args: scenario(
    terminado({ status: 'completed', totalPaid: 3_500_000, pending: 0, writtenOff: 2_500_000 }),
  ),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.getByText(/No pagó \$\s25\.000/)).toBeVisible()
    await expect(dialog.queryByText('Pagado')).toBeNull()
  },
}

/**
 * Lo pedido durante el partido queda anotado en el turno: entra en "Falta cobrar", se
 * ve en la lista y el cobro que cierra la cuenta salda primero lo anotado y después
 * la cancha.
 */
export const CantinaAnotadaSeCobraConElCierre: Story = {
  args: scenario(terminado(), {
    consumos: [{ tabId: 'tab-1', totalAmount: 500_000, items: [{ name: 'Cerveza', qty: 2 }] }],
  }),
  play: async ({ args }) => {
    const dialog = await openDialog()
    const pagos = await dialog.findByRole('region', { name: 'Pagos del turno' })
    await waitFor(() => expect(pagos).toHaveTextContent(/Cantina \$\s5\.000 · 2 × Cerveza/))

    // $60.000 de cancha + $5.000 de cantina, en un solo botón.
    await userEvent.click(await dialog.findByRole('button', { name: /^Cobrar \$\s65\.000$/ }))
    await waitFor(() =>
      expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledTimes(1),
    )
    await expect(args.actions.settleTabAction).toHaveBeenCalledTimes(1)
    await expect(args.actions.settleTabAction).toHaveBeenCalledWith(
      expect.objectContaining({ tabId: 'tab-1', charges: [{ amount: 500_000, method: 'cash' }] }),
    )
    // La cancha viaja con su monto, sin la cantina.
    await expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
      expect.objectContaining({ charges: [{ amount: 6_000_000, method: 'cash' }] }),
    )
  },
}

/**
 * "+ Cantina": se elige lo que pidieron en el mismo modal, se anota al turno (sin
 * cobrar) y se vuelve al cobro con "Falta cobrar" sumado.
 */
export const SumarCantinaAlTurno: Story = {
  args: scenario(terminado()),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('button', { name: 'Sumar cantina al turno' }))
    await userEvent.click(await dialog.findByRole('button', { name: 'Uno más de Cerveza' }))
    await userEvent.click(dialog.getByRole('button', { name: 'Uno más de Cerveza' }))
    await userEvent.click(dialog.getByRole('button', { name: /^Sumar \$\s5\.000 a la cuenta$/ }))

    await waitFor(() =>
      expect(args.canteen.createTabAction).toHaveBeenCalledWith(
        expect.objectContaining({ bookingId: 'b1', lines: [{ productId: 'p-cerveza', qty: 2 }] }),
      ),
    )
    // De vuelta en el cobro, con la cantina sumada y nada cobrado todavía.
    await waitFor(() =>
      expect(dialog.getByRole('region', { name: 'Resumen del cobro' })).toHaveTextContent(
        /65\.000/,
      ),
    )
    await expect(args.actions.completeAndChargeBookingAction).not.toHaveBeenCalled()
  },
}
