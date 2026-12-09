// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import type { CourtRow } from '@/modules/courts/court.types'
import type { OpeningHours } from '@/modules/tenants/tenant.types'
import type { GridBooking } from '@/lib/booking/grid-cells'

/**
 * La noche en curso en el navegador: la Grilla que abre en el día operativo tiene
 * que tratarlo como "hoy" (botón Hoy, línea de ahora, turnos que todavía no
 * empezaron), y el cobro desde "turnos no cobrados" de Hoy tiene que funcionar con
 * un turno que el sistema todavía no dio por jugado.
 */

const { push, router } = vi.hoisted(() => {
  const push = vi.fn()
  return { push, router: { push, refresh: vi.fn() } }
})
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  // Como el AppRouter: lo que devuelve sigue a la URL (se relee en cada render).
  useSearchParams: () => new URLSearchParams(window.location.search),
}))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('next/dynamic', () => ({ default: () => () => null }))
vi.mock('@/hooks/use-booking-realtime', () => ({
  useBookingRealtime: (opts: { initialBookings: GridBooking[] }) => ({
    bookings: opts.initialBookings,
    status: 'SUBSCRIBED',
    refetch: vi.fn(),
  }),
}))

import { BookingGrid } from '@/components/booking/BookingGrid'
import { GrillaView } from '@/app/(admin)/grilla/GrillaView'
import { toast } from '@/hooks/use-toast'
import { HoyShell } from '@/app/(admin)/dashboard/_components/HoyShell'
import { ADMIN_HEADER_SLOT_ID } from '@/components/layout/admin-header-slot'
import type { HoyCourt } from '@/app/(admin)/dashboard/_components/HoyChargeModal'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import { useNowLine } from '@/hooks/use-now-line'
import { operatingTodayOf } from '@/lib/booking/operating-today'
import { slotHasPassed } from '@/shared/time/operating-day'
import type { EarlierBooking } from '@/components/dashboard/CourtBoard'

function week(close: string): OpeningHours {
  const day = { open: '08:00', close }
  return { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day }
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  push.mockClear()
  router.refresh.mockReset()
  vi.mocked(toast).mockClear()
})

describe('operatingTodayOf', () => {
  it('01:30 con cierre a las 02:00: el día anterior', () => {
    expect(operatingTodayOf({ date: '2026-12-01', time: '01:30' }, week('02:00'), true)).toBe(
      '2026-11-30',
    )
  })

  it('00:10 con cierre a las 00:00: el del calendario', () => {
    expect(operatingTodayOf({ date: '2026-12-01', time: '00:10' }, week('00:00'), false)).toBe(
      '2026-12-01',
    )
  })

  it('antes de hidratar no hay hoy', () => {
    expect(operatingTodayOf({ date: '', time: '' }, week('02:00'), true)).toBe('')
  })
})

describe('slotHasPassed en la noche en curso', () => {
  const base = { date: '2026-11-30', openHhmm: '08:00', closesNextDay: true }

  it('un turno de madrugada de la noche en curso que no empezó no está pasado', () => {
    const at = { nowDate: '2026-12-01', nowTime: '00:30' }
    expect(slotHasPassed({ ...base, ...at, timeStart: '01:00' })).toBe(false)
    expect(slotHasPassed({ ...base, ...at, timeStart: '00:00' })).toBe(true)
    expect(slotHasPassed({ ...base, ...at, timeStart: '23:00' })).toBe(true)
  })

  it('01:30 con cierre a las 02:00: el de la 01:00 ya empezó', () => {
    const at = { nowDate: '2026-12-01', nowTime: '01:30' }
    expect(slotHasPassed({ ...base, ...at, timeStart: '01:00' })).toBe(true)
  })

  it('00:10 con cierre a las 00:00: todo lo del día anterior ya pasó', () => {
    const at = { nowDate: '2026-12-01', nowTime: '00:10', closesNextDay: false }
    expect(slotHasPassed({ ...base, ...at, timeStart: '23:00' })).toBe(true)
  })

  it('la madrugada de hace dos días sigue pasada', () => {
    const at = { nowDate: '2026-12-02', nowTime: '00:30' }
    expect(slotHasPassed({ ...base, ...at, timeStart: '01:00' })).toBe(true)
  })
})

describe('línea de "ahora"', () => {
  const visibleSlots = ['22:00', '23:00', '00:00', '01:00']

  it('01:30 con cierre a las 02:00: cae en la fila de la 01:00 de la noche en curso', () => {
    const { result } = renderHook(() =>
      useNowLine({
        artNow: { date: '2026-12-01', time: '01:30' },
        date: '2026-11-30',
        visibleSlots,
        openHhmm: '08:00',
        closesNextDay: true,
      }),
    )
    expect(result.current.nowRowIndex).toBe(3)
    expect(result.current.nowFraction).toBe(0.5)
  })

  it('con las horas anteriores plegadas, una primera fila de madrugada también cuenta', () => {
    const { result } = renderHook(() =>
      useNowLine({
        artNow: { date: '2026-12-01', time: '01:30' },
        date: '2026-11-30',
        visibleSlots: ['00:00', '01:00'],
        openHhmm: '08:00',
        closesNextDay: true,
      }),
    )
    expect(result.current.nowRowIndex).toBe(1)
  })

  it('00:10 con cierre a las 00:00: la grilla del día anterior no dibuja la línea', () => {
    const { result } = renderHook(() =>
      useNowLine({
        artNow: { date: '2026-12-01', time: '00:10' },
        date: '2026-11-30',
        visibleSlots: ['22:00', '23:00'],
        openHhmm: '08:00',
        closesNextDay: false,
      }),
    )
    expect(result.current.nowRowIndex).toBeNull()
  })
})

const COURTS: HoyCourt[] = [
  {
    id: 'c1',
    name: 'Cancha 1',
    status: 'online',
    capacity: 10,
    pricing: { rules: [] } as unknown as HoyCourt['pricing'],
  },
]

describe('Grilla — botón "Hoy" en la noche en curso', () => {
  function grid(date: string, close: string, closesNextDay: boolean) {
    return (
      <BookingGrid
        courts={COURTS as unknown as CourtRow[]}
        initialBookings={[]}
        date={date}
        tenantId="t1"
        openingHours={week(close)}
        closedDates={[]}
        closesNextDay={closesNextDay}
        action={vi.fn()}
        createAbonadoAction={vi.fn()}
      />
    )
  }

  // "Hoy" vive en la barra de arriba del panel (portal): se monta el hueco
  // igual que el armazón, si no el test de "no ofrece Hoy" pasa en vacío.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const host = document.createElement('div')
    host.id = ADMIN_HEADER_SLOT_ID
    document.body.appendChild(host)
  })

  afterEach(() => {
    document.getElementById(ADMIN_HEADER_SLOT_ID)?.remove()
  })

  it.each([
    ['2026-12-01T01:30:00-03:00', '02:00', true, '2026-11-30'],
    ['2026-12-01T00:10:00-03:00', '00:00', false, '2026-12-01'],
  ])(
    'a las %s (cierre %s) lleva a la noche que se trabaja',
    async (instant, close, next, today) => {
      vi.setSystemTime(new Date(instant))
      render(grid('2026-11-20', close, next))
      const buttons = await screen.findAllByRole('button', { name: 'Hoy' })
      fireEvent.click(buttons[0]!)
      expect(push).toHaveBeenCalledWith(`/grilla?date=${today}`)
    },
  )

  it('mirando la noche en curso no ofrece volver a "Hoy"', async () => {
    vi.setSystemTime(new Date('2026-12-01T01:30:00-03:00'))
    render(grid('2026-11-30', '02:00', true))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Hoy' })).toBeNull())
  })
})

describe('Grilla — el día mirado queda en la URL', () => {
  const view = () => (
    <GrillaView
      courts={COURTS as unknown as CourtRow[]}
      initialBookings={[]}
      date="2026-11-30"
      tenantId="t1"
      openingHours={week('02:00')}
      closedDates={[]}
      closesNextDay
      action={vi.fn()}
      createAbonadoAction={vi.fn()}
      cancellationPolicyHours={24}
    />
  )

  afterEach(() => window.history.replaceState(null, '', '/'))

  it('lo fija al entrar, sin perder la vista, y otra vez tras el link "Grilla" del menú', async () => {
    window.history.replaceState(null, '', '/grilla?view=day&court=c1')
    const { rerender } = render(view())
    await waitFor(() => expect(window.location.search).toBe('?view=day&court=c1&date=2026-11-30'))

    // El AppRouter re-renderiza con la URL nueva después del `replaceState`.
    rerender(view())

    window.history.pushState(null, '', '/grilla')
    rerender(view())
    await waitFor(() => expect(window.location.search).toBe('?date=2026-11-30'))
  })
})

const EARLIER = {
  id: 'b1',
  courtId: 'c1',
  date: '2026-11-30',
  dayLabel: 'ayer',
  timeStart: '01:00',
  timeEnd: '02:00',
  startsAtMs: Date.parse('2026-12-01T01:00:00-03:00'),
  endsAtMs: Date.parse('2026-12-01T02:00:00-03:00'),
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
} as unknown as EarlierBooking

describe('Hoy — turno sin dar por jugado en "turnos no cobrados"', () => {
  const ok = () => vi.fn(async () => ({ success: true as const }))

  // Con mouse (`pointer: fine`) el botón deslizable "Cobrar $ X" es un clic.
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
    vi.unstubAllGlobals()
  })

  function openEarlier(actions: Partial<SlotPanelActions> = {}) {
    const all: SlotPanelActions = {
      chargeDebtAction: ok(),
      completeAndChargeBookingAction: ok(),
      addBookingChargeAction: ok(),
      markNoShowAction: ok(),
      cancelBookingAction: ok() as never,
      editBookingAction: ok() as never,
      getBookingEditDetailAction: ok() as never,
      listRescheduleSlotsAction: ok() as never,
      rescheduleBookingAction: ok() as never,
      ...actions,
    }
    const shell = (earlier: EarlierBooking[]) => (
      <HoyShell
        bookings={[]}
        earlier={{ bookings: earlier, count: earlier.length, pendingCents: 0 }}
        courts={COURTS}
        daySlots={['08:00']}
        dayIsClosed={false}
        canManageCourts
        serverNowMs={Date.parse('2026-12-01T02:05:00-03:00')}
        cancellationPolicyHours={24}
        actions={all}
      />
    )
    const view = render(shell([EARLIER]))
    fireEvent.click(screen.getByRole('button', { name: /turno no cobrado/ }))
    fireEvent.click(screen.getByRole('button', { name: /Lucía Méndez/ }))
    /** Lo que trae el refresco del servidor. */
    return (earlier: EarlierBooking[]) => view.rerender(shell(earlier))
  }

  it('se cobra "terminando" el turno', async () => {
    const completeAndChargeBookingAction = ok()
    const chargeDebtAction = ok()
    openEarlier({ completeAndChargeBookingAction, chargeDebtAction })

    fireEvent.click(screen.getByRole('button', { name: /^Cobrar \$\s60\.000$/ }))

    await waitFor(() => expect(completeAndChargeBookingAction).toHaveBeenCalledTimes(1))
    expect(chargeDebtAction).not.toHaveBeenCalled()
  })

  it('no ofrece cancelar, editar ni reprogramar: salir del aviso se leería como cobrado', () => {
    openEarlier()
    expect(screen.queryByRole('button', { name: /Cancelar reserva/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Más acciones del turno' })).toBeNull()
  })

  const rejected = () =>
    vi.fn(async () => ({
      success: false as const,
      error: 'La reserva no está en estado confirmado.',
    }))
  /** El único botón verde del pie: "Cobrar $ 60.000" (con mouse, un clic). */
  const charge = (total = '60') =>
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(`^Cobrar \\$\\s${total}\\.000$`) }),
    )

  it('si el cobro se rechaza (el sistema ya lo cerró), refresca y el reintento sale como cobro de turno jugado', async () => {
    const chargeDebtAction = ok()
    const refreshWith = openEarlier({
      completeAndChargeBookingAction: rejected(),
      chargeDebtAction,
    })

    charge()
    expect(await screen.findByText(/no está en estado confirmado/)).toBeInTheDocument()
    expect(router.refresh).toHaveBeenCalled()

    refreshWith([{ ...EARLIER, status: 'completed' }])
    const retry = await screen.findByRole('button', { name: /^Cobrar \$\s60\.000$/ })
    await waitFor(() => expect(retry).toBeEnabled())
    fireEvent.click(retry)
    await waitFor(() => expect(chargeDebtAction).toHaveBeenCalledTimes(1))

    // Ahora sí se cobró: al salir de la lista, el modal lo muestra pagado.
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(2))
    refreshWith([])
    expect(screen.getByRole('region', { name: 'Resumen del cobro' })).toHaveTextContent('Pagado')
  })

  it('si falla el segundo consumo anotado y el turno salió de la lista, tampoco dice "Pagado"', async () => {
    let refreshWith: (earlier: EarlierBooking[]) => void = () => {}
    const settleTabAction = vi
      .fn()
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValue({ success: false, error: 'No se pudo cobrar.' })
    const completeAndChargeBookingAction = ok()
    refreshWith = openEarlier({
      completeAndChargeBookingAction,
      listBookingConsumosAction: vi.fn(async () => ({
        success: true as const,
        consumos: [
          { tabId: 't1', totalAmount: 200_000, items: [{ name: 'Agua', qty: 1 }] },
          { tabId: 't2', totalAmount: 300_000, items: [{ name: 'Cerveza', qty: 1 }] },
        ],
      })),
      settleTabAction: settleTabAction as never,
      cancelTabAction: ok() as never,
    })
    router.refresh.mockImplementation(() => refreshWith([]))
    await screen.findByText(/Agua/)

    // $60.000 de cancha + $5.000 de cantina anotada, en un solo botón.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Cobrar \$\s65\.000$/ })).toBeEnabled(),
    )
    charge('65')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('Pagado')).toBeNull()
    expect(completeAndChargeBookingAction).not.toHaveBeenCalled()
    // El aviso conserva que una parte sí quedó registrada.
    expect(toast).toHaveBeenCalledWith({
      title: expect.stringMatching(/Ya se cobró parte de lo anotado .*No se pudo cobrar\./),
      variant: 'destructive',
    })
  })

  it('si lo rechaza porque el turno ya no está para cobrar, nunca dice "Pagado"', async () => {
    const refreshWith = openEarlier({ completeAndChargeBookingAction: rejected() })
    router.refresh.mockImplementation(() => refreshWith([]))

    charge()

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('Pagado')).toBeNull()
    expect(toast).toHaveBeenCalledWith({
      title: 'La reserva no está en estado confirmado.',
      variant: 'destructive',
    })
  })
})
