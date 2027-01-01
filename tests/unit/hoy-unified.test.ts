import { describe, expect, it } from 'vitest'
import {
  buildHistoryTimeline,
  buildUpcomingTimeline,
  pickUrgentNotice,
  type HoyBookingRow,
} from '@/app/(player)/hoy/hoy-unified'
import type { Home, HomeMatch } from '@/modules/rival/hoy.types'
import type { PlayedMatch } from '@/modules/rival/safety.types'

const art = (day: number, time: string) =>
  new Date(`2026-12-${String(day).padStart(2, '0')}T${time}:00-03:00`)

function makeBooking(overrides: Partial<HoyBookingRow> = {}): HoyBookingRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    date: '2026-12-15',
    starts_on: '2026-12-15',
    starts_at: art(15, '21:00').toISOString(),
    time_start: '21:00:00',
    time_end: '22:00:00',
    type: 'spontaneous',
    status: 'confirmed',
    price_snapshot: 4000000,
    court_name: 'Cancha 2',
    court_format: 5,
    tenant_name: 'Complejo Norte',
    tenant_slug: 'complejo-norte',
    address: 'Av. 123',
    directions_href: null,
    share_href: null,
    rival_match_code: null,
    rival_match_source: null,
    ended: false,
    canceled_by: null,
    has_review: false,
    cancellation_outcome: 'no_deposit',
    deposit_amount: 0,
    deposit_status: 'not_required',
    ...overrides,
  }
}

function makeMatch(overrides: Partial<HomeMatch> = {}): HomeMatch {
  return {
    code: 'K7M2PQRSTVWX',
    fijoId: null,
    fijoName: null,
    nameIsCustom: false,
    tenantName: 'Complejo Norte',
    courtName: 'Cancha 2',
    format: 5,
    startsAt: art(15, '21:00'),
    maxStarters: 10,
    startersCount: 8,
    goalkeepersCount: 1,
    myStatus: 'starter',
    myTeam: null,
    bookingState: 'verified',
    moved: false,
    ...overrides,
  }
}

const emptyHome: Home = {
  matches: [],
  canceled: [],
  pendingResult: null,
  booking: null,
  fijos: [],
}

describe('buildUpcomingTimeline — deduplicación estricta por booking_id', () => {
  it('fusiona reserva + partido RIVAL vinculados en UNA sola tarjeta (nunca dos)', () => {
    const booking = makeBooking({
      rival_match_code: 'K7M2PQRSTVWX',
      rival_match_source: 'matchday',
    })
    const match = makeMatch({ code: 'K7M2PQRSTVWX' })
    const { protagonist, after } = buildUpcomingTimeline([booking], {
      ...emptyHome,
      matches: [match],
    })

    expect(protagonist?.kind).toBe('linked')
    if (protagonist?.kind === 'linked') {
      expect(protagonist.booking.id).toBe(booking.id)
      expect(protagonist.match.code).toBe('K7M2PQRSTVWX')
    }
    expect(after).toEqual([])
  })

  it('ordena cronológicamente reservas + partidos no vinculados y respeta Fijos sin armar al final', () => {
    const laterBooking = makeBooking({
      id: '22222222-2222-4222-8222-222222222222',
      starts_on: '2026-12-18',
      starts_at: art(18, '20:00').toISOString(),
    })
    const earlierMatch = makeMatch({
      code: 'ABCDEFGH2345',
      startsAt: art(16, '21:00'),
    })
    const { protagonist, after } = buildUpcomingTimeline([laterBooking], {
      ...emptyHome,
      matches: [earlierMatch],
      fijos: [
        {
          id: 'f1',
          name: 'Los del jueves',
          nameIsCustom: true,
          weekday: 4,
          localTime: '22:00',
          tenantName: 'Complejo Norte',
          unarmedAt: art(17, '22:00'),
          rank: null,
          points: 0,
          dates: 0,
        },
      ],
    })

    expect(protagonist?.kind).toBe('match')
    expect(after.map((i) => i.kind)).toEqual(['fijo', 'booking'])
  })

  it('cuando no hay eventos concretos, promueve el Fijo sin armar a protagonista', () => {
    const { protagonist, after } = buildUpcomingTimeline([], {
      ...emptyHome,
      fijos: [
        {
          id: 'f1',
          name: 'Los del martes',
          nameIsCustom: true,
          weekday: 2,
          localTime: '21:00',
          tenantName: 'Complejo Norte',
          unarmedAt: art(22, '21:00'),
          rank: 1,
          points: 10,
          dates: 4,
        },
      ],
    })

    expect(protagonist?.kind).toBe('fijo')
    expect(after).toEqual([])
  })
})

describe('buildHistoryTimeline — deduplicación en Historial', () => {
  it('excluye partidos RIVAL pasados cuyo código ya está vinculado a una reserva del historial', () => {
    const b1 = makeBooking({
      id: '33333333-3333-4333-8333-333333333333',
      status: 'completed',
      ended: true,
      starts_at: art(10, '20:00').toISOString(),
      rival_match_code: 'K7M2PQRSTVWX',
      rival_match_source: 'matchday',
    })
    const played: PlayedMatch[] = [
      { code: 'K7M2PQRSTVWX', startsAt: art(10, '20:00'), tenantName: 'Complejo Norte' },
      { code: 'ZZZZZZZZ2345', startsAt: art(12, '21:00'), tenantName: 'Open Door' },
    ]
    const items = buildHistoryTimeline([b1], played)
    expect(items.map((i) => i.id)).toEqual(['played-ZZZZZZZZ2345', `booking-${b1.id}`])
  })
})

describe('pickUrgentNotice — máximo 1 aviso sin duplicar protagonista', () => {
  it('omite el banner de seña pendiente si esa reserva ya es la tarjeta protagonista', () => {
    const pendingBooking = makeBooking({
      status: 'pending_payment',
      pay_deposit: 'open',
    })
    const { protagonist } = buildUpcomingTimeline([pendingBooking], emptyHome)
    expect(pickUrgentNotice([pendingBooking], emptyHome, protagonist)).toBeNull()
  })

  it('muestra el aviso de resultado pendiente cuando no hay seña pendiente ni partido cancelado', () => {
    const notice = pickUrgentNotice(
      [],
      {
        ...emptyHome,
        pendingResult: {
          code: 'K7M2PQRSTVWZ',
          startsAt: art(8, '21:00'),
          tenantName: 'Complejo Norte',
          fijoName: 'Los del martes',
        },
      },
      null,
    )
    expect(notice?.kind).toBe('pending_result')
  })
})
