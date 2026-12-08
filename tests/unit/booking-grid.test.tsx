// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import type { ComponentProps } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { CourtRow } from '@/modules/courts/court.types'
import { ADMIN_HEADER_SLOT_ID } from '@/components/layout/admin-header-slot'
import type { OpeningHours } from '@/modules/tenants/tenant.types'
import type { GridBooking } from '@/lib/booking/grid-cells'

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), refresh: vi.fn() },
  realtimeEnabled: [] as Array<boolean | undefined>,
}))

vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
}))

// La grilla es "hoy 2026-06-10 12:00 ART": renderizar con date futura deja
// todos los slots interactivos; renderizar con date = hoy marca pasados.
vi.mock('@/hooks/use-art-now', () => ({
  useArtNow: () => ({ date: '2026-06-10', time: '12:00' }),
}))

vi.mock('@/hooks/use-booking-realtime', () => ({
  useBookingRealtime: (opts: { initialBookings: GridBooking[]; enabled?: boolean }) => {
    nav.realtimeEnabled.push(opts.enabled)
    return {
      bookings: opts.initialBookings,
      status: 'SUBSCRIBED',
      refetch: vi.fn(),
    }
  },
}))

// BookingFormModal entra por next/dynamic: lo reemplazamos por un stub que
// expone el slot recibido para asertar fecha+hora pre-llenadas.
vi.mock('next/dynamic', () => ({
  default: () =>
    function MockBookingFormModal(props: {
      slot: { courtName: string; date: string; timeStart: string }
      open: boolean
    }) {
      if (!props.open) return null
      return (
        <div
          role="dialog"
          // testid propio: desde Fase 3 el popover de alta rápida también es
          // `role="dialog"` (Radix Popover), así que "hay un dialog" ya no
          // distingue cuál de los dos se abrió.
          data-testid="booking-form-modal"
          data-date={props.slot.date}
          data-time={props.slot.timeStart}
        >
          {props.slot.courtName}
        </div>
      )
    },
}))

import { BookingGrid } from '@/components/booking/BookingGrid'
import { setChargeAttempt } from '@/components/booking/slot-panel/unconfirmed-charges'
import { HoyChargeModal } from '@/app/(admin)/dashboard/_components/HoyChargeModal'
import type { RenderChargeModal } from '@/components/booking/slot-panel/actions'

// El modal de cobro llega INYECTADO (paso 3, docs/decisions/
// 2026-09-24-navegacion-panel.md): se usa el componente real, no un stub —
// es la misma pieza que monta la app vía GrillaView.
// "+ Cantina" necesita el catálogo y poder anotar: acá alcanza con acciones vacías, lo
// que se testea es si el modal OFRECE la acción, no lo que hay adentro del picker.
const CANTEEN = {
  listCatalogAction: vi.fn(async () => ({ success: true as const, products: [] })),
  createTabAction: vi.fn(),
} as unknown as NonNullable<ComponentProps<typeof HoyChargeModal>['canteen']>

const renderChargeModal: RenderChargeModal = (args) => (
  <HoyChargeModal
    booking={args.booking}
    courtName={args.courtName}
    courts={args.courts}
    dayBookings={args.dayBookings}
    daySlots={args.daySlots}
    nowMs={args.nowMs}
    isRefreshing={args.isRefreshing}
    hasEnded={args.hasEnded}
    actions={args.actions!}
    canteen={CANTEEN}
    onClose={args.onClose}
    onMutated={args.onMutated}
  />
)

/** Con mouse (`pointer: fine`) el "Cobrar $ X" deslizable es un clic. */
beforeEach(() => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(pointer: fine)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.getElementById(ADMIN_HEADER_SLOT_ID)?.remove()
})

/**
 * La fecha, las flechas y "Saldar varios" viven en la barra de arriba
 * (portal): el test monta el hueco igual que el armazón del panel.
 */
function mountHeaderSlot() {
  const host = document.createElement('div')
  host.id = ADMIN_HEADER_SLOT_ID
  document.body.appendChild(host)
}

/** Abre el ⋯ del turno (Radix: pointerdown + click; el menú va en un portal, fuera del modal). */
async function openMenu(panel: HTMLElement) {
  const trigger = within(panel).getByRole('button', { name: 'Más acciones del turno' })
  fireEvent.pointerDown(trigger)
  fireEvent.click(trigger)
  return within(await screen.findByRole('menu'))
}

const OPENING: OpeningHours = {
  mon: { open: '08:00', close: '23:00' },
  tue: { open: '08:00', close: '23:00' },
  wed: { open: '08:00', close: '23:00' },
  thu: { open: '08:00', close: '23:00' },
  fri: { open: '08:00', close: '23:00' },
  sat: { open: '08:00', close: '23:00' },
  sun: { open: '08:00', close: '23:00' },
}

function court(id: string, name: string, status: 'online' | 'offline' = 'online'): CourtRow {
  return {
    id,
    tenantId: 'tenant-1',
    name,
    description: null,
    surfaceType: 'synthetic_grass',
    isCovered: false,
    hasLighting: true,
    format: 5,
    capacity: 10,
    photos: [],
    status,
    // Tarifa real: el popover de alta rápida muestra el precio ya resuelto, así
    // que sin reglas no habría nada que asertar.
    pricing: {
      rules: [
        {
          days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
          from: '08:00',
          to: '23:00',
          price: 2400000,
        },
      ],
    },
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  }
}

function booking(over: Partial<GridBooking>): GridBooking {
  return {
    id: 'b1',
    courtId: 'c1',
    date: '2026-06-12',
    timeStart: '16:00',
    timeEnd: '17:00',
    status: 'confirmed',
    type: 'spontaneous',
    guestName: null,
    playerFirstName: 'Tomás',
    playerLastName: 'García',
    priceSnapshot: 2000000,
    ...over,
  }
}

/**
 * Acciones del panel lateral. Sin ellas el panel abre pero NO renderiza ningún
 * botón, así que cualquier assertion de "no ofrece tal acción" pasaría vacía —
 * por eso se pasan siempre salvo que un test las quite a propósito.
 */
const panelActions = () => ({
  chargeDebtAction: vi.fn(async () => ({ success: true as const })),
  completeAndChargeBookingAction: vi.fn(async () => ({ success: true as const })),
  addBookingChargeAction: vi.fn(async () => ({ success: true as const })),
  markNoShowAction: vi.fn(async () => ({ success: true as const })),
  revertNoShowAction: vi.fn(async () => ({ success: true as const })),
  listRescheduleSlotsAction: vi.fn(async () => ({
    success: true as const,
    slots: [],
    minDate: '2026-06-10',
    maxDate: '2026-06-16',
  })),
  rescheduleBookingAction: vi.fn(async () => ({ success: true as const })),
  releaseBlockAction: vi.fn(async () => ({ success: true as const })),
  // Sin estas tres el modal no ofrece "+ Cantina" (leer lo anotado, cobrarlo y descartarlo).
  listBookingConsumosAction: vi.fn(async () => ({ success: true as const, consumos: [] })),
  settleTabAction: vi.fn(async () => ({ success: true as const, total: 0 })),
  cancelTabAction: vi.fn(async () => ({ success: true as const })),
})

type GridProps = ComponentProps<typeof BookingGrid>

function renderGrid(opts?: {
  courts?: CourtRow[]
  bookings?: GridBooking[]
  date?: string
  action?: Mock<GridProps['action']>
  createAbonadoAction?: Mock<GridProps['createAbonadoAction']>
  checkAvailabilityAction?: Mock<NonNullable<GridProps['checkAvailabilityAction']>>
  searchPlayersAction?: Mock<NonNullable<GridProps['searchPlayersAction']>>
  /** Para asertar sobre una acción puntual (ej. addBookingChargeAction) hay que pasar el MISMO objeto que ve el test. */
  slotPanelActions?: GridProps['slotPanelActions']
  extra?: Partial<GridProps>
}) {
  return render(
    <BookingGrid
      courts={opts?.courts ?? [court('c1', 'Cancha 1'), court('c2', 'Cancha 2')]}
      initialBookings={opts?.bookings ?? []}
      date={opts?.date ?? '2026-06-12'}
      tenantId="tenant-1"
      openingHours={OPENING}
      closedDates={[]}
      closesNextDay={false}
      // next/dynamic está mockeado más abajo con un stub que ignora `action`
      // (el modal real no se monta en estos tests).
      action={opts?.action ?? vi.fn<GridProps['action']>()}
      createAbonadoAction={opts?.createAbonadoAction ?? vi.fn<GridProps['createAbonadoAction']>()}
      checkAvailabilityAction={opts?.checkAvailabilityAction}
      searchPlayersAction={opts?.searchPlayersAction}
      slotPanelActions={opts?.slotPanelActions ?? panelActions()}
      renderChargeModal={renderChargeModal}
      {...opts?.extra}
    />,
  )
}

describe('BookingGrid — layout CSS Grid', () => {
  it('renderiza un header por cancha (1 y 8 canchas)', () => {
    renderGrid({ courts: [court('c1', 'Única')] })
    // Escritorio: "Única · F5" entero. (En el teléfono va "Única" + " · F5" en dos spans.)
    expect(screen.getByText('Única · F5')).toBeTruthy()
    cleanup()

    const eight = Array.from({ length: 8 }, (_, i) => court(`c${i}`, `Cancha ${i + 1}`))
    renderGrid({ courts: eight })
    for (let i = 1; i <= 8; i++) {
      // Desde `lg` el header combina nombre y formato en una sola línea
      // ("Cancha N · F5"); en el teléfono es "CN · F5" (shortCourtName).
      expect(screen.getByText(`Cancha ${i} · F5`)).toBeTruthy()
    }
  })

  it('click en slot libre abre el modal con fecha y hora pre-llenadas', () => {
    renderGrid()
    fireEvent.click(screen.getByRole('button', { name: 'Reservar turno 16:00 en Cancha 1' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('data-date')).toBe('2026-06-12')
    expect(dialog.getAttribute('data-time')).toBe('16:00')
    expect(dialog.textContent).toContain('Cancha 1')
  })

  // Desde la variante "Entra entera" (2026-09-25) el color de la celda es SOLO
  // de la plata (`gridMoneyVisual`): una reserva confirmada y pagada dice
  // "Pagado" en vez de repetir el estado de `booking_status`.
  it('una reserva confirmada y pagada muestra nombre y "Pagado"', () => {
    renderGrid({ bookings: [booking({ pending: 0, totalPaid: 2000000 })] })
    const grid = within(screen.getByTestId('booking-grid'))
    expect(grid.getByText('Tomás García')).toBeTruthy()
    // Corto y largo son DOS nodos (uno por ancho, ver BookingCard.stories.tsx).
    expect(grid.getAllByText('Pagado').length).toBeGreaterThan(0)
    // El slot ocupado no ofrece botón de reservar.
    expect(screen.queryByRole('button', { name: 'Reservar turno 16:00 en Cancha 1' })).toBeNull()
  })

  it('un abonado sin cobrar se distingue de un bloqueo', () => {
    renderGrid({
      bookings: [
        booking({
          id: 'b1',
          type: 'fixed',
          timeStart: '16:00',
          timeEnd: '17:00',
          pending: 2000000,
          totalPaid: 0,
        }),
        booking({
          id: 'b2',
          type: 'block',
          timeStart: '18:00',
          timeEnd: '19:00',
          playerFirstName: null,
        }),
      ],
    })
    const grid = within(screen.getByTestId('booking-grid'))
    // "Turno fijo" no es texto visible cuando hay monto (el monto le gana el
    // lugar, igual que en la lámina elegida): vive en el aria-label.
    expect(grid.getByRole('button', { name: /Turno fijo/ })).toBeTruthy()
    // Corto y largo son DOS nodos (uno por ancho — el CSS decide cuál se ve;
    // BookingCard.stories.tsx prueba lo mismo para el monto).
    expect(grid.getAllByText('Bloqueado').length).toBeGreaterThan(0)
  })

  it('una reserva de 120 min ocupa dos filas (span 2) y no duplica celdas', () => {
    renderGrid({ bookings: [booking({ timeStart: '16:00', timeEnd: '18:00' })] })
    // Desde Fase 3 el placement vive en el propio botón: el slot ocupado ya no
    // necesita un div envolvente (el panel lateral reemplazó al popover que
    // colgaba de él), y es un nodo menos por celda en la vista más densa.
    const cell = screen.getByRole('button', { name: /Cancha 1 16:00–18:00/ }) as HTMLElement
    // Fila de header = 1; slot 16:00 con apertura 08:00 es la fila 10.
    expect(cell.style.gridRow).toBe('10 / span 2')
    // El slot 17:00 de esa cancha quedó cubierto: no hay botón libre.
    expect(screen.queryByRole('button', { name: 'Reservar turno 17:00 en Cancha 1' })).toBeNull()
  })

  it('los slots pasados no son clickeables', () => {
    // date = hoy (2026-06-10), artNow 12:00 → 08:00 pasado, 16:00 futuro.
    renderGrid({ date: '2026-06-10' })
    expect(screen.queryByRole('button', { name: 'Reservar turno 08:00 en Cancha 1' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Reservar turno 16:00 en Cancha 1' })).toBeTruthy()
  })

  it('las flechas mueven el foco entre slots', () => {
    renderGrid()
    const first = screen.getByRole('button', { name: 'Reservar turno 08:00 en Cancha 1' })
    first.focus()

    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Reservar turno 09:00 en Cancha 1',
    )

    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Reservar turno 09:00 en Cancha 2',
    )
  })

  it('las flechas recorren también los slots ocupados y saltan filas cubiertas', () => {
    renderGrid({ bookings: [booking({ timeStart: '09:00', timeEnd: '11:00' })] })
    const first = screen.getByRole('button', { name: 'Reservar turno 08:00 en Cancha 1' })
    first.focus()

    // 09:00 está ocupado: el foco entra a la reserva (también es botón).
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toContain('09:00–11:00')

    // 10:00 está cubierto por el span → el siguiente foco es 11:00.
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Reservar turno 11:00 en Cancha 1',
    )
  })
})

// Contrato Radix (Paso 3 blueprint mobile): el detalle abre por CLICK/tap
// (PopoverTrigger — en touch no hay hover ni focus confiable) y por hover con
// intent en desktop. El contenido es role="dialog" portaled (ya no un panel
// absolute role="tooltip" clipeado por el overflow del scroller).
/**
 * Fase 3: el popover de sólo-lectura que abría por hover se reemplazó por un
 * panel lateral con detalle Y acciones. El hover se fue a propósito (no existe
 * en touch, y el mostrador usa tablet), así que ya no hay un caso de "hover
 * abre" que testear: abre por click/tap/Enter, como en cualquier dispositivo.
 */
describe('BookingGrid — panel de acciones del turno', () => {
  const paid = booking({
    paymentMethod: 'cash',
    depositStatus: 'paid',
    depositAmount: 500000,
    priceSnapshot: 2000000,
    // Seña de $5.000 ya cobrada: el modal muestra el total y lo cobrado recién cuando
    // hubo plata (Caja Rápida), y la seña con su medio en la lista de pagos.
    pending: 1500000,
    totalPaid: 500000,
  })

  it('click/tap en un slot ocupado abre el panel con quién reservó, precio y método', async () => {
    renderGrid({ bookings: [paid] })
    const slot = screen.getByRole('button', { name: /Cancha 1 16:00–17:00/ })

    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(slot)

    const panel = await screen.findByRole('dialog')
    expect(slot.getAttribute('aria-expanded')).toBe('true')
    expect(panel.textContent).toContain('Tomás García')
    expect(panel.textContent).toContain('Cancha 1')
    expect(panel.textContent).toContain('Efectivo')
    expect(panel.textContent).toContain('20.000') // precio del turno
  })

  it('Escape cierra el panel', async () => {
    renderGrid({ bookings: [paid] })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 16:00–17:00/ }))
    expect(await screen.findByRole('dialog')).toBeTruthy()

    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('muestra el saldo pendiente cuando lo conoce, y no lo inventa cuando no', async () => {
    renderGrid({
      bookings: [booking({ priceSnapshot: 2000000, totalPaid: 500000, pending: 1500000 })],
    })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 16:00–17:00/ }))
    const panel = await screen.findByRole('dialog')
    // Lo que falta va adelante y en grande; el precio y lo cobrado quedan como
    // pie de pagina.
    expect(panel.textContent).toContain('Falta cobrar')
    expect(panel.textContent).toContain('15.000')

    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  /**
   * F-0XX (QA prod 2026-08-17): "Pagar todo en efectivo" iluminaba el atajo pero
   * NO cobraba, sólo rellenaba el formulario de abajo. Desde el rediseño (y D3,
   * 2026-09-15) el botón principal SIEMPRE cobra lo que esté tipeado —
   * precargado con el pendiente completo salvo que el admin lo edite.
   */
  it('el botón principal cobra todo lo pendiente de una, con el monto en el rótulo', async () => {
    // Mock propio con el parámetro tipado (el de `panelActions()` no lo
    // declara — nadie había necesitado antes leer con qué se lo llamó).
    const addBookingChargeAction = vi.fn(
      async (_input: {
        bookingId: string
        charges: { amount: number; method: 'cash' | 'transfer' | 'mercadopago' | 'other' }[]
        clientIdempotencyKey?: string
      }) => ({ success: true as const }),
    )
    const actions = { ...panelActions(), addBookingChargeAction }
    renderGrid({
      slotPanelActions: actions,
      bookings: [booking({ pending: 1500000, totalPaid: 500000, priceSnapshot: 2000000 })],
    })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 16:00–17:00/ }))
    const panel = await screen.findByRole('dialog')

    // Con plata ya cobrada en el mostrador el modal abre con un jugador elegido ("Sumar
    // pago de $ 2.000"): el botón que cobra todo aparece al elegir "Todo".
    fireEvent.click(within(panel).getByRole('button', { name: 'Todo' }))

    // El monto va EN el botón: es lo que falta, y verlo antes de tocar es el
    // punto del rediseño.
    // `formatArs` separa con NBSP y testing-library no lo normaliza en el
    // matcher de nombre accesible: por eso la expresión y no el string exacto.
    fireEvent.click(within(panel).getByRole('button', { name: /^Cobrar \$\s15\.000$/ }))

    await waitFor(() => expect(addBookingChargeAction).toHaveBeenCalledTimes(1))
    expect(addBookingChargeAction.mock.calls[0]![0]).toMatchObject({
      bookingId: 'b1',
      charges: [{ amount: 1500000, method: 'cash' }],
    })
    // El resto de las acciones de cobro NO se disparan por este atajo.
    expect(actions.chargeDebtAction).not.toHaveBeenCalled()
    expect(actions.completeAndChargeBookingAction).not.toHaveBeenCalled()
    // Como en Hoy, el modal sigue abierto después del cobro: cerrarlo obligaba
    // a volver a tocar el turno para cobrarle al segundo jugador.
    expect(screen.getByRole('dialog')).toBe(panel)
  })

  /**
   * artNow del mock = 2026-06-10 12:00, así que un turno de 08:00 de ESE día ya
   * terminó. Es la única forma de que el panel ofrezca "Marcar ausente" — sin
   * este control positivo, los dos tests de abajo (que verifican que NO se
   * ofrece) pasarían aunque el botón no existiera nunca.
   */
  const YA_TERMINO = { date: '2026-06-10', timeStart: '08:00', timeEnd: '09:00' } as const

  it('un turno confirmado que ya terminó SÍ ofrece marcar ausente (control positivo)', async () => {
    renderGrid({
      date: YA_TERMINO.date,
      bookings: [booking({ ...YA_TERMINO, pending: 2000000, totalPaid: 0 })],
    })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 08:00–09:00/ }))
    const panel = await screen.findByRole('dialog')
    // Va en el ⋯ del turno.
    const menu = await openMenu(panel)
    expect(menu.getByRole('menuitem', { name: 'Marcar ausente' })).toBeTruthy()
  })

  it('un bloqueo que ya terminó no ofrece cobrar ni marcar ausente', async () => {
    renderGrid({
      date: YA_TERMINO.date,
      bookings: [
        booking({
          ...YA_TERMINO,
          type: 'block',
          playerFirstName: null,
          playerLastName: null,
          guestName: null,
          // Un bloqueo nunca carga plata (con precio, el modal lo leería como pagado).
          priceSnapshot: 0,
          pending: 0,
          totalPaid: 0,
        }),
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 08:00–09:00/ }))
    const panel = await screen.findByRole('dialog')
    expect(panel.textContent).toContain('Bloqueado')
    expect(within(panel).queryByRole('button', { name: /Cobrar/ })).toBeNull()
    // El ⋯ de un bloqueo solo trae "Liberar bloqueo": ni ausente ni cobro.
    const menu = await openMenu(panel)
    expect(menu.queryByRole('menuitem', { name: 'Marcar ausente' })).toBeNull()
  })

  it('un bloqueo confirmado ofrece liberar el bloqueo (RI G2.1)', async () => {
    renderGrid({
      bookings: [
        booking({
          type: 'block',
          playerFirstName: null,
          guestName: null,
          pending: 0,
          totalPaid: 0,
        }),
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 16:00–17:00/ }))
    const panel = await screen.findByRole('dialog')
    const menu = await openMenu(panel)
    expect(menu.getByRole('menuitem', { name: 'Liberar bloqueo' })).toBeTruthy()
  })

  it('una hora de torneo que ya terminó tampoco: no hay a quién dar por ausente', async () => {
    renderGrid({
      date: YA_TERMINO.date,
      bookings: [
        booking({
          ...YA_TERMINO,
          type: 'tournament',
          playerFirstName: null,
          guestName: 'Torneo Apertura',
          priceSnapshot: 0,
          pending: 0,
          totalPaid: 0,
        }),
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 08:00–09:00/ }))
    const panel = await screen.findByRole('dialog')
    expect(panel.textContent).toContain('Torneo')
    // Una hora de torneo no tiene ⋯ (no hay ninguna acción sobre ella), ni cantina.
    expect(within(panel).queryByRole('button', { name: 'Más acciones del turno' })).toBeNull()
    expect(within(panel).queryByRole('button', { name: 'Sumar cantina al turno' })).toBeNull()
  })

  it('una hora de torneo con tournamentId ofrece el link directo al torneo (RI G2.3)', async () => {
    renderGrid({
      date: YA_TERMINO.date,
      bookings: [
        booking({
          ...YA_TERMINO,
          type: 'tournament',
          playerFirstName: null,
          guestName: 'Torneo Apertura',
          priceSnapshot: 0,
          pending: 0,
          totalPaid: 0,
          tournamentId: 'tournament-1',
        }),
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 08:00–09:00/ }))
    const panel = await screen.findByRole('dialog')
    const link = within(panel).getByRole('link', { name: /Ir al torneo/ })
    expect(link.getAttribute('href')).toBe('/torneos/tournament-1')
  })

  it('una hora de torneo sin tournamentId (payload de Realtime incompleto) no ofrece ningún link roto', async () => {
    renderGrid({
      date: YA_TERMINO.date,
      bookings: [
        booking({
          ...YA_TERMINO,
          type: 'tournament',
          playerFirstName: null,
          guestName: 'Torneo Apertura',
          priceSnapshot: 0,
          pending: 0,
          totalPaid: 0,
        }),
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 08:00–09:00/ }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).queryByRole('link', { name: /Ir al torneo/ })).toBeNull()
  })

  it('un turno confirmado ofrece cantina, y reprogramar en el menú "Más acciones"', async () => {
    renderGrid({ bookings: [booking({ pending: 2000000, totalPaid: 0 })] })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 16:00–17:00/ }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('button', { name: 'Sumar cantina al turno' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'Reprogramar' })).toBeNull()
    const menu = await openMenu(panel)
    expect(menu.getByRole('menuitem', { name: 'Reprogramar' })).toBeTruthy()
  })

  /**
   * Rediseño 2026-09-14: un evento de N horas (>60 min) no ofrece reprogramar.
   * `rescheduleBooking` sólo valida la duración del DESTINO (siempre 60 min) —
   * nunca la del turno que se mueve — así que sin este gate en la UI, mover un
   * turno de 3 horas lo recortaría a un único slot de 60 min sin que el
   * backend lo frene.
   */
  it('un turno de 3 horas no ofrece reprogramar', async () => {
    renderGrid({
      // Con "Cancelar reserva" el ⋯ existe igual (si no, el test pasaría sin menú).
      slotPanelActions: {
        ...panelActions(),
        cancelBookingAction: vi.fn(async () => ({ success: true as const })),
      },
      bookings: [booking({ timeStart: '16:00', timeEnd: '19:00', pending: 2000000, totalPaid: 0 })],
    })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 16:00–19:00/ }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('button', { name: 'Sumar cantina al turno' })).toBeTruthy()
    const menu = await openMenu(panel)
    expect(menu.getByRole('menuitem', { name: 'Cancelar reserva' })).toBeTruthy()
    expect(menu.queryByRole('menuitem', { name: 'Reprogramar' })).toBeNull()
  })

  /**
   * `rescheduleBooking` sólo acepta confirmed/pending_payment: ofrecer el botón
   * sobre un turno ya jugado sería prometer algo que el backend rechaza. La
   * cantina en cambio SÍ sigue disponible — lo normal es consumir durante el
   * partido y pagar todo junto al final.
   */
  it('un turno ya jugado sigue ofreciendo cantina pero no reprogramar', async () => {
    renderGrid({
      date: YA_TERMINO.date,
      // Con "No pagó" el ⋯ existe igual (si no, el test pasaría sin menú).
      slotPanelActions: {
        ...panelActions(),
        writeOffBookingAction: vi.fn(async () => ({ success: true as const, amount: 0 })),
        undoWriteOffAction: vi.fn(async () => ({ success: true as const })),
      },
      bookings: [booking({ ...YA_TERMINO, status: 'completed', totalPaid: 0, pending: 2000000 })],
    })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 08:00–09:00/ }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('button', { name: 'Sumar cantina al turno' })).toBeTruthy()
    const menu = await openMenu(panel)
    expect(menu.getByRole('menuitem', { name: /^No pagó/ })).toBeTruthy()
    expect(menu.queryByRole('menuitem', { name: 'Reprogramar' })).toBeNull()
  })

  /**
   * Una sesión de abonado (`type='fixed'`, `status='confirmed'`) SÍ ofrece
   * "Reprogramar" desde la decisión del dueño del 2026-08-05. Estuvo bloqueada
   * desde la revisión adversarial de T7 porque moverla recalculaba el precio
   * contra la grilla de tarifas y le pisaba al cliente el del contrato; ahora el
   * backend conserva el `price_snapshot` pactado (`booking.reschedule.ts`, rama
   * `type === 'fixed'`), así que el botón dejó de prometer algo que rompía.
   */
  it('una sesión de abonado ofrece cantina Y reprogramar', async () => {
    renderGrid({ bookings: [booking({ type: 'fixed', pending: 2000000, totalPaid: 0 })] })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 16:00–17:00/ }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('button', { name: 'Sumar cantina al turno' })).toBeTruthy()
    const menu = await openMenu(panel)
    expect(menu.getByRole('menuitem', { name: 'Reprogramar' })).toBeTruthy()
  })

  it('un bloqueo no ofrece cantina ni reprogramar: no es el turno de nadie', async () => {
    renderGrid({
      bookings: [
        booking({
          type: 'block',
          playerFirstName: null,
          guestName: null,
          pending: 0,
          totalPaid: 0,
        }),
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 16:00–17:00/ }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).queryByRole('button', { name: 'Sumar cantina al turno' })).toBeNull()
    // Lo único del ⋯ de un bloqueo es liberarlo: nada de reprogramar.
    const menu = await openMenu(panel)
    expect(menu.queryByRole('menuitem', { name: 'Reprogramar' })).toBeNull()
  })

  it('el selector de cantina se monta recién al tocar "+ Cantina" (en el mismo modal)', async () => {
    renderGrid({ bookings: [booking({ pending: 2000000, totalPaid: 0 })] })
    fireEvent.click(screen.getByRole('button', { name: /Cancha 1 16:00–17:00/ }))
    const panel = await screen.findByRole('dialog')
    expect(CANTEEN.listCatalogAction).not.toHaveBeenCalled()
    expect(within(panel).queryByRole('button', { name: 'Volver al cobro' })).toBeNull()

    fireEvent.click(within(panel).getByRole('button', { name: 'Sumar cantina al turno' }))
    expect(await within(panel).findByRole('button', { name: 'Volver al cobro' })).toBeTruthy()
    await waitFor(() => expect(CANTEEN.listCatalogAction).toHaveBeenCalled())
    // No se abre otro diálogo encima: es la misma ventana, en otra vista.
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })
})

describe('BookingGrid — modo controlado (demo en memoria)', () => {
  afterEach(() => {
    cleanup()
    nav.router.push.mockClear()
    nav.realtimeEnabled.length = 0
  })

  const otherBooking = (): GridBooking => ({
    id: 'ctrl-1',
    courtId: 'c1',
    date: '2026-06-12',
    timeStart: '18:00',
    timeEnd: '19:00',
    status: 'confirmed',
    type: 'spontaneous',
    guestName: 'Turno Controlado',
    playerFirstName: null,
    playerLastName: null,
    priceSnapshot: 1000,
  })

  it('por defecto pinta los turnos del realtime, que queda prendido', () => {
    renderGrid({ bookings: [otherBooking()] })
    expect(screen.getByText(/Turno Controlado/)).toBeTruthy()
    expect(nav.realtimeEnabled.every((e) => e === undefined || e === true)).toBe(true)
  })

  it('con controlledBookings pinta esos y apaga el realtime', () => {
    renderGrid({ bookings: [], extra: { controlledBookings: [otherBooking()] } })
    expect(screen.getByText(/Turno Controlado/)).toBeTruthy()
    expect(nav.realtimeEnabled.length).toBeGreaterThan(0)
    expect(nav.realtimeEnabled.every((e) => e === false)).toBe(true)
  })

  it('por defecto, "Día siguiente" navega con router.push', () => {
    mountHeaderSlot()
    renderGrid()
    fireEvent.click(screen.getAllByRole('button', { name: 'Día siguiente' })[0]!)
    expect(nav.router.push).toHaveBeenCalledWith('/grilla?date=2026-06-13')
  })

  it('con onNavigateDate, "Día siguiente" lo llama y no navega', () => {
    const onNavigateDate = vi.fn()
    mountHeaderSlot()
    renderGrid({ extra: { onNavigateDate } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Día siguiente' })[0]!)
    expect(onNavigateDate).toHaveBeenCalledWith('2026-06-13')
    expect(nav.router.push).not.toHaveBeenCalled()
  })
})

describe('BookingGrid: "Saldar varios" y un cobro sin confirmar', () => {
  it('un turno tildado antes de quedar en duda sale de la selección', () => {
    mountHeaderSlot()
    const owed = booking({ pending: 2_000_000, totalPaid: 0 })
    renderGrid({
      bookings: [owed],
      slotPanelActions: { ...panelActions(), settleBookingsBatchAction: vi.fn() },
    })
    // El turno todavía no se jugó: no hay tira de "sin cobrar", así que
    // "Saldar varios" se prende desde el ⋯ de la barra.
    fireEvent.click(screen.getByRole('button', { name: 'Ver significado de los colores' }))
    fireEvent.click(screen.getByRole('button', { name: /Saldar varios turnos/ }))
    const card = () =>
      within(screen.getByTestId('booking-grid')).getByRole('button', { name: /Tomás García/ })
    fireEvent.click(card())
    expect(screen.getByText('1 turno seleccionado')).toBeTruthy()

    act(() =>
      setChargeAttempt(owed.id, {
        key: 'k1',
        charges: [{ amount: 600_000, method: 'cash' }],
        total: 600_000,
        legs: [],
        owed: 2_000_000,
        sending: false,
        inDoubt: true,
        rejection: null,
      }),
    )

    expect(screen.queryByText('1 turno seleccionado')).toBeNull()
    expect(screen.getByText(/Tocá en la grilla los turnos/)).toBeTruthy()
    expect(card().getAttribute('aria-pressed')).toBeNull()
  })
})
