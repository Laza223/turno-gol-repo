import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as SearchService from '@/modules/tenants/search.service'
import { publicTenantCard } from '@/test/fixtures/tenant'

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  tenantRow: vi.fn(),
  courtRows: vi.fn(),
  bookingRows: vi.fn(),
  search: vi.fn(),
  cities: vi.fn(),
  photos: vi.fn(),
  slots: vi.fn(),
  rating: vi.fn(),
}))

vi.mock('@/shared/rate-limit/route-guard', () => ({ guard: mocks.guard }))
// Se corre `public.service` de verdad (precios ocultos, estados, horarios) sobre una base falsa.
vi.mock('@/shared/db/client', async () => {
  const { courts } = await import('@/shared/db/schema')
  const tx = {
    select: () => ({
      from: (table: unknown) => ({
        where: async () => (table === courts ? mocks.courtRows() : mocks.bookingRows()),
      }),
    }),
  }
  return {
    getDb: () => ({ query: { tenants: { findFirst: async () => mocks.tenantRow() } } }),
    getWorkerDb: () => ({}),
    withTenantContext: async (_id: string, fn: (t: typeof tx) => unknown) => fn(tx),
  }
})
vi.mock('@/modules/tenants/search.service', async (importOriginal) => ({
  ...(await importOriginal<typeof SearchService>()),
  searchPublicTenants: mocks.search,
  listPublicCities: mocks.cities,
  getCourtPhotosByTenant: mocks.photos,
}))
vi.mock('@/modules/tenants/availability-search.service', () => ({
  findTodayFreeSlotsByTenant: mocks.slots,
}))
vi.mock('@/modules/reviews/review.service', () => ({ getAverageRating: mocks.rating }))

import { GET as getCities } from '@/app/api/mobile/v1/cities/route'
import { GET as getComplex } from '@/app/api/mobile/v1/complexes/[slug]/route'
import { GET as getAvailability } from '@/app/api/mobile/v1/complexes/[slug]/availability/route'
import { GET as getComplexes } from '@/app/api/mobile/v1/complexes/route'
import {
  availabilityResponseSchema,
  citiesResponseSchema,
  complexResponseSchema,
  searchComplexesResponseSchema,
} from '@/shared/mobile-api/catalog'

const ID = '5b0f4f1e-6f3a-4a39-9a55-2f1d3c4b5a69'
const COURT = '7c1f4f1e-6f3a-4a39-9a55-2f1d3c4b5a70'
const PUBLIC_30 = 'public, s-maxage=30, stale-while-revalidate=60'
const NO_STORE = 'private, no-store'
const PRICE = 1_234_500

const openDay = { open: '18:00', close: '02:00' }
const tenantRow = (over: Record<string, unknown> = {}, settings: Record<string, unknown> = {}) => ({
  id: ID,
  slug: 'el-potrero',
  name: 'El Potrero',
  description: null,
  logoUrl: null,
  coverUrl: null,
  address: 'Calle 1 100',
  city: 'Luján',
  province: 'Buenos Aires',
  phone: '+54 2323 111111',
  whatsapp: null,
  openingHours: {
    mon: openDay,
    tue: openDay,
    wed: openDay,
    thu: openDay,
    fri: openDay,
    sat: openDay,
    sun: { ...openDay, closed: true },
  },
  closedDates: [],
  closesNextDay: true,
  status: 'active',
  timezone: 'America/Argentina/Buenos_Aires',
  settings,
  amenities: { bar: true, duchas: false },
  latitude: '-34.57',
  longitude: '-59.11',
  locationIsApproximate: false,
  mpDisconnectedAt: null,
  ...over,
})
const courtRow = {
  id: COURT,
  name: 'Cancha 1',
  surfaceType: 'synthetic_grass',
  isCovered: false,
  hasLighting: true,
  format: 5,
  capacity: 10,
  photos: [],
  pricing: {
    rules: [
      {
        days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
        from: '00:00',
        to: '00:00',
        price: PRICE,
      },
    ],
  },
}

const URL_BASE = 'https://turnogol.test/api/mobile/v1'
const req = (path: string, headers: Record<string, string> = {}) =>
  new NextRequest(`${URL_BASE}${path}`, { headers })
const slugCtx = (slug = 'el-potrero') => ({ params: Promise.resolve({ slug }) })
const complex = (headers?: Record<string, string>) =>
  getComplex(req('/complexes/el-potrero', headers), slugCtx())
const availability = (date: string, headers?: Record<string, string>) =>
  getAvailability(req(`/complexes/el-potrero/availability?date=${date}`, headers), slugCtx())
const search = (qs = '', headers?: Record<string, string>) =>
  getComplexes(req(`/complexes${qs}`, headers), undefined)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  // Martes 22/12/2026, 12:00 ART.
  vi.setSystemTime(new Date('2026-12-22T15:00:00Z'))
  vi.clearAllMocks()
  mocks.guard.mockResolvedValue(null)
  mocks.tenantRow.mockReturnValue(tenantRow())
  mocks.courtRows.mockReturnValue([courtRow])
  mocks.bookingRows.mockReturnValue([])
  mocks.rating.mockResolvedValue({ average: 4.5, count: 2 })
  mocks.cities.mockResolvedValue([{ city: 'Luján', province: 'Buenos Aires', count: 1 }])
  mocks.photos.mockResolvedValue({})
  mocks.slots.mockResolvedValue({})
  mocks.search.mockResolvedValue({
    results: [publicTenantCard({ id: ID, slug: 'el-potrero', name: 'El Potrero' })],
    total: 1,
  })
})
afterEach(() => vi.useRealTimers())

describe('límite, errores y caché de las lecturas públicas', () => {
  const calls = [
    ['complexes', () => search()],
    ['cities', () => getCities(req('/cities'), undefined)],
    ['ficha', () => complex()],
    ['availability', () => availability('2026-12-22')],
  ] as const

  it.each(calls)('%s: 429 sin tocar la base y sin caché', async (_n, call) => {
    mocks.guard.mockResolvedValue(new Response('{}', { status: 429 }))
    const res = await call()
    expect(res.status).toBe(429)
    expect(res.headers.get('Cache-Control')).toBe(NO_STORE)
    expect(mocks.guard).toHaveBeenCalledWith('mobileCatalog', expect.any(String))
    expect(mocks.search).not.toHaveBeenCalled()
    expect(mocks.cities).not.toHaveBeenCalled()
    expect(mocks.tenantRow).not.toHaveBeenCalled()
  })

  it('un fallo inesperado sale 500 sin caché', async () => {
    mocks.cities.mockRejectedValue(new Error('base caída'))
    const res = await getCities(req('/cities'), undefined)
    expect(res.status).toBe(500)
    expect(res.headers.get('Cache-Control')).toBe(NO_STORE)
  })

  it.each(calls)('%s: igual con y sin Authorization', async (_n, call) => {
    const plain = await (await call()).text()
    const auth = { authorization: 'Bearer aaa.bbb.ccc', cookie: 'sb=1' }
    const withAuth = await Promise.all([
      search('', auth),
      getCities(req('/cities', auth), undefined),
      complex(auth),
      availability('2026-12-22', auth),
    ])
    const texts = await Promise.all(withAuth.map((r) => r.text()))
    expect(texts).toContain(plain)
  })
})

describe('GET cities', () => {
  it('cumple el contrato, con caché larga', async () => {
    const res = await getCities(req('/cities'), undefined)
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(
      'public, s-maxage=300, stale-while-revalidate=600',
    )
    citiesResponseSchema.parse(await res.json())
  })
})

describe('GET complexes', () => {
  const body = async (res: Response) => searchComplexesResponseSchema.parse(await res.json()).data

  it('cumple el contrato y pide como /explorar', async () => {
    mocks.slots.mockResolvedValue({
      [ID]: { date: '2026-12-23', pills: [{ time: '18:00' }], more: 2 },
    })
    mocks.photos.mockResolvedValue({ [ID]: ['https://img.test/1.jpg'] })
    const res = await search('?day=2026-12-23&formats=5,99,x,7&lat=-34.5&lng=-59.1&q=%20potrero%20')
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(PUBLIC_30)
    const data = await body(res)
    expect(data.day).toEqual({ date: '2026-12-23', label: 'Mañana' })
    expect(data.complexes[0]!.freeSlots).toEqual({ times: ['18:00'], more: 2 })
    expect(data.complexes[0]!.photos).toEqual(['https://img.test/1.jpg'])
    expect(data.nextOffset).toBeNull()
    expect(mocks.search).toHaveBeenCalledWith(
      expect.objectContaining({
        q: 'potrero',
        formats: [5, 7],
        sort: 'distance',
        limit: 20,
        offset: 0,
      }),
    )
  })

  it('parámetros vacíos no vinieron; hoy por defecto; pagina de a 20', async () => {
    mocks.search.mockResolvedValue({ results: [], total: 45 })
    const data = await body(await search('?lat=&lng=&day=&offset=20'))
    expect(data.day).toEqual({ date: '2026-12-22', label: 'Hoy' })
    expect(data.nextOffset).toBe(40)
    const args = mocks.search.mock.calls[0]![0]
    expect(args.lat).toBeUndefined()
    expect(args.sort).toBe('name')
  })

  it.each([
    'day=2026-12-21',
    'day=2026-12-29',
    'day=2026-02-31',
    'day=hoy',
    'lat=200',
    'offset=-1',
    `q=${'a'.repeat(129)}`,
  ])('%s: 400 sin buscar', async (qs) => {
    const res = await search(`?${qs}`)
    expect(res.status).toBe(400)
    expect(res.headers.get('Cache-Control')).toBe(NO_STORE)
    expect(mocks.search).not.toHaveBeenCalled()
  })

  it('si los horarios fallan, freeSlots es null; sin lugar, times vacío', async () => {
    mocks.slots.mockRejectedValueOnce(new Error('pool caído'))
    mocks.photos.mockRejectedValueOnce(new Error('pool caído'))
    const failed = await body(await search())
    expect(failed.complexes[0]!.freeSlots).toBeNull()
    expect(failed.complexes[0]!.photos).toEqual([])
    expect((await body(await search())).complexes[0]!.freeSlots).toEqual({ times: [], more: 0 })
  })

  it('sin reserva online: freeSlots null y no se piden sus horarios', async () => {
    mocks.search.mockResolvedValue({
      results: [publicTenantCard({ id: ID, slug: 'a', name: 'A', allowOnlineBooking: false })],
      total: 1,
    })
    expect((await body(await search())).complexes[0]!.freeSlots).toBeNull()
    expect(mocks.slots).toHaveBeenCalledWith(expect.objectContaining({ tenantIds: [] }))
  })

  it('localidad sin complejos: los más cercanos, sin página siguiente', async () => {
    mocks.search.mockResolvedValueOnce({ results: [], total: 0 }).mockResolvedValueOnce({
      results: [publicTenantCard({ id: ID, slug: 'a', name: 'A', distanceKm: 12 })],
      total: 40,
    })
    const data = await body(await search('?city=Mercedes&lat=-34.65&lng=-59.43'))
    expect(data.nearby).toBe(true)
    expect(data.nextOffset).toBeNull()
    expect(data.complexes).toHaveLength(1)
  })

  it('precios ocultos: ningún monto', async () => {
    mocks.search.mockResolvedValue({
      results: [
        publicTenantCard({
          id: ID,
          slug: 'a',
          name: 'A',
          fromPriceCents: null,
          fromPricePerPlayerCents: null,
        }),
      ],
      total: 1,
    })
    const card = (await body(await search())).complexes[0]!
    expect(card.fromPriceCents).toBeNull()
    expect(card.fromPricePerPlayerCents).toBeNull()
  })
})

describe('GET complexes/[slug]', () => {
  const body = async (res: Response) => complexResponseSchema.parse(await res.json()).data.complex

  it('cumple el contrato', async () => {
    const res = await complex()
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(PUBLIC_30)
    const data = await body(res)
    expect(data.amenities).toEqual(['bar'])
    expect(data.hours[0]).toEqual({ day: 'Lunes', text: '18:00 a 02:00' })
    expect(data.hours[6]).toEqual({ day: 'Domingo', text: 'Cerrado' })
    expect(data.courts[0]!.fromPriceCents).toBe(PRICE)
    expect(data.booking.online).toBe(true)
    expect(data.booking.days).toHaveLength(7)
    expect(data.booking.days.slice(0, 3).map((d) => d.label)).toEqual([
      'Hoy',
      'Mañana',
      'Jue 24/12',
    ])
  })

  it('el dueño todavía no cargó su horario o sus precios: 404, no "cerrado" toda la semana', async () => {
    mocks.tenantRow.mockReturnValue(tenantRow({}, { pending_setup: ['hours', 'prices'] }))
    expect((await complex()).status).toBe(404)
  })

  it('precios ocultos: ningún monto', async () => {
    mocks.tenantRow.mockReturnValue(tenantRow({}, { hide_public_prices: true }))
    const res = await complex()
    const text = await res.clone().text()
    expect(text).not.toContain(String(PRICE))
    const data = await body(res)
    expect(data.booking.pricesHidden).toBe(true)
    expect(data.courts[0]!.fromPriceCents).toBeNull()
  })

  it('el WhatsApp sale como link con el 9 de celular, aunque solo haya teléfono', async () => {
    expect((await body(await complex())).whatsappUrl).toMatch(/^https:\/\/wa\.me\/549\d{10}$/)
  })

  it('canchas y puntaje fallan abierto', async () => {
    mocks.rating.mockRejectedValue(new Error('x'))
    mocks.courtRows.mockImplementation(() => {
      throw new Error('x')
    })
    const data = await body(await complex())
    expect(data.rating).toBeNull()
    expect(data.courts).toEqual([])
  })

  it.each([
    ['interruptor apagado', tenantRow({}, { allow_online_booking: false })],
    ['prueba vencida', tenantRow({ status: 'trial_expired' })],
  ])('%s: ficha sin reserva ni días, y sin horarios', async (_n, row) => {
    mocks.tenantRow.mockReturnValue(row)
    const data = await body(await complex())
    expect(data.booking.online).toBe(false)
    expect(data.booking.days).toEqual([])
    expect((await availability('2026-12-22')).status).toBe(404)
  })

  it.each([
    ['inexistente', undefined],
    ['suspendido', tenantRow({ status: 'suspended' })],
    ['borrador', tenantRow({ status: 'draft' })],
  ])('%s: 404 sin caché', async (_n, row) => {
    mocks.tenantRow.mockReturnValue(row)
    const res = await complex()
    expect(res.status).toBe(404)
    expect(res.headers.get('Cache-Control')).toBe(NO_STORE)
  })
})

describe('GET complexes/[slug]/availability', () => {
  const body = async (res: Response) => availabilityResponseSchema.parse(await res.json()).data
  const slotAt = (data: Awaited<ReturnType<typeof body>>, time: string) =>
    data.courts[0]!.slots.find((s) => s.time === time)!

  it('complejo que cierra de madrugada: instantes reales', async () => {
    const res = await availability('2026-12-22')
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(PUBLIC_30)
    const data = await body(res)
    expect(data.day).toEqual({ date: '2026-12-22', label: 'Hoy' })
    expect(slotAt(data, '23:00')).toMatchObject({
      endTime: '00:00',
      startsAt: '2026-12-23T02:00:00.000Z',
      endsAt: '2026-12-23T03:00:00.000Z',
      status: 'free',
      priceCents: PRICE,
      heldUntil: null,
    })
    expect(slotAt(data, '00:00')).toMatchObject({
      endTime: '01:00',
      startsAt: '2026-12-23T03:00:00.000Z',
      endsAt: '2026-12-23T04:00:00.000Z',
    })
  })

  it('no filtra el motivo de un turno ocupado', async () => {
    const taken = (timeStart: string, timeEnd: string, type: string) => ({
      courtId: COURT,
      timeStart,
      timeEnd,
      type,
      status: 'confirmed',
      createdAt: new Date(),
    })
    mocks.bookingRows.mockReturnValue([
      taken('18:00:00', '19:00:00', 'fixed'),
      taken('19:00:00', '20:00:00', 'block'),
      taken('20:00:00', '21:00:00', 'tournament'),
    ])
    const res = await availability('2026-12-22')
    expect(await res.clone().text()).not.toMatch(/fixed|block|tournament/)
    const data = await body(res)
    for (const time of ['18:00', '19:00', '20:00']) {
      expect(slotAt(data, time).status).toBe('occupied')
    }
  })

  it('precios ocultos: ningún monto', async () => {
    mocks.tenantRow.mockReturnValue(tenantRow({}, { hide_public_prices: true }))
    const data = await body(await availability('2026-12-22'))
    expect(data.courts[0]!.slots.every((s) => s.priceCents === null)).toBe(true)
  })

  it.each(['', 'ayer', '2026-12-21', '2026-12-29'])('date=%s: 400', async (date) => {
    const res = await availability(date)
    expect(res.status).toBe(400)
    expect(res.headers.get('Cache-Control')).toBe(NO_STORE)
  })

  it('complejo inexistente: 404', async () => {
    mocks.tenantRow.mockReturnValue(undefined)
    expect((await availability('2026-12-22')).status).toBe(404)
  })
})
