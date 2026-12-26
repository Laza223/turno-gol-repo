import { SLOT_DURATION_MINUTES } from '@/shared/constants'
import { artPartsAt } from '@/shared/dates/art'
import { effectiveCloseMins, normalizeRangeToOpenDay } from '@/shared/time/operating-day'
import { holdExpiresAtIso } from '@/lib/booking/hold'
import type { OpeningHours } from './tenant.types'

/**
 * Disponibilidad pública como lógica PURA: sin DB y sin leer el reloj (el
 * instante entra como `nowMs`). `public.service.ts` hace las queries y llama a
 * `buildDayAvailability` / `buildWeekAvailability`; la demo de venta en memoria
 * llama a las mismas funciones con datos de mentira, así muestra exactamente lo
 * que ve el jugador real.
 */

// ─── Tipos y helpers ──────────────────────────────────────────────────────────

/**
 * 'occupied' = reserva espontánea vendida · 'fixed' = turno fijo/abonado ·
 * 'blocked' = bloqueado por el admin o poseído por un torneo · 'past' = ya pasó.
 *
 * **'held' = otro jugador está pagando la seña AHORA** (decisión v2 D1). Antes
 * no existía: un `pending_payment` ajeno caía en el `else` final y salía
 * `'occupied'`, o sea **idéntico a vendido**. Viernes 20:30, el jugador B ve
 * "ocupada" y se va a otro complejo; seis minutos después el hold de A expira y
 * el slot vuelve a estar libre, pero B ya no está. Eso es inventario que se
 * pierde por una pantalla que no dice la verdad — lo contrario de lo que pide
 * D1 ("la ansiedad se responde con estados explícitos, no con inventario
 * congelado").
 *
 * Un slot `held` **no es pisable**: sigue ocupando el exclusion constraint.
 */
type SlotStatus = 'free' | 'occupied' | 'held' | 'fixed' | 'blocked' | 'past'

type PublicBookingType = 'spontaneous' | 'fixed' | 'block' | 'tournament'

export type Slot = {
  time: string
  duration: number
  status: SlotStatus
  price: number | null
  /**
   * Solo en `held`: instante ISO en que el hold deja de retener la cancha.
   *
   * Va **absoluto y no "segundos restantes"** a propósito. La respuesta de
   * `/api/public/availability` se cachea 30s en el CDN (`s-maxage=30`,
   * `stale-while-revalidate=60`): un relativo servido desde caché llega corrido
   * por hasta 90 segundos sobre una ventana de 360, y el jugador vuelve a
   * confiar en un margen que no existe — el mismo modo de falla de caza-bugs
   * #12. Un instante absoluto sale bien de la caché siempre.
   */
  heldUntil?: string
}

/**
 * Lo único que el jugador puede saber de un turno: si lo puede comprar o no.
 * El MOTIVO (bloqueo, turno fijo, torneo) es información interna del complejo:
 * no viaja al browser, ni siquiera en el JSON.
 *
 * EXCEPCIÓN pendiente de decisión del dueño (fix parcial de coherencia,
 * grupo 1.2): `'held'` (otro jugador señando AHORA) todavía viaja tal cual,
 * con su `heldUntil`. Sacarlo revertiría el fix de inventario de B15
 * (ver comentario de `SlotStatus` arriba) y esa decisión de negocio no está
 * tomada — así que por ahora la fuga que sí se cierra es solo `fixed`/`blocked`.
 */
export type PublicSlotStatus = 'free' | 'occupied' | 'held' | 'past'
type PublicSlot = {
  time: string
  duration: number
  status: PublicSlotStatus
  price: number | null
  /** Solo en `held`: ver comentario de `Slot.heldUntil`. */
  heldUntil?: string
}
// Un turno libre sin precio no se ofrece: reservarlo revienta con
// PriceUnavailableError, así que el portal y el bot lo mostrarían para después
// fallar (caso real, 2026-10-24: domingo abierto sin tarifa cargada). El precio
// se mira acá, antes de ocultarlo, porque `hidePrices` lo borra después.
export function publicStatus(s: Slot): PublicSlotStatus {
  if (s.status === 'free') return s.price === null ? 'occupied' : 'free'
  return s.status === 'past' || s.status === 'held' ? s.status : 'occupied'
}

export function toPublicSlots(slots: Slot[], hidePrices: boolean): PublicSlot[] {
  return slots.map((s) => ({
    time: s.time,
    duration: s.duration,
    status: publicStatus(s),
    price: hidePrices ? null : s.price,
    ...(s.status === 'held' && s.heldUntil ? { heldUntil: s.heldUntil } : {}),
  }))
}

type PublicCourt = {
  id: string
  name: string
  surfaceType: string
  isCovered: boolean
  hasLighting: boolean
  /** `courts.format`: jugadores por lado (Fútbol 5, 7…). Va en la fila de cancha y en el pedido. */
  format: number
  slots: PublicSlot[]
}

export type AvailabilityResponse = {
  date: string
  courts: PublicCourt[]
}

// ─── Internal types ───────────────────────────────────────────────────────────

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

type PricingRule = {
  days: string[]
  from: string
  to: string
  price: number
}

export type CourtPricingData = { rules: PricingRule[] }

type BookingRange = {
  courtId: string
  timeStartMins: number
  timeEndMins: number
  type: PublicBookingType
  /** `pending_payment` = hold vivo. El resto de los estados ya vienen filtrados. */
  status?: string
  /** Ancla del vencimiento del hold (`created_at`); solo importa si es un hold. */
  createdAt?: Date | string
}

export type GenerateSlotsParams = {
  courtId: string
  pricing: CourtPricingData
  dayKey: string
  openHhmm: string
  closeHhmm: string
  closedDay: boolean
  // Día operativo: cierre post-medianoche → slots 00:00, 01:00… al final.
  closesNextDay?: boolean
  courtBookings: BookingRange[]
  durationMins: number
  date: string // YYYY-MM-DD
  nowDateStr: string // YYYY-MM-DD in ART
  nowMins: number // minutes from midnight in ART
  /** Anticipación mínima para reservar (`bookingMinAdvanceHours` × 60). Default 0. */
  minLeadMins?: number
}

/** Días enteros de `from` a `to` (ambos 'YYYY-MM-DD'). */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

function timeToMins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m ?? 0)
}

function minsToTime(mins: number): string {
  const h = Math.floor(mins / 60) % 24
  const m = mins % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function getPriceForSlot(
  rules: PricingRule[],
  dayKey: string,
  slotTime: string,
): number | null {
  const slotMins = timeToMins(slotTime)
  for (const rule of rules) {
    if (!rule.days.includes(dayKey)) continue
    const from = timeToMins(rule.from)
    // caza-bugs #11: '00:00' de cierre significa medianoche (fin del día), no
    // el minuto 0 — mismo tratamiento que court.service.ts/pricing-grid.ts.
    // Sin esto, ninguna franja que cierre a medianoche matcheaba NUNCA
    // (slotMins < 0 es imposible) y esos slots quedaban con precio null.
    const to = rule.to === '00:00' ? 24 * 60 : timeToMins(rule.to)
    if (slotMins >= from && slotMins < to) {
      return rule.price ?? null
    }
  }
  return null
}

export function generateSlots(p: GenerateSlotsParams): Slot[] {
  if (p.closedDay) return []

  const closesNextDay = p.closesNextDay ?? false
  const openMins = timeToMins(p.openHhmm)
  // Día operativo: "00:00" = medianoche (24:00); con closesNextDay un cierre
  // post-medianoche corre a 25:00/26:00 y las madrugadas quedan al final.
  const closeMins = effectiveCloseMins(p.openHhmm, p.closeHhmm, closesNextDay)
  // Reservas de madrugada (00:00, 01:00) se guardan con hora de pared chica;
  // las llevamos al eje continuo (≥1440) para que solapen con sus slots.
  const courtBookings = p.courtBookings.map((b) => {
    const n = normalizeRangeToOpenDay(b.timeStartMins, b.timeEndMins, openMins, closesNextDay)
    return { ...b, timeStartMins: n.startMins, timeEndMins: n.endMins }
  })

  const lastStart = closeMins - p.durationMins
  const isPastDate = p.date < p.nowDateStr
  // Todo en minutos desde la medianoche de HOY: un slot de mañana suma 1440. Así
  // la anticipación mínima cruza la medianoche (22:30 + 3 h tapa el 00:00 y el
  // 01:00 del día siguiente) y lead 0 deja el corte exacto de siempre en `start < nowMins`.
  const dayOffsetMins = isPastDate ? 0 : daysBetween(p.nowDateStr, p.date) * 24 * 60
  const cutoffMins = p.nowMins + (p.minLeadMins ?? 0)

  const slots: Slot[] = []
  for (let start = openMins; start <= lastStart; start += p.durationMins) {
    const slotEnd = start + p.durationMins
    const timeStr = minsToTime(start)

    let status: SlotStatus
    let heldUntil: string | undefined
    // start está en el eje continuo: un slot de madrugada (start ≥ 1440) supera
    // a nowMins de hoy, así que NO se marca pasado aunque su hora de pared ya
    // pasó (ocurre físicamente mañana, mismo día operativo).
    if (isPastDate || dayOffsetMins + start < cutoffMins) {
      status = 'past'
    } else {
      const overlapping = courtBookings.find(
        (b) => b.courtId === p.courtId && start < b.timeEndMins && slotEnd > b.timeStartMins,
      )
      if (!overlapping) status = 'free'
      // El torneo posee la hora: para el jugador no es reservable, igual que un
      // bloqueo del admin. Explícito y no por el else, que daría 'occupied'.
      else if (overlapping.type === 'block' || overlapping.type === 'tournament') status = 'blocked'
      else if (overlapping.type === 'fixed') status = 'fixed'
      // Alguien está pagando la seña AHORA (D1). Antes esto caía en el else y
      // salía 'occupied' — indistinguible de vendido, que es el agujero que
      // quema inventario. No se compara contra el reloj acá: si el hold ya
      // venció y el worker todavía no lo barrió, la fila SIGUE bloqueando el
      // exclusion constraint, así que decir "libre" sería la misma mentira al
      // revés. Se manda el instante y el cliente dice "se está liberando".
      else if (overlapping.status === 'pending_payment' && overlapping.createdAt) {
        status = 'held'
        heldUntil = holdExpiresAtIso(overlapping.createdAt)
      } else status = 'occupied'
    }

    const price = getPriceForSlot(p.pricing.rules, p.dayKey, timeStr)
    slots.push({
      time: timeStr,
      duration: p.durationMins,
      status,
      price,
      ...(heldUntil && { heldUntil }),
    })
  }
  return slots
}

type WeeklyDay = { date: string; courts: PublicCourt[] }
export type WeeklyAvailabilityResponse = { startDate: string; days: WeeklyDay[] }

function addDaysStr(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1))
  dt.setUTCDate(dt.getUTCDate() + n)
  return dt.toISOString().slice(0, 10)
}

// ─── Armado del día y de la semana ───────────────────────────────────────────

/** Lo único del complejo que hace falta para armar la disponibilidad. `PublicTenant` lo cumple. */
export type AvailabilityTenant = {
  openingHours: OpeningHours
  closedDates: string[]
  closesNextDay: boolean
  bookingMinAdvanceHours: number
  bookingAdvanceDays: number
  hidePrices: boolean
}

/** Cancha online tal como sale de `courts` (el precio es el JSONB crudo). */
export type AvailabilityCourtRow = {
  id: string
  name: string
  surfaceType: string
  isCovered: boolean
  hasLighting: boolean
  format: number
  pricing: unknown
}

/**
 * Reserva viva del día (ya sin canceladas ni vencidas). `createdAt` llega como
 * Date por el query builder y como string por `tx.execute`: `holdExpiresAtIso`
 * acepta las dos.
 */
export type AvailabilityBookingRow = {
  courtId: string
  timeStart: string
  timeEnd: string
  type: PublicBookingType
  status: string
  createdAt: Date | string
}

/** Fila de reserva de la semana: la de un día más su `date` ('YYYY-MM-DD…'). */
export type AvailabilityWeekBookingRow = AvailabilityBookingRow & { date: string }

/** Hoy en ART como día + minutos desde la medianoche, a partir de un instante. */
function artNowAt(nowMs: number): { nowDateStr: string; nowMins: number } {
  const { date, time } = artPartsAt(nowMs)
  return { nowDateStr: date, nowMins: timeToMins(time) }
}

function toBookingRange(b: AvailabilityBookingRow): BookingRange {
  const endMins = timeToMins(b.timeEnd.slice(0, 5))
  return {
    courtId: b.courtId,
    timeStartMins: timeToMins(b.timeStart.slice(0, 5)),
    timeEndMins: endMins === 0 ? 24 * 60 : endMins,
    type: b.type,
    status: b.status,
    createdAt: b.createdAt,
  }
}

function buildCourtsForDay(args: {
  tenant: AvailabilityTenant
  courts: AvailabilityCourtRow[]
  courtBookings: BookingRange[]
  dateStr: string
  nowDateStr: string
  nowMins: number
  hidePrices: boolean
}): PublicCourt[] {
  const { tenant, dateStr } = args
  const [y, mo, d] = dateStr.split('-').map(Number)
  const targetUtc = new Date(Date.UTC(y!, (mo ?? 1) - 1, d ?? 1))
  const dayKey = DAY_KEYS[targetUtc.getUTCDay()]!
  const dayHours = tenant.openingHours[dayKey as keyof OpeningHours]
  const closedDay = dayHours?.closed === true || tenant.closedDates.includes(dateStr)

  return args.courts.map((court) => ({
    id: court.id,
    name: court.name,
    surfaceType: court.surfaceType,
    isCovered: court.isCovered,
    hasLighting: court.hasLighting,
    format: court.format,
    slots: toPublicSlots(
      generateSlots({
        courtId: court.id,
        pricing: court.pricing as CourtPricingData,
        dayKey,
        openHhmm: dayHours?.open ?? '08:00',
        closeHhmm: dayHours?.close ?? '23:00',
        closedDay,
        closesNextDay: tenant.closesNextDay,
        courtBookings: args.courtBookings,
        durationMins: SLOT_DURATION_MINUTES,
        date: dateStr,
        nowDateStr: args.nowDateStr,
        nowMins: args.nowMins,
        minLeadMins: tenant.bookingMinAdvanceHours * 60,
      }),
      args.hidePrices,
    ),
  }))
}

/**
 * Disponibilidad pública de UN día. `hidePrices` por defecto es el del complejo;
 * el checkout pasa `false` para ver el precio real (ver `getPublicAvailability`).
 */
export function buildDayAvailability(args: {
  tenant: AvailabilityTenant
  courts: AvailabilityCourtRow[]
  bookings: AvailabilityBookingRow[]
  date: string // YYYY-MM-DD
  nowMs: number
  hidePrices?: boolean
}): AvailabilityResponse {
  const { nowDateStr, nowMins } = artNowAt(args.nowMs)
  return {
    date: args.date,
    courts: buildCourtsForDay({
      tenant: args.tenant,
      courts: args.courts,
      courtBookings: args.bookings.map(toBookingRange),
      dateStr: args.date,
      nowDateStr,
      nowMins,
      hidePrices: args.hidePrices ?? args.tenant.hidePrices,
    }),
  }
}

/**
 * Las fechas de la semana que arranca en `startDate` que se pueden reservar: la
 * ruta valida `start`, pero los 6 días que le siguen pueden caer más allá de
 * `hoy + bookingAdvanceDays`. Vacío si ninguna entra.
 */
export function bookableWeekDates(
  tenant: Pick<AvailabilityTenant, 'bookingAdvanceDays'>,
  startDate: string,
  nowMs: number,
): string[] {
  const { nowDateStr } = artNowAt(nowMs)
  const lastBookable = addDaysStr(nowDateStr, tenant.bookingAdvanceDays)
  return Array.from({ length: 7 }, (_, i) => addDaysStr(startDate, i)).filter(
    (d) => d <= lastBookable,
  )
}

/** Agrupa las reservas de la semana por día ('YYYY-MM-DD'), listas para `buildWeekAvailability`. */
export function groupBookingsByDate(
  rows: Iterable<AvailabilityWeekBookingRow>,
): Map<string, BookingRange[]> {
  const bookingsByDate = new Map<string, BookingRange[]>()
  for (const r of rows) {
    const key = r.date.slice(0, 10)
    const list = bookingsByDate.get(key) ?? []
    list.push(toBookingRange(r))
    bookingsByDate.set(key, list)
  }
  return bookingsByDate
}

/** Disponibilidad pública de la semana (solo la ventana reservable). Precios según el complejo. */
export function buildWeekAvailability(args: {
  tenant: AvailabilityTenant
  courts: AvailabilityCourtRow[]
  /** Salida de `groupBookingsByDate`. */
  bookingsByDate: ReadonlyMap<string, BookingRange[]>
  startDate: string
  nowMs: number
}): WeeklyAvailabilityResponse {
  const dates = bookableWeekDates(args.tenant, args.startDate, args.nowMs)
  if (dates.length === 0) return { startDate: args.startDate, days: [] }
  const { nowDateStr, nowMins } = artNowAt(args.nowMs)

  const days: WeeklyDay[] = dates.map((dateStr) => ({
    date: dateStr,
    courts: buildCourtsForDay({
      tenant: args.tenant,
      courts: args.courts,
      courtBookings: args.bookingsByDate.get(dateStr) ?? [],
      dateStr,
      nowDateStr,
      nowMins,
      hidePrices: args.tenant.hidePrices,
    }),
  }))
  return { startDate: args.startDate, days }
}
