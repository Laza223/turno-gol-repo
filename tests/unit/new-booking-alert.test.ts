// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { GridBooking } from '@/lib/booking/grid-cells'
import { alertDisplayName, isNewOutsideBooking } from '@/lib/booking/new-booking-alert'

vi.mock('@/lib/sound/chime', () => ({ playNewBookingChime: vi.fn(async () => {}) }))

const NOW = Date.parse('2026-12-06T23:00:00Z')

function booking(over: Partial<GridBooking> = {}): GridBooking {
  return {
    id: 'b1',
    courtId: 'c1',
    date: '2026-12-06',
    timeStart: '21:00',
    timeEnd: '22:00',
    status: 'confirmed',
    type: 'spontaneous',
    guestName: 'Lucas Fernández',
    playerFirstName: null,
    playerLastName: null,
    priceSnapshot: 4_000_000,
    createdByStaff: null,
    createdAt: new Date(NOW - 60_000).toISOString(),
    ...over,
  }
}

describe('isNewOutsideBooking: cuándo sale el cartel de reserva nueva', () => {
  it('una reserva online confirmada que entra por el canal: avisa', () => {
    expect(isNewOutsideBooking(booking(), 'INSERT', NOW)).toBe(true)
  })

  it('lo que carga el encargado no avisa', () => {
    expect(isNewOutsideBooking(booking({ createdByStaff: 'staff-1' }), 'INSERT', NOW)).toBe(false)
  })

  it('si el dato de quién la cargó no vino, no avisa (no se inventa)', () => {
    expect(isNewOutsideBooking(booking({ createdByStaff: undefined }), 'INSERT', NOW)).toBe(false)
  })

  it('esperando seña no avisa todavía; avisa cuando se confirma', () => {
    expect(isNewOutsideBooking(booking({ status: 'pending_payment' }), 'INSERT', NOW)).toBe(false)
    expect(isNewOutsideBooking(booking(), 'UPDATE', NOW)).toBe(true)
  })

  it('editar una reserva online vieja no la anuncia como nueva', () => {
    const vieja = booking({ createdAt: new Date(NOW - 3 * 3_600_000).toISOString() })
    expect(isNewOutsideBooking(vieja, 'UPDATE', NOW)).toBe(false)
  })

  it('los turnos fijos y los bloqueos no avisan', () => {
    expect(isNewOutsideBooking(booking({ type: 'fixed' }), 'INSERT', NOW)).toBe(false)
    expect(isNewOutsideBooking(booking({ type: 'block' }), 'INSERT', NOW)).toBe(false)
  })
})

describe('alertDisplayName', () => {
  it('usa el invitado, el jugador o un genérico', () => {
    expect(alertDisplayName(booking())).toBe('Lucas Fernández')
    expect(
      alertDisplayName(booking({ guestName: null, playerFirstName: 'Ana', playerLastName: 'Paz' })),
    ).toBe('Ana Paz')
    expect(alertDisplayName(booking({ guestName: null }))).toBe('Reserva online')
  })
})

describe('el cartel: queda hasta que lo cierran y el turno sigue "Nuevo" hasta abrirlo', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    vi.resetModules()
  })

  it('entra, se cierra el cartel, sigue sin ver; abrirlo lo da por visto', async () => {
    const { renderHook, act } = await import('@testing-library/react')
    const mod = await import('@/hooks/use-new-booking-alerts')
    const chime = await import('@/lib/sound/chime')
    const { result } = renderHook(() => mod.useNewBookingAlerts())

    act(() => mod.handleBookingArrival(booking(), 'INSERT', NOW))
    expect(result.current.alerts.map((a) => a.id)).toEqual(['b1'])
    expect(result.current.unseenIds.has('b1')).toBe(true)
    expect(chime.playNewBookingChime).toHaveBeenCalledTimes(1)

    // El mismo turno de nuevo (el reconcile, otro UPDATE): no repite ni suena.
    act(() => mod.handleBookingArrival(booking(), 'UPDATE', NOW))
    expect(result.current.alerts).toHaveLength(1)
    expect(chime.playNewBookingChime).toHaveBeenCalledTimes(1)

    act(() => result.current.dismiss('b1'))
    expect(result.current.alerts).toHaveLength(0)
    expect(result.current.unseenIds.has('b1')).toBe(true)

    act(() => result.current.markSeen('b1'))
    expect(result.current.unseenIds.has('b1')).toBe(false)

    // Ya visto: un cambio dentro de los 15 min (seña, hora) no lo vuelve a anunciar.
    act(() => mod.handleBookingArrival(booking(), 'UPDATE', NOW))
    expect(result.current.alerts).toHaveLength(0)
    expect(result.current.unseenIds.has('b1')).toBe(false)
    expect(chime.playNewBookingChime).toHaveBeenCalledTimes(1)
  })

  it('sobrevive a que la grilla se remonte (cambiar de día)', async () => {
    const { renderHook, act } = await import('@testing-library/react')
    const mod = await import('@/hooks/use-new-booking-alerts')
    const first = renderHook(() => mod.useNewBookingAlerts())
    act(() => mod.handleBookingArrival(booking(), 'INSERT', NOW))
    first.unmount()

    const second = renderHook(() => mod.useNewBookingAlerts())
    expect(second.result.current.alerts.map((a) => a.id)).toEqual(['b1'])
  })
})
