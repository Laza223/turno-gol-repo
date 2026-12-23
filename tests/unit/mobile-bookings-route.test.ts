import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ list: vi.fn(), guard: vi.fn() }))

vi.mock('@/lib/supabase/stateless', () => ({
  createStatelessClient: () => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: 'auth-1', app_metadata: { is_player: true, player_id: 'p-mio' } } },
        error: null,
      }),
    },
  }),
}))
vi.mock('@/modules/players/terms-gate', () => ({ needsTermsAcceptance: async () => true }))
vi.mock('@/shared/rate-limit/route-guard', () => ({ guard: mocks.guard }))
vi.mock('@/modules/bookings/booking.player-list', () => ({ listPlayerBookings: mocks.list }))

import { GET } from '@/app/api/mobile/v1/bookings/route'
import { playerBookingsResponseSchema } from '@/shared/mobile-api/bookings'

const PRICE = 2_345_600
const row = (over: Record<string, unknown> = {}) => ({
  id: '11111111-2222-4333-8444-555555555555',
  date: '2026-12-22',
  starts_on: '2026-12-22',
  time_start: '23:00:00',
  time_end: '24:00:00',
  type: 'spontaneous',
  status: 'confirmed',
  price_snapshot: PRICE,
  hide_prices: false,
  court_name: 'Cancha 1',
  court_format: 5,
  tenant_name: 'El Potrero',
  tenant_slug: 'el-potrero',
  tenant_phone: '+54 2323 111111',
  tenant_whatsapp: null,
  tenant_email: 'hola@demo.test',
  tenant_address: 'Calle 1 100',
  tenant_city: 'Luján',
  tenant_province: 'Buenos Aires',
  tenant_latitude: null,
  tenant_longitude: null,
  tenant_location_approximate: false,
  has_review: false,
  deposit_status: 'not_required',
  deposit_amount: 0,
  starts_at: '2026-12-23 02:00:00+00',
  ends_at: '2026-12-23 03:00:00+00',
  created_at: '2026-12-20 12:00:00+00',
  mp_ready: true,
  in_process: false,
  canceled_by: null,
  cancellation_policy_hours: 24,
  late_cancel_hours: 0,
  late_cancel_count: 0,
  refund_status: null,
  refund_method: null,
  refund_processed_at: null,
  total: 1,
  ...over,
})

const req = (qs = '') =>
  new NextRequest(`https://turnogol.test/api/mobile/v1/bookings${qs}`, {
    headers: { authorization: 'Bearer aaa.bbb.ccc' },
  })
const data = async (res: Response) => playerBookingsResponseSchema.parse(await res.json()).data
const one = async (over: Record<string, unknown> = {}) => {
  mocks.list.mockResolvedValue({ rows: [row(over)], total: 1, upcoming: 1 })
  return (await data(await GET(req()))).bookings[0]!
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-22T15:00:00Z'))
  vi.clearAllMocks()
  mocks.guard.mockResolvedValue(null)
  mocks.list.mockResolvedValue({ rows: [row()], total: 1, upcoming: 1 })
})
afterEach(() => vi.useRealTimers())

describe('GET /api/mobile/v1/bookings', () => {
  it('cumple el contrato y pide las del jugador de la sesión, aun sin términos', async () => {
    const res = await GET(req())
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(mocks.guard).toHaveBeenCalledWith('mobilePlayer', 'p-mio')
    expect(mocks.list).toHaveBeenCalledWith({
      playerId: 'p-mio',
      tab: 'proximos',
      page: 0,
      pageSize: 20,
      today: '2026-12-22',
    })
    const body = await data(res)
    expect(body.nextPage).toBeNull()
    expect(body.bookings[0]).toMatchObject({
      code: '11111111',
      statusLabel: 'Confirmada',
      dayLabel: 'Hoy',
      timeLabel: '23:00 a 00:00',
      startsAt: '2026-12-23T02:00:00.000Z',
      priceCents: PRICE,
      deposit: null,
      refund: null,
      cancellation: { outcome: 'no_deposit', amountCents: 0 },
    })
    expect(body.bookings[0]!.shareText).toContain('/el-potrero')
  })

  it('el WhatsApp del complejo sale como link con el 9 de celular; sin número marcable, null', async () => {
    expect((await one()).complex.whatsappUrl).toMatch(/^https:\/\/wa\.me\/549\d{10}$/)
    expect((await one({ tenant_phone: 's/n' })).complex.whatsappUrl).toBeNull()
  })

  it('pagina: nextPage según el total', async () => {
    mocks.list.mockResolvedValue({ rows: [], total: 45, upcoming: 0 })
    expect((await data(await GET(req('?tab=historial&page=1')))).nextPage).toBe(2)
    expect((await data(await GET(req('?page=2')))).nextPage).toBeNull()
  })

  it('turno de 00:00 de madrugada: el día es el físico', async () => {
    const b = await one({ date: '2026-12-22', starts_on: '2026-12-23', time_start: '00:00:00' })
    expect(b.dayLabel).toBe('Mañana')
  })

  it('cancelación tardía y de último momento: el aviso de la web', async () => {
    const late = await one({ late_cancel_hours: 48 })
    expect(late.cancellation!.warning).toContain('Esta vez es solo un aviso')
    const lastMinute = await one()
    expect(lastMinute.cancellation!.warning).toContain('Faltan 11 horas')
  })

  it('terminado o no confirmado: sin cancelar ni compartir', async () => {
    const ended = await one({
      starts_at: '2026-12-21 02:00:00+00',
      ends_at: '2026-12-21 03:00:00+00',
    })
    expect(ended).toMatchObject({ ended: true, cancellation: null, shareText: null })
    const pending = await one({
      status: 'pending_payment',
      deposit_status: 'pending',
      deposit_amount: 500_000,
      created_at: new Date().toISOString(),
    })
    expect(pending.cancellation).toBeNull()
    expect(pending.deposit).toEqual({ amountCents: 500_000, paid: false, payState: 'open' })
  })

  it('cancelada con devolución pendiente', async () => {
    const b = await one({
      status: 'canceled_refunded',
      deposit_status: 'refunded',
      deposit_amount: 500_000,
      refund_status: 'pending',
    })
    expect(b.refund).toEqual({ amountCents: 500_000, state: 'pending', method: null })
    expect(b.cancellation).toBeNull()
  })

  // La seña propia se ve igual (como en la web); el precio del turno, nunca.
  it('precios ocultos: ningún monto del turno', async () => {
    mocks.list.mockResolvedValue({
      rows: [row({ hide_prices: true })],
      total: 1,
      upcoming: 1,
    })
    const res = await GET(req())
    expect(await res.clone().text()).not.toContain(String(PRICE))
    expect((await data(res)).bookings[0]!.priceCents).toBeNull()
  })

  it('parámetros vacíos no vinieron: próximos, primera página', async () => {
    expect((await GET(req('?tab=&page='))).status).toBe(200)
    expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ tab: 'proximos', page: 0 }))
  })

  it.each(['?tab=otra', '?page=-1', '?page=x'])('%s: 400 sin caché', async (qs) => {
    const res = await GET(req(qs))
    expect(res.status).toBe(400)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('sin sesión: 401 sin caché', async () => {
    const res = await GET(new NextRequest('https://turnogol.test/api/mobile/v1/bookings'))
    expect(res.status).toBe(401)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('429 sin tocar la base', async () => {
    mocks.guard.mockResolvedValue(new Response('{}', { status: 429 }))
    const res = await GET(req())
    expect(res.status).toBe(429)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(mocks.list).not.toHaveBeenCalled()
  })
})
