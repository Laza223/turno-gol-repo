import type { BoardBooking } from '@/lib/dashboard/today-board'
import type { BookingRow } from '@/modules/bookings/booking.types'
import {
  depositCashFlowDescription,
  summarizeBookingCharges,
} from '@/modules/bookings/booking-balance'
import type { BookingConsumo, CanteenProductRow } from '@/modules/canteen/canteen.types'
import type { CashFlowListRow, DaySummary } from '@/modules/cashflow/cashflow.types'
import { summarizeDayRows, type DaySummaryRow } from '@/modules/cashflow/day-summary'
import {
  buildDayAvailability,
  buildWeekAvailability,
  groupBookingsByDate,
  type AvailabilityBookingRow,
  type AvailabilityResponse,
  type WeeklyAvailabilityResponse,
} from '@/modules/tenants/public-availability'
import { cashDayOf, operatingToday } from './demo-time'
import type { DemoBooking, DemoState } from './demo.types'

/**
 * Lo que ve cada pantalla, derivado del estado con las MISMAS funciones puras que
 * usa el producto (disponibilidad, saldo, resumen del día). Nada se guarda
 * derivado: se recalcula, así no hay dos fuentes que puedan discrepar.
 */

/** Estados que ya no ocupan la grilla ni la cancha. */
const GONE = new Set(['canceled_refunded', 'canceled_no_refund', 'expired'])

/** Quien carga turnos en la demo (el `created_by_staff` de las filas del staff). */
export const DEMO_STAFF_ID = 'd0000000-0000-4000-8000-ffffffffffff'

/** Cobros de mostrador del turno: sin el reflejo de la seña, como `sumBookingChargesByBooking`. */
function chargesOf(state: DemoState, bookingId: string) {
  const deposit = depositCashFlowDescription(bookingId)
  const flows = state.cashFlows.filter(
    (cf) =>
      cf.bookingId === bookingId &&
      cf.category === 'booking' &&
      cf.type === 'income' &&
      cf.description !== deposit,
  )
  const team = (n: 1 | 2) =>
    flows.filter((cf) => cf.bookingTeam === n).reduce((sum, cf) => sum + cf.amount, 0)
  return {
    total: flows.reduce((sum, cf) => sum + cf.amount, 0),
    team1: team(1),
    team2: team(2),
  }
}

/** Un turno como lo pinta la grilla, con el saldo de `summarizeBookingCharges`. */
function toGridBooking(state: DemoState, b: DemoBooking): BoardBooking {
  const charges = chargesOf(state, b.id)
  const balance = summarizeBookingCharges({
    priceSnapshot: b.priceSnapshot,
    depositAmount: b.depositAmount,
    depositStatus: b.depositStatus,
    chargesTotal: charges.total,
    writtenOff: 0,
  })
  return {
    id: b.id,
    courtId: b.courtId,
    date: b.date,
    timeStart: b.timeStart,
    timeEnd: b.timeEnd,
    status: b.status,
    type: b.type,
    guestName: b.guestName,
    playerFirstName: null,
    playerLastName: null,
    priceSnapshot: b.priceSnapshot,
    paymentMethod: null,
    depositStatus: b.depositStatus,
    depositAmount: b.depositAmount,
    createdAt: new Date(b.createdAtMs).toISOString(),
    totalPaid: balance.totalPaid,
    pending: balance.pending,
    writtenOff: 0,
    // Como `listDayGridBookings`: 0 cuando no hay cobros por equipo.
    team1Paid: charges.team1,
    team2Paid: charges.team2,
    startsAtMs: b.startsAtMs,
    endsAtMs: b.endsAtMs,
  }
}

/** Turnos vivos de un día operativo, ordenados por cancha y hora. */
export function gridBookings(state: DemoState, date: string): BoardBooking[] {
  return state.bookings
    .filter((b) => b.date === date && !GONE.has(b.status))
    .sort((a, b) => a.startsAtMs - b.startsAtMs)
    .map((b) => toGridBooking(state, b))
}

/** Los turnos de "Hoy": los del día operativo en curso. */
export function todayBookings(state: DemoState, nowMs: number): BoardBooking[] {
  return gridBookings(state, operatingToday(state.tenant, nowMs))
}

/** La fila de `bookings` que esperan los callbacks de alta (`onSuccess(booking)`). */
export function toBookingRow(state: DemoState, b: DemoBooking): BookingRow {
  return {
    id: b.id,
    tenantId: state.tenant.id,
    courtId: b.courtId,
    playerId: null,
    abonadoId: null,
    settlementId: null,
    tournamentId: null,
    createdByStaff: b.createdByStaff ? DEMO_STAFF_ID : null,
    date: new Date(`${b.date}T00:00:00Z`),
    startsAt: new Date(b.startsAtMs),
    timeStart: b.timeStart,
    timeEnd: b.timeEnd,
    type: b.type,
    status: b.status,
    priceSnapshot: b.priceSnapshot,
    depositAmount: b.depositAmount,
    depositStatus: b.depositStatus,
    paymentMethod: null,
    paymentId: null,
    notesInternal: null,
    notesPlayer: null,
    guestName: b.guestName,
    guestPhone: null,
    canceledReason: null,
    canceledBy: null,
    canceledAt: null,
    completedByStaff: null,
    createdAt: new Date(b.createdAtMs),
    updatedAt: new Date(b.updatedAtMs),
  }
}

// ─── Portal del jugador ──────────────────────────────────────────────────────

function availabilityRows(state: DemoState): Array<AvailabilityBookingRow & { date: string }> {
  return state.bookings
    .filter((b) => !GONE.has(b.status))
    .map((b) => ({
      courtId: b.courtId,
      date: b.date,
      timeStart: b.timeStart,
      timeEnd: b.timeEnd,
      type: b.type,
      status: b.status,
      createdAt: new Date(b.createdAtMs),
    }))
}

function onlineCourts(state: DemoState) {
  return state.courts
    .filter((c) => c.status === 'online')
    .map((c) => ({
      id: c.id,
      name: c.name,
      surfaceType: c.surfaceType,
      isCovered: c.isCovered,
      hasLighting: c.hasLighting,
      format: c.format,
      pricing: c.pricing,
    }))
}

/** Disponibilidad de un día, la misma función que la API pública (`buildDayAvailability`). */
export function dayAvailability(
  state: DemoState,
  date: string,
  nowMs: number,
  opts: { hidePrices?: boolean } = {},
): AvailabilityResponse {
  return buildDayAvailability({
    tenant: state.tenant,
    courts: onlineCourts(state),
    bookings: availabilityRows(state).filter((r) => r.date === date),
    date,
    nowMs,
    ...(opts.hidePrices !== undefined ? { hidePrices: opts.hidePrices } : {}),
  })
}

export function weekAvailability(
  state: DemoState,
  startDate: string,
  nowMs: number,
): WeeklyAvailabilityResponse {
  return buildWeekAvailability({
    tenant: state.tenant,
    courts: onlineCourts(state),
    bookingsByDate: groupBookingsByDate(availabilityRows(state)),
    startDate,
    nowMs,
  })
}

// ─── Caja y buffet ───────────────────────────────────────────────────────────

/** Resumen del día de caja con `summarizeDayRows`, el mismo de `getDaySummary`. */
export function daySummary(state: DemoState, date: string): DaySummary {
  const totals = new Map<string, DaySummaryRow>()
  for (const cf of state.cashFlows) {
    if (cashDayOf(state.tenant, cf.occurredAtMs) !== date) continue
    const key = `${cf.type}|${cf.category}|${cf.method}`
    const row = totals.get(key) ?? {
      type: cf.type,
      category: cf.category,
      method: cf.method,
      total: 0,
    }
    row.total += cf.amount
    totals.set(key, row)
  }
  return summarizeDayRows(date, totals.values())
}

/**
 * Los movimientos de un día de caja como los lista `getCashFlows`: lo último
 * primero, con el nombre del turno como contraparte.
 */
export function cashFlowList(state: DemoState, date: string): CashFlowListRow[] {
  return state.cashFlows
    .filter((cf) => cashDayOf(state.tenant, cf.occurredAtMs) === date)
    .sort((a, b) => b.occurredAtMs - a.occurredAtMs)
    .map((cf) => ({
      id: cf.id,
      tenantId: state.tenant.id,
      type: cf.type,
      category: cf.category,
      amount: cf.amount,
      method: cf.method,
      description: cf.description,
      bookingId: cf.bookingId,
      settlementId: null,
      tournamentTeamId: null,
      bookingTeam: cf.bookingTeam,
      // La demo no cuenta jugadores ni anula cobros (la × de la Caja Rápida no se ofrece).
      bookingPlayerCount: null,
      reversesCashFlowId: null,
      voidedAt: null,
      registeredBy: DEMO_STAFF_ID,
      occurredAt: new Date(cf.occurredAtMs),
      createdAt: new Date(cf.occurredAtMs),
      counterpartName: cf.bookingId
        ? (state.bookings.find((b) => b.id === cf.bookingId)?.guestName ?? null)
        : null,
    }))
}

/** Catálogo a la venta, en el orden del dueño. */
export function catalog(state: DemoState): CanteenProductRow[] {
  return state.products.filter((p) => p.isActive).sort((a, b) => a.sortOrder - b.sortOrder)
}

/** Lo que más salió (ventas y fiados), para los accesos rápidos de Vender. */
export function topProductIds(state: DemoState, limit = 4): string[] {
  const qty = new Map<string, number>()
  for (const tab of state.tabs) {
    if (tab.status === 'canceled') continue
    for (const item of tab.items) qty.set(item.productId, (qty.get(item.productId) ?? 0) + item.qty)
  }
  for (const cf of state.cashFlows) {
    for (const item of cf.items ?? [])
      qty.set(item.productId, (qty.get(item.productId) ?? 0) + item.qty)
  }
  return [...qty.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id)
}

/** Consumos anotados y sin cobrar de un turno (`listOpenTabsForBooking`). */
export function bookingConsumos(state: DemoState, bookingId: string): BookingConsumo[] {
  return state.tabs
    .filter((t) => t.bookingId === bookingId && t.status === 'open')
    .map((t) => ({
      tabId: t.id,
      totalAmount: t.totalAmount,
      items: t.items.map(({ name, qty }) => ({ name, qty })),
    }))
}
