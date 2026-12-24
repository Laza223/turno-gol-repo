import { priceForDateSlot } from '@/lib/booking/pricing'
import type { CanteenProductRow } from '@/modules/canteen/canteen.types'
import type { CourtPricingData, CourtRow } from '@/modules/courts/court.types'
import type { PublicTenant } from '@/modules/tenants/public.service'
import type { OpeningHours } from '@/modules/tenants/tenant.types'
import { DEFAULT_CANCELLATION_HOURS_BEFORE } from '@/shared/constants'
import { endLabelFromMins, hasOperableDay, startLabelFromMins } from '@/shared/time/operating-day'
import { nextId } from './demo-ids'
import { dayWindow, nowOperatingMins, physicalMs } from './demo-time'
import type { DemoBooking, DemoCashFlow, DemoConfig, DemoState, DemoTab } from './demo.types'

/**
 * Estado inicial de la demo: el complejo del borrador y una "noche de ejemplo"
 * armada alrededor de la hora real, para que se vea con vida:
 * - un turno que terminó hace rato y quedó sin cobrar (sale en rojo),
 * - uno que terminó y se cobró completo,
 * - uno que se está jugando, con el Equipo 1 ya pagado y un consumo anotado,
 * - dos que vienen (uno sacado online por un jugador),
 * - una venta de buffet.
 * Nombres ficticios; ningún dato de una persona real. Si al borrador le falta algo
 * (canchas, precios, horario), se completa con valores de ejemplo y queda marcado
 * en `examples` para que la pantalla lo diga.
 */

const DEMO_TENANT_ID = 'd0000000-0000-4000-8000-000000000000'
const EXAMPLE_HOURS = { open: '08:00', close: '00:00' }
/** Precio de ejemplo por formato: $8.000 por jugador del equipo (F5 = $40.000). */
const EXAMPLE_PRICE_PER_FORMAT_CENTS = 800_000

function exampleHours(): OpeningHours {
  return {
    mon: { ...EXAMPLE_HOURS },
    tue: { ...EXAMPLE_HOURS },
    wed: { ...EXAMPLE_HOURS },
    thu: { ...EXAMPLE_HOURS },
    fri: { ...EXAMPLE_HOURS },
    sat: { ...EXAMPLE_HOURS },
    sun: { ...EXAMPLE_HOURS },
  }
}

function examplePricing(format: number): CourtPricingData {
  const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
  return {
    rules: [{ days, from: '00:00', to: '00:00', price: format * EXAMPLE_PRICE_PER_FORMAT_CENTS }],
  }
}

const EXAMPLE_PRODUCTS: Array<Pick<CanteenProductRow, 'name' | 'price' | 'stock' | 'category'>> = [
  { name: 'Agua 500 ml', price: 150_000, stock: 24, category: 'Bebidas' },
  { name: 'Gaseosa 500 ml', price: 250_000, stock: 24, category: 'Bebidas' },
  { name: 'Bebida deportiva', price: 300_000, stock: 18, category: 'Bebidas' },
  { name: 'Cerveza lata', price: 300_000, stock: 30, category: 'Bebidas' },
  { name: 'Alfajor', price: 120_000, stock: null, category: 'Kiosco' },
]

export function buildDemoState(config: DemoConfig, nowMs: number): DemoState {
  const now = new Date(nowMs)
  const hoursMissing =
    config.openingHours === null || !hasOperableDay(config.openingHours, config.closesNextDay)
  const openingHours = hoursMissing ? exampleHours() : config.openingHours!
  const closesNextDay = hoursMissing ? false : config.closesNextDay

  const tenant: PublicTenant = {
    id: DEMO_TENANT_ID,
    slug: config.slug,
    name: config.name,
    description: null,
    logoUrl: null,
    coverUrl: null,
    address: config.address,
    city: config.city,
    province: config.province,
    phone: '',
    whatsapp: null,
    openingHours,
    closedDates: [],
    closesNextDay,
    status: 'trialing',
    marketplaceVisible: true,
    canceledPeriodEnd: null,
    timezone: 'America/Argentina/Buenos_Aires',
    allowOnlineBooking: true,
    requiresDeposit: false,
    depositPercentage: 30,
    hidePrices: false,
    acceptsCash: true,
    acceptsTransfer: true,
    cancellationHoursBefore: DEFAULT_CANCELLATION_HOURS_BEFORE,
    bookingAdvanceDays: 6,
    bookingMinAdvanceHours: 0,
    amenities: {},
    latitude: null,
    longitude: null,
  }

  const sourceCourts =
    config.courts.length > 0
      ? config.courts
      : [
          {
            id: 'd0000000-0000-4000-8000-0000000000c1',
            name: 'Cancha 1',
            format: 5,
            pricing: null,
          },
          {
            id: 'd0000000-0000-4000-8000-0000000000c2',
            name: 'Cancha 2',
            format: 5,
            pricing: null,
          },
        ]
  let pricesMissing = false
  const courts: CourtRow[] = sourceCourts.map((c) => {
    const hasPrices = (c.pricing?.rules.length ?? 0) > 0
    if (!hasPrices) pricesMissing = true
    return {
      id: c.id,
      tenantId: DEMO_TENANT_ID,
      name: c.name,
      description: null,
      surfaceType: 'synthetic_grass',
      isCovered: false,
      hasLighting: true,
      format: c.format,
      capacity: c.format * 2,
      photos: [],
      status: 'online',
      pricing: hasPrices ? c.pricing! : examplePricing(c.format),
      createdAt: now,
      updatedAt: now,
    }
  })

  let state: DemoState = {
    tenant,
    courts,
    bookings: [],
    cashFlows: [],
    products: [],
    tabs: [],
    examples: { courts: config.courts.length === 0, prices: pricesMissing, hours: hoursMissing },
    seq: 0,
  }

  if (config.canteenEnabled) {
    const products: CanteenProductRow[] = []
    EXAMPLE_PRODUCTS.forEach((p, i) => {
      let id: string
      ;[id, state] = nextId(state)
      products.push({
        id,
        tenantId: DEMO_TENANT_ID,
        ...p,
        cost: null,
        minStock: null,
        isActive: true,
        sortOrder: i,
        createdAt: now,
        updatedAt: now,
      })
    })
    state = { ...state, products }
  }

  return withSampleNight(state, nowMs)
}

/** Turnos y movimientos de ejemplo de hoy, alrededor del horario en curso. */
function withSampleNight(initial: DemoState, nowMs: number): DemoState {
  let state = initial
  const { date, mins } = nowOperatingMins(state.tenant, nowMs)
  const window = dayWindow(state.tenant, date)
  // Hace falta lugar para dos turnos antes del actual y el actual.
  if (!window || window.closeMins - window.openMins < 3 * 60) return state

  // El turno "en juego" es el de la hora real; antes de abrir, el tercero del día.
  const current = window.openMins + Math.floor((mins - window.openMins) / 60) * 60
  const s0 = Math.min(Math.max(current, window.openMins + 120), window.closeMins - 60)
  const fits = (m: number) => m >= window.openMins && m + 60 <= window.closeMins
  const c0 = state.courts[0]!
  const c1 = state.courts[1] ?? c0

  const bookings: DemoBooking[] = []
  const cashFlows: DemoCashFlow[] = []
  const tabs: DemoTab[] = []

  const add = (
    courtId: string,
    startMins: number,
    guestName: string,
    byStaff = true,
  ): DemoBooking | null => {
    // Con una sola cancha, dos turnos de ejemplo pueden caer en la misma hora.
    if (!fits(startMins)) return null
    const startLabel = startLabelFromMins(startMins)
    if (bookings.some((b) => b.courtId === courtId && b.timeStart === startLabel)) return null
    const court = state.courts.find((c) => c.id === courtId)!
    const timeStart = startLabelFromMins(startMins)
    const timeEnd = endLabelFromMins(startMins + 60)
    const range = physicalMs(state.tenant, date, timeStart, timeEnd)
    const rule = court.pricing.rules[0]
    const created = Math.min(range.startsAtMs - 3 * 60 * 60 * 1000, nowMs)
    // Un turno terminado hace más de media hora ya lo cerró el barrido (cron `auto-complete-bookings`).
    const status = range.endsAtMs <= nowMs - 30 * 60 * 1000 ? 'completed' : 'confirmed'
    let id: string
    ;[id, state] = nextId(state)
    const booking: DemoBooking = {
      id,
      courtId,
      date,
      timeStart,
      timeEnd,
      type: 'spontaneous',
      status,
      priceSnapshot: priceForDateSlot(court.pricing, date, timeStart) ?? rule?.price ?? 0,
      depositAmount: 0,
      depositStatus: 'not_required',
      guestName,
      createdByStaff: byStaff,
      createdAtMs: created,
      updatedAtMs: status === 'completed' ? range.endsAtMs + 30 * 60 * 1000 : created,
      ...range,
    }
    bookings.push(booking)
    return booking
  }

  const charge = (b: DemoBooking, amount: number, team: 1 | 2 | null, atMs: number) => {
    let id: string
    ;[id, state] = nextId(state)
    cashFlows.push({
      id,
      type: 'income',
      category: 'booking',
      amount,
      method: 'cash',
      description: 'Cobro de turno',
      bookingId: b.id,
      bookingTeam: team,
      occurredAtMs: Math.min(atMs, nowMs),
      clientIdempotencyKey: null,
    })
  }

  add(c0.id, s0 - 120, 'Los del martes')
  const paid = add(c1.id, s0 - 60, 'Equipo de Nico')
  if (paid) charge(paid, paid.priceSnapshot, null, paid.endsAtMs)
  const playing = add(c0.id, s0, 'La Banda del Sur')!
  charge(playing, Math.floor(playing.priceSnapshot / 2), 1, playing.startsAtMs)
  // Los que vienen: si no entran antes del cierre, se corren a la hora siguiente o a la actual.
  add(c1.id, fits(s0 + 60) ? s0 + 60 : s0, 'Mati (reservó online)', false)
  add(c0.id, fits(s0 + 120) ? s0 + 120 : s0 + 60, 'Los Pibes de Fútbol 5')

  const drink = state.products.find((p) => p.name === 'Bebida deportiva')
  if (drink) {
    let id: string
    ;[id, state] = nextId(state)
    tabs.push({
      id,
      debtorName: `Consumo de turno · ${c0.name} · ${playing.timeStart}`,
      bookingId: playing.id,
      totalAmount: drink.price * 2,
      items: [{ productId: drink.id, name: drink.name, qty: 2 }],
      status: 'open',
      clientIdempotencyKey: `seed-${id}`,
      createdAtMs: Math.min(playing.startsAtMs + 10 * 60 * 1000, nowMs),
    })
  }
  const water = state.products.find((p) => p.name === 'Agua 500 ml')
  if (water) {
    let id: string
    ;[id, state] = nextId(state)
    cashFlows.push({
      id,
      type: 'income',
      category: 'product_sale',
      amount: water.price * 2,
      method: 'cash',
      description: `Cantina: ${water.name} x2`,
      bookingId: null,
      bookingTeam: null,
      occurredAtMs: nowMs - 40 * 60 * 1000,
      clientIdempotencyKey: null,
      items: [{ productId: water.id, qty: 2 }],
    })
  }

  // El stock refleja lo que ya salió.
  const sold = new Map<string, number>()
  for (const t of tabs)
    for (const i of t.items) sold.set(i.productId, (sold.get(i.productId) ?? 0) + i.qty)
  for (const cf of cashFlows)
    for (const i of cf.items ?? []) sold.set(i.productId, (sold.get(i.productId) ?? 0) + i.qty)
  const products = state.products.map((p) =>
    typeof p.stock === 'number' && sold.has(p.id) ? { ...p, stock: p.stock - sold.get(p.id)! } : p,
  )

  return { ...state, bookings, cashFlows, tabs, products }
}
