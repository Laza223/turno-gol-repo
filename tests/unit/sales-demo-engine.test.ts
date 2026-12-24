import { describe, expect, it } from 'vitest'
import type { CourtPricingData } from '@/modules/courts/court.types'
import {
  DEMO_UNSUPPORTED,
  cancelTab,
  chargeBooking,
  createManualBooking,
  createTab,
  markNoShow,
  pendingOf,
  reserveOnline,
  sellTicket,
  settleTab,
} from '@/modules/sales-demo/demo-engine'
import { buildDemoState } from '@/modules/sales-demo/demo-seed'
import { operatingToday } from '@/modules/sales-demo/demo-time'
import {
  bookingConsumos,
  catalog,
  dayAvailability,
  daySummary,
  gridBookings,
  todayBookings,
  toBookingRow,
  topProductIds,
  weekAvailability,
} from '@/modules/sales-demo/demo-views'
import type { DemoConfig, DemoState } from '@/modules/sales-demo/demo.types'

/**
 * Motor de la demo de venta: mismas reglas que los servicios reales, en memoria.
 * Hora fija (jueves 4/12/2026 22:30 en Argentina) para que la noche de ejemplo sea
 * reproducible; el motor recibe el "ahora" explícito, no lee el reloj.
 */

const art = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00-03:00`)
const NOW = art('2026-12-04', '22:30')

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
/** $40.000 de día, $50.000 desde las 18. */
const PRICING: CourtPricingData = {
  rules: [
    { days: DAYS, from: '08:00', to: '18:00', price: 4_000_000 },
    { days: DAYS, from: '18:00', to: '00:00', price: 5_000_000 },
  ],
}
const hours = { open: '08:00', close: '00:00' }

function config(overrides: Partial<DemoConfig> = {}): DemoConfig {
  return {
    name: 'La Canchita',
    slug: 'la-canchita',
    address: 'Calle 1 123',
    city: 'Rosario',
    province: 'Santa Fe',
    openingHours: {
      mon: hours,
      tue: hours,
      wed: hours,
      thu: hours,
      fri: hours,
      sat: hours,
      sun: hours,
    },
    closesNextDay: false,
    courts: [
      { id: 'c0000000-0000-4000-8000-000000000001', name: 'Cancha 1', format: 5, pricing: PRICING },
      { id: 'c0000000-0000-4000-8000-000000000002', name: 'Cancha 2', format: 5, pricing: PRICING },
    ],
    canteenEnabled: true,
    ...overrides,
  }
}

const C1 = 'c0000000-0000-4000-8000-000000000001'
const C2 = 'c0000000-0000-4000-8000-000000000002'

function seed(overrides?: Partial<DemoConfig>, now = NOW): DemoState {
  return buildDemoState(config(overrides), now)
}

function byName(state: DemoState, name: string) {
  const b = state.bookings.find((x) => x.guestName === name)
  if (!b) throw new Error(`no hay turno ${name}`)
  return b
}

describe('la noche de ejemplo', () => {
  it('arma turnos alrededor de la hora real, con saldos que salen de las funciones del producto', () => {
    const state = seed()
    expect(operatingToday(state.tenant, NOW)).toBe('2026-12-04')
    const today = todayBookings(state, NOW)
    expect(today).toHaveLength(5)

    const unpaid = today.find((b) => b.guestName === 'Los del martes')!
    expect(unpaid).toMatchObject({ timeStart: '20:00', status: 'completed', pending: 5_000_000 })
    expect(unpaid.endsAtMs).toBeLessThan(NOW)

    const paid = today.find((b) => b.guestName === 'Equipo de Nico')!
    expect(paid).toMatchObject({ timeStart: '21:00', pending: 0, totalPaid: 5_000_000 })

    const playing = today.find((b) => b.guestName === 'La Banda del Sur')!
    expect(playing).toMatchObject({
      timeStart: '22:00',
      status: 'confirmed',
      team1Paid: 2_500_000,
      team2Paid: 0,
      pending: 2_500_000,
    })
    expect(playing.startsAtMs).toBeLessThanOrEqual(NOW)
    expect(playing.endsAtMs).toBeGreaterThan(NOW)

    const online = byName(state, 'Mati (reservó online)')
    expect(online.createdByStaff).toBe(false)
    expect(online.timeStart).toBe('23:00')

    expect(bookingConsumos(state, playing.id)).toEqual([
      expect.objectContaining({
        totalAmount: 600_000,
        items: [{ name: 'Bebida deportiva', qty: 2 }],
      }),
    ])
    // Caja: lo cobrado de turnos + la venta de buffet. El consumo anotado todavía no es plata.
    const summary = daySummary(state, '2026-12-04')
    expect(summary.collected).toBe(5_000_000 + 2_500_000 + 300_000)
    expect(summary.byCategory).toEqual({ booking: 7_500_000, product_sale: 300_000 })
    expect(summary.collectedByMethod).toEqual({ cash: 7_800_000 })
    // El stock refleja lo que ya salió.
    expect(catalog(state).find((p) => p.name === 'Agua 500 ml')!.stock).toBe(22)
    expect(catalog(state).find((p) => p.name === 'Bebida deportiva')!.stock).toBe(16)
    expect(state.examples).toEqual({ courts: false, prices: false, hours: false })
  })

  it('completa con ejemplos lo que el borrador no tiene, y sin buffet no hay buffet', () => {
    const state = seed({ courts: [], openingHours: null, canteenEnabled: false })
    expect(state.examples).toEqual({ courts: true, prices: true, hours: true })
    expect(state.courts.map((c) => c.name)).toEqual(['Cancha 1', 'Cancha 2'])
    expect(state.products).toEqual([])
    expect(state.tabs).toEqual([])
    expect(todayBookings(state, NOW)).toHaveLength(5)
    expect(daySummary(state, '2026-12-04').byCategory.product_sale).toBeUndefined()
  })

  it('una cancha sin precio toma el de ejemplo y lo marca', () => {
    const state = seed({
      courts: [{ id: C1, name: 'Cancha 1', format: 7, pricing: { rules: [] } }],
    })
    expect(state.examples.prices).toBe(true)
    expect(gridBookings(state, '2026-12-04').every((b) => b.priceSnapshot === 7 * 800_000)).toBe(
      true,
    )
  })

  it('antes de abrir, los turnos se corren adentro del horario', () => {
    const early = art('2026-12-04', '06:10')
    const state = seed({}, early)
    for (const b of state.bookings) {
      expect(b.timeStart >= '08:00').toBe(true)
      expect(b.status).toBe('confirmed')
    }
  })

  it('un complejo que cierra de madrugada: a la 1:30 sigue siendo la noche anterior', () => {
    const late = { open: '16:00', close: '03:00' }
    const nowMs = art('2026-12-05', '01:30')
    const state = seed(
      {
        openingHours: {
          mon: late,
          tue: late,
          wed: late,
          thu: late,
          fri: late,
          sat: late,
          sun: late,
        },
        closesNextDay: true,
        courts: [
          {
            id: C1,
            name: 'Cancha 1',
            format: 5,
            pricing: { rules: [{ days: DAYS, from: '00:00', to: '00:00', price: 3_000_000 }] },
          },
        ],
      },
      nowMs,
    )
    expect(operatingToday(state.tenant, nowMs)).toBe('2026-12-04')
    const playing = byName(state, 'La Banda del Sur')
    expect(playing.date).toBe('2026-12-04')
    expect(playing.startsAtMs).toBeLessThanOrEqual(nowMs)
    expect(playing.endsAtMs).toBeGreaterThan(nowMs)
    // La venta de las 0:50 cae en la caja de la noche del 4.
    expect(daySummary(state, '2026-12-04').byCategory.product_sale).toBe(300_000)
    expect(daySummary(state, '2026-12-05').collected).toBe(0)
  })
})

describe('el jugador reserva online', () => {
  it('saca un horario libre al precio de la franja y deja de figurar libre', () => {
    const state = seed()
    const { state: next, result } = reserveOnline(
      state,
      { courtId: C2, date: '2026-12-05', time: '19:00', playerName: 'Tomás' },
      NOW,
    )
    expect(result).toMatchObject({ success: true })
    if (!result.success) return
    expect(result.booking).toMatchObject({
      priceSnapshot: 5_000_000,
      status: 'confirmed',
      createdByStaff: false,
      timeEnd: '20:00',
    })
    const slot = dayAvailability(next, '2026-12-05', NOW)
      .courts.find((c) => c.id === C2)!
      .slots.find((s) => s.time === '19:00')
    expect(slot?.status).toBe('occupied')
    expect(
      weekAvailability(next, '2026-12-05', NOW).days[0]!.courts[1]!.slots.find(
        (s) => s.time === '19:00',
      )?.status,
    ).toBe('occupied')

    const again = reserveOnline(
      next,
      { courtId: C2, date: '2026-12-05', time: '19:00', playerName: 'Otro' },
      NOW,
    )
    expect(again.result).toEqual({
      success: false,
      error: 'Ese horario ya no está libre. Elegí otro.',
    })
    expect(again.state).toBe(next)
  })

  it('no reserva un horario ocupado de la noche de ejemplo, uno que ya pasó, ni más allá de la ventana', () => {
    const state = seed()
    const busy = reserveOnline(
      state,
      { courtId: C2, date: '2026-12-04', time: '23:00', playerName: 'x' },
      NOW,
    )
    expect(busy.result.success).toBe(false)
    const past = reserveOnline(
      state,
      { courtId: C2, date: '2026-12-04', time: '10:00', playerName: 'x' },
      NOW,
    )
    expect(past.result.success).toBe(false)
    const far = reserveOnline(
      state,
      { courtId: C2, date: '2026-12-11', time: '19:00', playerName: 'x' },
      NOW,
    )
    expect(far.result).toEqual({ success: false, error: 'Ese día todavía no se puede reservar.' })
  })
})

describe('el dueño agenda desde la grilla', () => {
  it('un evento de dos horas cuesta la suma de cada franja', () => {
    const { state, result } = createManualBooking(
      seed(),
      {
        courtId: C1,
        date: '2026-12-05',
        timeStart: '17:00',
        timeEnd: '19:00',
        type: 'spontaneous',
        guestName: 'Cumple de Juan',
      },
      NOW,
    )
    expect(result).toMatchObject({
      success: true,
      booking: { priceSnapshot: 4_000_000 + 5_000_000, createdByStaff: true },
    })
    if (!result.success) return
    expect(toBookingRow(state, result.booking)).toMatchObject({
      id: result.booking.id,
      timeStart: '17:00',
      timeEnd: '19:00',
      status: 'confirmed',
    })
  })

  it('respeta precio a mano, bloqueos sin plata y horas enteras', () => {
    const free = createManualBooking(
      seed(),
      {
        courtId: C1,
        date: '2026-12-05',
        timeStart: '10:00',
        timeEnd: '11:00',
        type: 'spontaneous',
        priceOverride: 0,
      },
      NOW,
    )
    expect(free.result).toMatchObject({ success: true, booking: { priceSnapshot: 0 } })
    const block = createManualBooking(
      seed(),
      {
        courtId: C1,
        date: '2026-12-05',
        timeStart: '10:00',
        timeEnd: '12:30',
        type: 'block',
        guestName: 'Mantenimiento',
      },
      NOW,
    )
    expect(block.result).toMatchObject({
      success: true,
      booking: { priceSnapshot: 0, type: 'block' },
    })
    const odd = createManualBooking(
      seed(),
      {
        courtId: C1,
        date: '2026-12-05',
        timeStart: '10:00',
        timeEnd: '11:30',
        type: 'spontaneous',
      },
      NOW,
    )
    expect(odd.result).toEqual({
      success: false,
      error: 'La duración tiene que ser un múltiplo de 60 minutos.',
    })
  })

  it('no se pisa con un turno vivo, y lo que la demo no simula lo dice', () => {
    const state = seed()
    const clash = createManualBooking(
      state,
      {
        courtId: C1,
        date: '2026-12-04',
        timeStart: '22:00',
        timeEnd: '23:00',
        type: 'spontaneous',
      },
      NOW,
    )
    expect(clash.result).toEqual({ success: false, error: 'Ese horario ya está ocupado.' })
    // Un horario que ya terminó no se puede cargar, igual que en el service.
    const ended = createManualBooking(
      state,
      {
        courtId: C1,
        date: '2026-12-04',
        timeStart: '20:00',
        timeEnd: '21:00',
        type: 'spontaneous',
      },
      NOW,
    )
    expect(ended.result).toEqual({
      success: false,
      error: 'Ese horario ya terminó. Elegí uno que todavía no haya pasado.',
    })
    const settled = createManualBooking(
      state,
      {
        courtId: C2,
        date: '2026-12-06',
        timeStart: '10:00',
        timeEnd: '11:00',
        type: 'spontaneous',
        markAlreadySettled: true,
      },
      NOW,
    )
    expect(settled.result).toEqual({ success: false, error: DEMO_UNSUPPORTED })
  })
})

describe('cobrar un turno', () => {
  it('saldar el que quedó en rojo lo deja en cero y entra a la caja', () => {
    const state = seed()
    const red = byName(state, 'Los del martes')
    const { state: next, result } = chargeBooking(
      state,
      'settle',
      {
        bookingId: red.id,
        charges: [{ amount: 5_000_000, method: 'transfer' }],
        clientIdempotencyKey: 'k1',
      },
      NOW,
    )
    expect(result).toEqual({ success: true })
    expect(pendingOf(next, red)).toBe(0)
    expect(daySummary(next, '2026-12-04').collectedByMethod.transfer).toBe(5_000_000)
  })

  it('cobro por equipo: el Equipo 2 paga su mitad y el turno queda pago', () => {
    const state = seed()
    const playing = byName(state, 'La Banda del Sur')
    const { state: next, result } = chargeBooking(
      state,
      'add',
      {
        bookingId: playing.id,
        charges: [{ amount: 2_500_000, method: 'cash', team: 2 }],
        clientIdempotencyKey: 'k2',
      },
      NOW,
    )
    expect(result).toEqual({ success: true })
    expect(gridBookings(next, '2026-12-04').find((b) => b.id === playing.id)).toMatchObject({
      team1Paid: 2_500_000,
      team2Paid: 2_500_000,
      pending: 0,
    })
  })

  it('no deja cobrar más de lo que falta ni terminar un turno que se está jugando', () => {
    const state = seed()
    const playing = byName(state, 'La Banda del Sur')
    const over = chargeBooking(
      state,
      'add',
      { bookingId: playing.id, charges: [{ amount: 3_000_000, method: 'cash' }] },
      NOW,
    )
    expect(over.result.success).toBe(false)
    if (!over.result.success) expect(over.result.error).toMatch(/^El cobro .+ supera lo pendiente/)
    const finish = chargeBooking(
      state,
      'finish',
      { bookingId: playing.id, charges: [{ amount: 2_500_000, method: 'cash' }] },
      NOW,
    )
    expect(finish.result).toEqual({ success: false, error: 'El turno todavía no terminó.' })
    const paid = byName(state, 'Equipo de Nico')
    expect(
      chargeBooking(
        state,
        'settle',
        { bookingId: paid.id, charges: [{ amount: 100, method: 'cash' }] },
        NOW,
      ).result,
    ).toEqual({ success: false, error: 'Este turno ya está pagado por completo.' })
  })

  it('terminar y cobrar pasa el turno a terminado', () => {
    const state = seed()
    const playing = byName(state, 'La Banda del Sur')
    const later = playing.endsAtMs + 5 * 60 * 1000
    const { state: next, result } = chargeBooking(
      state,
      'finish',
      { bookingId: playing.id, charges: [{ amount: 2_500_000, method: 'cash', team: 2 }] },
      later,
    )
    expect(result).toEqual({ success: true })
    expect(next.bookings.find((b) => b.id === playing.id)!.status).toBe('completed')
  })

  it('un reintento con la misma clave no cobra dos veces; con otro monto, avisa', () => {
    const state = seed()
    const red = byName(state, 'Los del martes')
    const input = {
      bookingId: red.id,
      charges: [{ amount: 1_000_000, method: 'cash' as const }],
      clientIdempotencyKey: 'k3',
    }
    const once = chargeBooking(state, 'settle', input, NOW)
    const twice = chargeBooking(once.state, 'settle', input, NOW)
    expect(twice.result).toEqual({ success: true })
    expect(pendingOf(twice.state, red)).toBe(4_000_000)
    const other = chargeBooking(
      once.state,
      'settle',
      { ...input, charges: [{ amount: 2_000_000, method: 'cash' }] },
      NOW,
    )
    expect(other.result.success).toBe(false)
    if (!other.result.success)
      expect(other.result.error).toMatch(/^Este cobro ya se había registrado por/)
  })

  it('un bloqueo no se cobra', () => {
    const made = createManualBooking(
      seed(),
      { courtId: C2, date: '2026-12-05', timeStart: '10:00', timeEnd: '11:00', type: 'block' },
      NOW,
    )
    if (!made.result.success) throw new Error('no se creó')
    expect(
      chargeBooking(
        made.state,
        'add',
        { bookingId: made.result.booking.id, charges: [{ amount: 100, method: 'cash' }] },
        NOW,
      ).result,
    ).toEqual({ success: false, error: 'No se puede cobrar un bloqueo ni una hora de torneo.' })
  })
})

describe('ausente', () => {
  it('solo un turno que ya terminó', () => {
    const state = seed()
    const upcoming = byName(state, 'Los Pibes de Fútbol 5')
    expect(markNoShow(state, upcoming.id, NOW).result).toEqual({
      success: false,
      error: 'El turno todavía no terminó.',
    })
    const red = byName(state, 'Los del martes')
    const { state: next, result } = markNoShow(state, red.id, NOW)
    expect(result).toEqual({ success: true })
    expect(next.bookings.find((b) => b.id === red.id)!.status).toBe('no_show')
    expect(gridBookings(next, '2026-12-04').some((b) => b.id === red.id)).toBe(true)
  })
})

describe('buffet', () => {
  const productId = (state: DemoState, name: string) =>
    state.products.find((p) => p.name === name)!.id

  it('vende, baja el stock, entra a la caja y un doble toque no vende dos veces', () => {
    const state = seed()
    const gaseosa = productId(state, 'Gaseosa 500 ml')
    const input = {
      lines: [
        { productId: gaseosa, qty: 1 },
        { productId: gaseosa, qty: 2 },
      ],
      method: 'mercadopago' as const,
      clientIdempotencyKey: 's1',
    }
    const sold = sellTicket(state, input, NOW)
    expect(sold.result).toEqual({ success: true, total: 750_000 })
    expect(catalog(sold.state).find((p) => p.id === gaseosa)!.stock).toBe(21)
    expect(daySummary(sold.state, '2026-12-04').collectedByMethod.mercadopago).toBe(750_000)
    expect(sold.state.cashFlows.at(-1)!.description).toBe('Cantina: Gaseosa 500 ml x3')
    expect(topProductIds(sold.state)[0]).toBe(gaseosa)

    const again = sellTicket(sold.state, input, NOW)
    expect(again.state).toBe(sold.state)
    expect(again.result).toEqual({ success: true, total: 750_000 })
  })

  it('no vende sin stock ni un ticket vacío', () => {
    const state = seed()
    const agua = productId(state, 'Agua 500 ml')
    expect(
      sellTicket(
        state,
        { lines: [{ productId: agua, qty: 30 }], method: 'cash', clientIdempotencyKey: 's2' },
        NOW,
      ).result,
    ).toEqual({ success: false, error: 'No alcanza el stock de Agua 500 ml (quedan 22).' })
    expect(
      sellTicket(state, { lines: [], method: 'cash', clientIdempotencyKey: 's3' }, NOW).result,
    ).toEqual({ success: false, error: 'El ticket está vacío.' })
  })

  it('anotar al turno, cobrar el anotado y anular otro fiado', () => {
    const state = seed()
    const upcoming = byName(state, 'Los Pibes de Fútbol 5')
    const alfajor = productId(state, 'Alfajor')
    const tab = createTab(
      state,
      {
        lines: [{ productId: alfajor, qty: 3 }],
        clientIdempotencyKey: 't1',
        bookingId: upcoming.id,
      },
      NOW,
    )
    expect(tab.result).toEqual({
      success: true,
      debtorName: `Consumo de turno · Cancha 1 · ${upcoming.timeStart}`,
      total: 360_000,
    })
    const created = tab.state.tabs.at(-1)!
    expect(
      settleTab(
        tab.state,
        {
          tabId: created.id,
          charges: [{ amount: 100, method: 'cash' }],
          clientIdempotencyKey: 'p1',
        },
        NOW,
      ).result.success,
    ).toBe(false)
    const settled = settleTab(
      tab.state,
      {
        tabId: created.id,
        charges: [{ amount: 360_000, method: 'cash' }],
        clientIdempotencyKey: 'p1',
      },
      NOW,
    )
    expect(settled.result).toEqual({ success: true, total: 360_000 })
    expect(bookingConsumos(settled.state, upcoming.id)).toEqual([])

    const agua = productId(state, 'Agua 500 ml')
    const loose = createTab(
      state,
      { lines: [{ productId: agua, qty: 2 }], clientIdempotencyKey: 't2', debtorName: 'Cacho' },
      NOW,
    )
    expect(loose.result).toMatchObject({ success: true, debtorName: 'Cacho' })
    expect(catalog(loose.state).find((p) => p.id === agua)!.stock).toBe(20)
    const canceled = cancelTab(loose.state, loose.state.tabs.at(-1)!.id)
    expect(catalog(canceled.state).find((p) => p.id === agua)!.stock).toBe(22)
    expect(
      createTab(
        state,
        { lines: [{ productId: agua, qty: 1 }], clientIdempotencyKey: 't3', debtorName: '  ' },
        NOW,
      ).result.success,
    ).toBe(false)
  })
})

describe('el estado es inmutable', () => {
  it('ninguna operación toca el estado que recibió', () => {
    const state = seed()
    const frozen = structuredClone(state)
    const red = byName(state, 'Los del martes')
    chargeBooking(
      state,
      'settle',
      { bookingId: red.id, charges: [{ amount: 5_000_000, method: 'cash' }] },
      NOW,
    )
    reserveOnline(state, { courtId: C2, date: '2026-12-05', time: '19:00', playerName: 'x' }, NOW)
    sellTicket(
      state,
      {
        lines: [{ productId: state.products[0]!.id, qty: 1 }],
        method: 'cash',
        clientIdempotencyKey: 'z',
      },
      NOW,
    )
    markNoShow(state, red.id, NOW)
    expect(state).toEqual(frozen)
  })
})
