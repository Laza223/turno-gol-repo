import { useState, useTransition } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import type { BoardBooking } from '@/lib/dashboard/today-board'
import { rejectChangedBalance, rejectUncheckedKey } from '@/shared/types/action-result'
import { HoyChargeModal, type HoyCourt } from './HoyChargeModal'

/**
 * El modal de cobro de Hoy. El punto de estas stories no es el aspecto sino el
 * comportamiento, que es donde está el riesgo (plata):
 *  - cada forma de cobrar (todo junto, por equipo, por jugador) llama a la
 *    acción correcta con el monto correcto;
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

type Charged = { amount: number; method: string; team?: 1 | 2 }[]

/** Lo cobrado que el refresco simulado todavía no aplicó, en total y por equipo. */
type Pending = { current: number; team1: number; team2: number }

type MockedActions = SlotPanelActions & {
  chargeDebtAction: ReturnType<typeof fn>
  completeAndChargeBookingAction: ReturnType<typeof fn>
  addBookingChargeAction: ReturnType<typeof fn>
  writeOffBookingAction: ReturnType<typeof fn>
  undoWriteOffAction: ReturnType<typeof fn>
}

/**
 * Cada acción de cobro es un `fn` real (se puede aseverar cuántas veces y con
 * qué) que además anota la plata para que el refresco simulado la aplique.
 */
function makeActions(
  charged: Pending,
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
  }
}

type HarnessProps = {
  initial: BoardBooking
  actions: MockedActions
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
      renderCanteenDialog={({ open }) => (open ? <p>[diálogo de cantina]</p> : null)}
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
    changedOnRetry?: string
  } = {},
): HarnessProps {
  const charged = { current: 0, team1: 0, team2: 0 }
  return {
    initial,
    charged,
    actions: makeActions(
      charged,
      opts.fail,
      opts.networkError,
      opts.rejectRetry,
      opts.changedOnRetry,
    ),
    onClose: fn(),
    onRefresh: fn(),
    forceRefreshing: opts.forceRefreshing,
  }
}

/**
 * Cobra "todo junto" sobre un turno que terminó: da por jugado y cobra. Después
 * de cobrar el modal SIGUE ABIERTO y dice "Cobrado ✓"; "Listo" lo cierra.
 */
export const TodoJuntoQuedaAbiertoYSeCierraConListo: Story = {
  args: scenario(terminado()),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await expect(dialog.getByText('Juan Pérez')).toBeVisible()
    await expect(dialog.getByText(/Terminó hace 5 min/)).toBeVisible()
    await expect(dialog.getByText('Falta cobrar')).toBeVisible()

    await userEvent.click(
      dialog.getByRole('button', { name: /Cobrar \$\s60\.000 y dar por jugado/ }),
    )
    await waitFor(() =>
      expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledTimes(1),
    )
    await expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: 'b1',
        charges: [{ amount: 6_000_000, method: 'cash' }],
      }),
    )

    // Sigue abierto, y ahora dice que está cobrado.
    await waitFor(() => expect(dialog.getByText('Cobrado ✓')).toBeVisible())
    await expect(args.onClose).not.toHaveBeenCalled()
    await userEvent.click(dialog.getByRole('button', { name: 'Listo' }))
    await expect(args.onClose).toHaveBeenCalledTimes(1)
  },
}

/**
 * Por equipo: los dos equipos lado a lado, cada uno con su "Cobrar". Cada cobro
 * viaja con su equipo. Tras el primero, el Equipo 1 queda "Pagó" y el segundo
 * sigue esperando; como el turno ya quedó jugado, el segundo cobro va por la
 * acción de saldo (`settle`), no por la de terminar.
 */
export const PorEquipo: Story = {
  args: scenario(terminado()),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('radio', { name: 'Por equipo' }))
    const team1 = within(dialog.getByRole('group', { name: 'Equipo 1' }))
    const team2 = within(dialog.getByRole('group', { name: 'Equipo 2' }))
    await expect(
      team1.getByRole('button', { name: /Cobrar \$\s30\.000 al Equipo 1/ }),
    ).toBeVisible()
    await expect(
      team2.getByRole('button', { name: /Cobrar \$\s30\.000 al Equipo 2/ }),
    ).toBeVisible()

    await userEvent.click(dialog.getByRole('button', { name: /Cobrar .* al Equipo 1/ }))
    await waitFor(() =>
      expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledTimes(1),
    )
    await expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
      expect.objectContaining({ charges: [{ amount: 3_000_000, method: 'cash', team: 1 }] }),
    )
    await waitFor(() =>
      expect(
        within(dialog.getByRole('group', { name: 'Equipo 1' })).getByText('Pagó'),
      ).toBeVisible(),
    )
    // El saldo nuevo y el desbloqueo llegan juntos: con "Pagó" a la vista, el otro
    // equipo ya se puede cobrar.
    await expect(dialog.getByRole('button', { name: /Cobrar .* al Equipo 2/ })).toBeEnabled()
    await expect(dialog.queryByRole('button', { name: /Cobrar .* al Equipo 1/ })).toBeNull()

    await userEvent.click(dialog.getByRole('button', { name: /Cobrar .* al Equipo 2/ }))
    await waitFor(() => expect(args.actions.chargeDebtAction).toHaveBeenCalledTimes(1))
    await expect(args.actions.chargeDebtAction).toHaveBeenCalledWith(
      expect.objectContaining({ charges: [{ amount: 3_000_000, method: 'cash', team: 2 }] }),
    )
    await waitFor(() => expect(dialog.getByText('Cobrado ✓')).toBeVisible())
  },
}

/**
 * El caso del dueño del piloto: paga primero UNO del Equipo 2. Se le descuenta al
 * Equipo 2 y no al total: el Equipo 1 sigue debiendo su mitad entera.
 */
export const PagaPrimeroUnoDelEquipo2: Story = {
  args: scenario(terminado()),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('radio', { name: 'Por equipo' }))

    await userEvent.click(dialog.getByRole('button', { name: /^Pagó uno .* del Equipo 2$/ }))
    await waitFor(() =>
      expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
        expect.objectContaining({ charges: [{ amount: 600_000, method: 'cash', team: 2 }] }),
      ),
    )

    // $60.000 en dos equipos de $30.000: el Equipo 2 debe $24.000 y el 1, los $30.000.
    await waitFor(() =>
      expect(
        within(dialog.getByRole('group', { name: 'Equipo 2' })).getByText(/Ya pagó \$\s6\.000/),
      ).toBeVisible(),
    )
    await expect(
      within(dialog.getByRole('group', { name: 'Equipo 2' })).getByRole('button', {
        name: /Cobrar \$\s24\.000 al Equipo 2/,
      }),
    ).toBeVisible()
    await expect(
      within(dialog.getByRole('group', { name: 'Equipo 1' })).getByRole('button', {
        name: /Cobrar \$\s30\.000 al Equipo 1/,
      }),
    ).toBeVisible()
  },
}

/**
 * Un equipo junta su mitad con dos medios (efectivo y transferencia): los dos
 * cobros salen en UN llamado, los dos con su equipo, y el botón dice la suma.
 */
export const UnEquipoPagaConDosMedios: Story = {
  args: scenario(terminado()),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('radio', { name: 'Por equipo' }))
    const team1 = within(dialog.getByRole('group', { name: 'Equipo 1' }))

    await userEvent.click(
      team1.getByRole('button', { name: 'Agregar otro medio de pago del Equipo 1' }),
    )
    const first = team1.getByRole('textbox', { name: 'Monto del Equipo 1 · cobro 1' })
    await userEvent.clear(first)
    await userEvent.type(first, '20000')
    await userEvent.type(
      team1.getByRole('textbox', { name: 'Monto del Equipo 1 · cobro 2' }),
      '10000',
    )

    await userEvent.click(team1.getByRole('button', { name: /Cobrar \$\s30\.000 al Equipo 1/ }))
    await waitFor(() =>
      expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
        expect.objectContaining({
          charges: [
            { amount: 2_000_000, method: 'cash', team: 1 },
            { amount: 1_000_000, method: 'transfer', team: 1 },
          ],
        }),
      ),
    )
  },
}

/**
 * Por jugador: "Pagó uno" una vez por cada uno. Sobre un turno EN JUEGO, así los
 * dos cobros van por la misma acción y se puede aseverar lo que importa: cada
 * uno viaja con SU clave de idempotencia. Con la misma clave, el servidor
 * tomaría el segundo por un reintento del primero y la plata no entraría.
 */
export const PorJugadorCobraUnoPorUnoConClavesDistintas: Story = {
  args: scenario(enJuego()),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('radio', { name: 'Por jugador' }))
    // El diálogo entra con una animación de opacidad: se espera a que termine.
    await waitFor(() =>
      expect(dialog.getByText(/Todavía no pagó nadie · Cada uno paga \$\s6\.000/)).toBeVisible(),
    )

    await userEvent.click(dialog.getByRole('button', { name: /Pagó uno/ }))
    await waitFor(() => expect(args.actions.addBookingChargeAction).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(dialog.getByText(/Pagaron 1 de 10/)).toBeVisible())
    // Recién cuando llegó el saldo nuevo se puede cobrar al siguiente.
    await waitFor(() => expect(dialog.getByRole('button', { name: /Pagó uno/ })).toBeEnabled())

    await userEvent.click(dialog.getByRole('button', { name: /Pagó uno/ }))
    await waitFor(() => expect(args.actions.addBookingChargeAction).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(dialog.getByText(/Pagaron 2 de 10/)).toBeVisible())

    const [first, second] = (
      args.actions.addBookingChargeAction as unknown as {
        mock: { calls: Array<[{ clientIdempotencyKey: string; charges: Charged }]> }
      }
    ).mock.calls.map((call) => call[0])
    await expect(first!.charges).toEqual([{ amount: 600_000, method: 'cash' }])
    await expect(second!.charges).toEqual([{ amount: 600_000, method: 'cash' }])
    await expect(first!.clientIdempotencyKey).not.toEqual(second!.clientIdempotencyKey)
  },
}

/** Si ya pagó parte de la gente, abre directo en "Por jugador". */
export const AbreEnPorJugadorSiYaPagoAlguien: Story = {
  args: scenario(terminado({ totalPaid: 2_400_000, pending: 3_600_000 })),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.getByRole('radio', { name: 'Por jugador' })).toBeChecked()
    await expect(dialog.getByText(/Pagaron 4 de 10/)).toBeVisible()
  },
}

/** Si un equipo ya pagó (justo la mitad), abre en "Por equipo" con ese equipo "Pagó". */
export const AbreEnPorEquipoSiYaPagoUnEquipo: Story = {
  args: scenario(terminado({ totalPaid: 3_000_000, pending: 3_000_000 })),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.getByRole('radio', { name: 'Por equipo' })).toBeChecked()
    await expect(
      within(dialog.getByRole('group', { name: 'Equipo 1' })).getByText('Pagó'),
    ).toBeVisible()
    await expect(dialog.getByRole('button', { name: /Cobrar .* al Equipo 2/ })).toBeVisible()
  },
}

/** Lo que pagó el Equipo 2 queda del Equipo 2 al volver a abrir el turno otro rato. */
export const AbreConElEquipo2YaPagado: Story = {
  args: scenario(terminado({ totalPaid: 3_000_000, pending: 3_000_000, team2Paid: 3_000_000 })),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.getByRole('radio', { name: 'Por equipo' })).toBeChecked()
    await expect(
      within(dialog.getByRole('group', { name: 'Equipo 2' })).getByText('Pagó'),
    ).toBeVisible()
    await expect(dialog.getByRole('button', { name: /Cobrar .* al Equipo 1/ })).toBeVisible()
  },
}

/** Con la seña, la mitad de cada equipo sale de lo que se cobra en el mostrador. */
export const ConSenaLaMitadNoLaIncluye: Story = {
  args: scenario(
    terminado({
      depositStatus: 'paid',
      depositAmount: 1_200_000,
      totalPaid: 1_200_000,
      pending: 4_800_000,
    }),
  ),
  play: async () => {
    const dialog = await openDialog()
    await waitFor(() =>
      expect(dialog.getByText(/Precio \$\s60\.000 · Seña pagada \$\s12\.000/)).toBeVisible(),
    )
    await userEvent.click(dialog.getByRole('radio', { name: 'Por equipo' }))
    // $48.000 en el mostrador: $24.000 cada equipo (no $30.000).
    await expect(dialog.getByRole('button', { name: /Cobrar .* al Equipo 1/ })).toHaveTextContent(
      /24\.000/,
    )
    await expect(dialog.getByRole('button', { name: /Cobrar .* al Equipo 2/ })).toHaveTextContent(
      /24\.000/,
    )
  },
}

/** Sin nada que cobrar: "Cobrado ✓" y "Listo", ningún formulario de cobro. */
export const YaCobrado: Story = {
  args: scenario(terminado({ status: 'completed', totalPaid: 6_000_000, pending: 0 })),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.getByText('Cobrado ✓')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Listo' })).toBeVisible()
    await expect(dialog.queryByRole('radio')).toBeNull()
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
    await userEvent.click(
      dialog.getByRole('button', { name: /Cobrar \$\s60\.000 y dar por jugado/ }),
    )
    await waitFor(() =>
      expect(dialog.getByRole('alert')).toHaveTextContent(
        'La caja no acepta cobros en este momento.',
      ),
    )
    await waitFor(() => expect(args.onRefresh).toHaveBeenCalledTimes(1))
    // Y se puede volver a intentar.
    await waitFor(() =>
      expect(
        dialog.getByRole('button', { name: /Cobrar \$\s60\.000 y dar por jugado/ }),
      ).toBeEnabled(),
    )
    // El refresco no se lleva el motivo.
    await expect(dialog.getByRole('alert')).toHaveTextContent(
      'La caja no acepta cobros en este momento.',
    )
    await expect(args.onClose).not.toHaveBeenCalled()
  },
}

/**
 * Un cobro que se corta por la red: no se sabe si entró. Cambiar el turno por otro
 * lado queda apagado, y cerrar se puede igual: la duda queda guardada con el turno.
 * Con camino al servidor, cerrar además refresca la pantalla.
 */
export const CerrarConUnCobroSinConfirmarRefresca: Story = {
  args: scenario(terminado(), { networkError: true }),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(
      dialog.getByRole('button', { name: /Cobrar \$\s60\.000 y dar por jugado/ }),
    )
    await waitFor(() => expect(dialog.getByRole('alert')).toHaveTextContent(/Se cortó la conexión/))
    await expect(dialog.getByRole('button', { name: /Reintentar cobro/ })).toBeVisible()
    await expect(args.onRefresh).not.toHaveBeenCalled()
    await expect(dialog.getByRole('button', { name: 'Cancelar reserva' })).toBeDisabled()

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
    await userEvent.click(
      dialog.getByRole('button', { name: /Cobrar \$\s60\.000 y dar por jugado/ }),
    )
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
    await expect(
      dialog.getByRole('button', { name: /Cobrar \$\s60\.000 y dar por jugado/ }),
    ).toBeDisabled()
    await expect(dialog.getByRole('button', { name: /cantina/i })).toBeDisabled()
  },
}

/** Una seña sin pagar no se cobra en el mostrador: el modal explica por qué. */
export const EsperandoSena: Story = {
  args: scenario(enJuego({ status: 'pending_payment' })),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.queryByRole('radio')).toBeNull()
    await expect(dialog.queryByRole('button', { name: /Cobrar/ })).toBeNull()
  },
}

/**
 * Esperando seña CON monto (paso 3, docs/decisions/
 * 2026-09-24-navegacion-panel.md): "Cobrar seña $X" — confirmarla a mano
 * abre el mismo diálogo de método que ya usaba QuickActions en /reservas.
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

/** Un bloqueo de mantenimiento no se cobra: la única acción es liberarlo. */
export const Bloqueo: Story = {
  args: scenario(enJuego({ type: 'block', priceSnapshot: 0, pending: 0, guestName: null })),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await expect(dialog.queryByRole('radio')).toBeNull()
    await expect(dialog.queryByRole('button', { name: /Cobrar/ })).toBeNull()
    await expect(dialog.getByRole('button', { name: 'Liberar bloqueo' })).toBeVisible()

    await userEvent.click(dialog.getByRole('button', { name: 'Liberar bloqueo' }))
    const body = within(document.body)
    const confirm = await body.findByRole('dialog', { name: 'Liberar bloqueo' })
    await userEvent.click(within(confirm).getByRole('button', { name: 'Liberar cancha' }))

    await waitFor(() => expect(args.actions.releaseBlockAction).toHaveBeenCalledWith('b1'))
  },
}

/** Un ausente no debe plata (veto "No-show NO es deuda") pero tampoco está "Cobrado ✓". */
export const Ausente: Story = {
  args: scenario(terminado({ status: 'no_show', depositStatus: 'captured', pending: 0 })),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.queryByText('Cobrado ✓')).toBeNull()
    await expect(dialog.getByRole('button', { name: 'Deshacer ausencia' })).toBeVisible()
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
    await expect(dialog.queryByRole('button', { name: /Ausente/ })).toBeNull()
  },
}

/** Jugado y con $25.000 sin cobrar: se ofrece "Dar por perdido", con confirmación y el monto que se vio. */
export const DarPorPerdidoPideConfirmacion: Story = {
  args: scenario(terminado({ status: 'completed', totalPaid: 3_500_000, pending: 2_500_000 })),
  play: async ({ args }) => {
    const dialog = await openDialog()
    await userEvent.click(dialog.getByRole('button', { name: 'No pagó' }))

    const body = within(document.body)
    const confirm = await body.findByRole('dialog', { name: /¿No pagó/ })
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
export const DarPorPerdidoOcultoSiNoTermino: Story = {
  args: scenario(enJuego({ totalPaid: 1_000_000, pending: 5_000_000 })),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.queryByRole('button', { name: 'No pagó' })).toBeNull()
  },
}

/** Dado por perdido: "No pagó $X" en tono neutro, nunca "Cobrado ✓" ni el botón. */
export const TurnoPerdido: Story = {
  args: scenario(
    terminado({ status: 'completed', totalPaid: 3_500_000, pending: 0, writtenOff: 2_500_000 }),
  ),
  play: async () => {
    const dialog = await openDialog()
    await expect(dialog.getByText(/No pagó \$\s25\.000/)).toBeVisible()
    await expect(dialog.queryByText('Cobrado ✓')).toBeNull()
    await expect(dialog.queryByRole('button', { name: 'No pagó' })).toBeNull()
  },
}

/**
 * Lo pedido durante el partido queda anotado en el turno: el modal lo avisa, el botón
 * suma cancha + consumo y un solo "Cobrar" salda primero lo anotado y después el turno.
 */
export const ConsumosAnotadosSeCobranJuntoConElTurno: Story = {
  args: (() => {
    const base = scenario(terminado())
    return {
      ...base,
      actions: {
        ...base.actions,
        listBookingConsumosAction: fn(async () => ({
          success: true as const,
          consumos: [
            {
              tabId: 'tab-1',
              totalAmount: 500_000,
              items: [{ name: 'Cerveza', qty: 2 }],
            },
          ],
        })),
        settleTabAction: fn(async () => ({ success: true as const, total: 500_000 })),
        cancelTabAction: fn(async () => ({ success: true as const })),
      },
    }
  })(),
  play: async ({ args }) => {
    const dialog = await openDialog()
    const grupo = await dialog.findByRole('group', { name: 'Consumos anotados' })
    await expect(grupo).toHaveTextContent('2 × Cerveza')

    // $60.000 de cancha + $5.000 de consumo, en un solo botón.
    await userEvent.click(
      dialog.getByRole('button', { name: /Cobrar \$\s65\.000 y dar por jugado/ }),
    )
    const settle = args.actions.settleTabAction as ReturnType<typeof fn>
    await waitFor(() =>
      expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledTimes(1),
    )
    await expect(settle).toHaveBeenCalledTimes(1)
    await expect(settle).toHaveBeenCalledWith(
      expect.objectContaining({ tabId: 'tab-1', charges: [{ amount: 500_000, method: 'cash' }] }),
    )
    // La cancha viaja con su monto, sin el consumo.
    await expect(args.actions.completeAndChargeBookingAction).toHaveBeenCalledWith(
      expect.objectContaining({ charges: [{ amount: 6_000_000, method: 'cash' }] }),
    )
  },
}
