import { describe, expect, it } from 'vitest'
import {
  bookableWeekDates,
  buildDayAvailability,
  buildWeekAvailability,
  groupBookingsByDate,
  publicStatus,
  toPublicSlots,
  type AvailabilityCourtRow,
  type AvailabilityTenant,
  type Slot,
} from '@/modules/tenants/public-availability'
import { holdExpiresAtIso } from '@/lib/booking/hold'
import { artPartsAt } from '@/shared/dates/art'

// Martes 2026-12-01, 12:00 en ART (15:00 UTC). El reloj entra por parámetro:
// la disponibilidad es lógica pura y la demo en memoria la corre igual.
const NOW_MS = Date.parse('2026-12-01T15:00:00Z')
const TODAY = '2026-12-01'

const DAY = { open: '08:00', close: '23:00' }
const TENANT: AvailabilityTenant = {
  openingHours: { mon: DAY, tue: DAY, wed: DAY, thu: DAY, fri: DAY, sat: DAY, sun: DAY },
  closedDates: [],
  closesNextDay: false,
  bookingMinAdvanceHours: 0,
  bookingAdvanceDays: 6,
  hidePrices: false,
}

const PRICE = 4_500_000
const COURT: AvailabilityCourtRow = {
  id: 'court-1',
  name: 'Cancha 1',
  surfaceType: 'synthetic',
  isCovered: false,
  hasLighting: true,
  format: 5,
  pricing: {
    rules: [
      {
        days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
        from: '08:00',
        to: '00:00',
        price: PRICE,
      },
    ],
  },
}

function slot(overrides: Partial<Slot>): Slot {
  return { time: '20:00', duration: 60, status: 'free', price: PRICE, ...overrides }
}

describe('publicStatus', () => {
  it('un turno libre sin precio no se ofrece', () => {
    expect(publicStatus(slot({ price: null }))).toBe('occupied')
    expect(publicStatus(slot({}))).toBe('free')
  })

  it('el motivo interno (fijo, bloqueado) sale como ocupado', () => {
    expect(publicStatus(slot({ status: 'fixed' }))).toBe('occupied')
    expect(publicStatus(slot({ status: 'blocked' }))).toBe('occupied')
    expect(publicStatus(slot({ status: 'occupied' }))).toBe('occupied')
  })

  it('pasado y señando viajan tal cual', () => {
    expect(publicStatus(slot({ status: 'past' }))).toBe('past')
    expect(publicStatus(slot({ status: 'held' }))).toBe('held')
  })
})

describe('toPublicSlots', () => {
  it('oculta el precio sin cambiar el estado', () => {
    const [s] = toPublicSlots([slot({})], true)
    expect(s).toEqual({ time: '20:00', duration: 60, status: 'free', price: null })
  })

  it('heldUntil viaja solo en held', () => {
    const until = '2026-12-01T15:06:00.000Z'
    const [held, other] = toPublicSlots(
      [slot({ status: 'held', heldUntil: until }), slot({ status: 'occupied', heldUntil: until })],
      false,
    )
    expect(held?.heldUntil).toBe(until)
    expect(other).not.toHaveProperty('heldUntil')
  })
})

describe('buildDayAvailability', () => {
  it('marca pasado lo anterior a ahora y libre lo que sigue', () => {
    const res = buildDayAvailability({
      tenant: TENANT,
      courts: [COURT],
      bookings: [],
      date: TODAY,
      nowMs: NOW_MS,
    })
    const slots = res.courts[0]!.slots
    expect(res.date).toBe(TODAY)
    expect(slots.map((s) => s.time)).toEqual([
      '08:00',
      '09:00',
      '10:00',
      '11:00',
      '12:00',
      '13:00',
      '14:00',
      '15:00',
      '16:00',
      '17:00',
      '18:00',
      '19:00',
      '20:00',
      '21:00',
      '22:00',
    ])
    expect(slots.find((s) => s.time === '11:00')?.status).toBe('past')
    expect(slots.find((s) => s.time === '12:00')).toMatchObject({ status: 'free', price: PRICE })
  })

  it('la anticipación mínima corre el corte', () => {
    const res = buildDayAvailability({
      tenant: { ...TENANT, bookingMinAdvanceHours: 3 },
      courts: [COURT],
      bookings: [],
      date: TODAY,
      nowMs: NOW_MS,
    })
    const byTime = new Map(res.courts[0]!.slots.map((s) => [s.time, s.status]))
    expect(byTime.get('14:00')).toBe('past')
    expect(byTime.get('15:00')).toBe('free')
  })

  it('una reserva ocupa su hora y un hold sale señando con su vencimiento', () => {
    const createdAt = new Date(NOW_MS)
    const res = buildDayAvailability({
      tenant: TENANT,
      courts: [COURT],
      bookings: [
        {
          courtId: 'court-1',
          timeStart: '20:00:00',
          timeEnd: '21:00:00',
          type: 'spontaneous',
          status: 'confirmed',
          createdAt,
        },
        {
          courtId: 'court-1',
          timeStart: '21:00:00',
          timeEnd: '22:00:00',
          type: 'spontaneous',
          status: 'pending_payment',
          createdAt,
        },
        {
          courtId: 'court-1',
          timeStart: '22:00:00',
          timeEnd: '23:00:00',
          type: 'block',
          status: 'confirmed',
          createdAt,
        },
      ],
      date: TODAY,
      nowMs: NOW_MS,
    })
    const byTime = new Map(res.courts[0]!.slots.map((s) => [s.time, s]))
    expect(byTime.get('20:00')?.status).toBe('occupied')
    expect(byTime.get('21:00')).toMatchObject({
      status: 'held',
      heldUntil: holdExpiresAtIso(createdAt),
    })
    // El bloqueo del admin no se le dice al jugador: sale ocupado.
    expect(byTime.get('22:00')?.status).toBe('occupied')
    expect(byTime.get('19:00')?.status).toBe('free')
  })

  it('respeta hidePrices del complejo y el override del checkout', () => {
    const base = { courts: [COURT], bookings: [], date: TODAY, nowMs: NOW_MS }
    const hidden = buildDayAvailability({ ...base, tenant: { ...TENANT, hidePrices: true } })
    expect(hidden.courts[0]!.slots.every((s) => s.price === null)).toBe(true)
    const checkout = buildDayAvailability({
      ...base,
      tenant: { ...TENANT, hidePrices: true },
      hidePrices: false,
    })
    expect(checkout.courts[0]!.slots.find((s) => s.time === '20:00')?.price).toBe(PRICE)
  })

  it('un día cerrado (por horario o por fecha) no tiene turnos', () => {
    const closedByDate = buildDayAvailability({
      tenant: { ...TENANT, closedDates: [TODAY] },
      courts: [COURT],
      bookings: [],
      date: TODAY,
      nowMs: NOW_MS,
    })
    expect(closedByDate.courts[0]!.slots).toEqual([])
    const closedTuesday = buildDayAvailability({
      tenant: {
        ...TENANT,
        openingHours: { ...TENANT.openingHours, tue: { ...DAY, closed: true } },
      },
      courts: [COURT],
      bookings: [],
      date: TODAY,
      nowMs: NOW_MS,
    })
    expect(closedTuesday.courts[0]!.slots).toEqual([])
  })

  it('cierre pasada la medianoche: la madrugada va al final y una reserva 00:00 la ocupa', () => {
    const night = { open: '18:00', close: '02:00' }
    const res = buildDayAvailability({
      tenant: {
        ...TENANT,
        closesNextDay: true,
        openingHours: { ...TENANT.openingHours, tue: night },
      },
      // La madrugada necesita su propia franja: '08:00'→'00:00' no la cubre.
      courts: [
        {
          ...COURT,
          pricing: {
            rules: [
              { days: ['tue'], from: '18:00', to: '00:00', price: PRICE },
              { days: ['tue'], from: '00:00', to: '02:00', price: PRICE },
            ],
          },
        },
      ],
      bookings: [
        {
          courtId: 'court-1',
          timeStart: '00:00:00',
          timeEnd: '01:00:00',
          type: 'spontaneous',
          status: 'confirmed',
          createdAt: new Date(NOW_MS),
        },
      ],
      date: TODAY,
      nowMs: NOW_MS,
    })
    const slots = res.courts[0]!.slots
    expect(slots.map((s) => s.time)).toEqual([
      '18:00',
      '19:00',
      '20:00',
      '21:00',
      '22:00',
      '23:00',
      '00:00',
      '01:00',
    ])
    expect(slots.find((s) => s.time === '00:00')?.status).toBe('occupied')
    expect(slots.find((s) => s.time === '01:00')?.status).toBe('free')
  })
})

describe('buildDayAvailability — fin a medianoche', () => {
  it('una reserva 23:00→00:00 ocupa el último turno (00:00 de cierre = 1440)', () => {
    const res = buildDayAvailability({
      tenant: {
        ...TENANT,
        openingHours: { ...TENANT.openingHours, tue: { open: '08:00', close: '00:00' } },
      },
      courts: [COURT],
      bookings: [
        {
          courtId: 'court-1',
          timeStart: '23:00:00',
          timeEnd: '00:00:00',
          type: 'spontaneous',
          status: 'confirmed',
          createdAt: new Date(NOW_MS),
        },
      ],
      date: TODAY,
      nowMs: NOW_MS,
    })
    const byTime = new Map(res.courts[0]!.slots.map((s) => [s.time, s.status]))
    expect(byTime.get('23:00')).toBe('occupied')
    expect(byTime.get('22:00')).toBe('free')
  })
})

describe('artPartsAt', () => {
  it('entre las 21:00 y la medianoche ART sigue siendo hoy, no mañana UTC', () => {
    expect(artPartsAt(Date.parse('2026-12-02T01:30:00Z'))).toEqual({
      date: '2026-12-01',
      time: '22:30',
    })
  })
})

describe('bookableWeekDates', () => {
  it('recorta la semana a hoy + anticipación', () => {
    expect(bookableWeekDates({ bookingAdvanceDays: 2 }, TODAY, NOW_MS)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ])
  })

  it('vacío si la semana arranca después de la ventana', () => {
    expect(bookableWeekDates({ bookingAdvanceDays: 2 }, '2026-12-10', NOW_MS)).toEqual([])
  })
})

describe('buildWeekAvailability', () => {
  it('arma cada día con sus propias reservas', () => {
    const res = buildWeekAvailability({
      tenant: { ...TENANT, bookingAdvanceDays: 2 },
      courts: [COURT],
      bookingsByDate: groupBookingsByDate([
        {
          courtId: 'court-1',
          date: '2026-12-02',
          timeStart: '20:00:00',
          timeEnd: '21:00:00',
          type: 'fixed',
          status: 'confirmed',
          createdAt: '2026-11-01T00:00:00Z',
        },
      ]),
      startDate: TODAY,
      nowMs: NOW_MS,
    })
    expect(res.startDate).toBe(TODAY)
    expect(res.days.map((d) => d.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
    const at20 = (i: number) => res.days[i]!.courts[0]!.slots.find((s) => s.time === '20:00')
    expect(at20(0)?.status).toBe('free')
    expect(at20(1)?.status).toBe('occupied')
    expect(at20(2)?.status).toBe('free')
    // Mañana no tiene nada pasado aunque hoy sean las 12:00.
    expect(res.days[1]!.courts[0]!.slots[0]?.status).toBe('free')
  })

  it('sin fechas reservables devuelve la semana vacía', () => {
    const res = buildWeekAvailability({
      tenant: { ...TENANT, bookingAdvanceDays: 2 },
      courts: [COURT],
      bookingsByDate: new Map(),
      startDate: '2026-12-10',
      nowMs: NOW_MS,
    })
    expect(res).toEqual({ startDate: '2026-12-10', days: [] })
  })
})
