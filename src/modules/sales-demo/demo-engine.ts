import { createManualBookingSchema } from '@/modules/bookings/booking.schema'
import { formatArs } from '@/lib/format'
import { priceForDateSlot, priceForRange } from '@/lib/booking/pricing'
import { assertWholeHours, slotDurationMins } from '@/modules/bookings/booking-duration'
import {
  depositCashFlowDescription,
  summarizeBookingCharges,
} from '@/modules/bookings/booking-balance'
import { normalizeTicketLines, ticketDescription } from '@/modules/canteen/ticket'
import type { CanteenSaleMethod } from '@/modules/canteen/canteen.types'
import type { CashPaymentMethod } from '@/modules/cashflow/cashflow.types'
import { SLOT_DURATION_MINUTES } from '@/shared/constants'
import { addDays } from '@/shared/dates/art'
import { nextId } from './demo-ids'
import { DEMO_STAFF_ID, dayAvailability } from './demo-views'
import { operatingToday, physicalMs } from './demo-time'
import type {
  DemoBooking,
  DemoCashFlow,
  DemoFailure,
  DemoOutcome,
  DemoState,
  DemoTab,
} from './demo.types'

/**
 * Las operaciones de la demo. Cada una es pura: recibe el estado y el "ahora", y
 * devuelve un estado NUEVO (el anterior no se toca) más el resultado con la misma
 * forma que devuelve la Server Action real, para que la pantalla no note la
 * diferencia.
 *
 * Las reglas son las de los servicios reales, copiadas de su fuente y citadas en
 * cada función. Lo que cuenta plata (saldo, precio, resumen del día) NO se copia:
 * se llama a la misma función pura que usa el producto. El test de paridad
 * (`tests/integration/sales-demo-parity.test.ts`) corre el mismo guion por los dos
 * lados y compara.
 */

type Ok<T = object> = { success: true } & T
type Result<T = object> = Ok<T> | DemoFailure

const fail = (state: DemoState, error: string): DemoOutcome<DemoFailure> => ({
  state,
  result: { success: false, error },
})

function replaceBooking(state: DemoState, booking: DemoBooking): DemoState {
  return { ...state, bookings: state.bookings.map((b) => (b.id === booking.id ? booking : b)) }
}

/** `status IN ('pending_payment','confirmed')` y rangos físicos que se pisan: `checkOverlapOrThrow`. */
function overlaps(
  state: DemoState,
  courtId: string,
  startsAtMs: number,
  endsAtMs: number,
): boolean {
  return state.bookings.some(
    (b) =>
      b.courtId === courtId &&
      (b.status === 'pending_payment' || b.status === 'confirmed') &&
      b.startsAtMs < endsAtMs &&
      startsAtMs < b.endsAtMs,
  )
}

// ─── Reserva online (portal del jugador) ─────────────────────────────────────

export type OnlineReserveInput = { courtId: string; date: string; time: string; playerName: string }

/**
 * El jugador reserva desde la ficha. Disponibilidad con `buildDayAvailability`, la
 * misma que pinta el portal: si la grilla del jugador lo muestra libre, se puede.
 * Ventana: hoy hasta `hoy + bookingAdvanceDays` (`assertOnlineSlotWindow`). Sin seña:
 * la demo arranca con la seña apagada, igual que un complejo recién creado.
 */
export function reserveOnline(
  state: DemoState,
  input: OnlineReserveInput,
  nowMs: number,
): DemoOutcome<Result<{ booking: DemoBooking }>> {
  const today = operatingToday(state.tenant, nowMs)
  if (input.date < today || input.date > addDays(today, state.tenant.bookingAdvanceDays)) {
    return fail(state, 'Ese día todavía no se puede reservar.')
  }
  const court = dayAvailability(state, input.date, nowMs, { hidePrices: false }).courts.find(
    (c) => c.id === input.courtId,
  )
  const slot = court?.slots.find((s) => s.time === input.time)
  if (!slot || slot.status !== 'free' || slot.price === null) {
    return fail(state, 'Ese horario ya no está libre. Elegí otro.')
  }

  const timeEnd = endOf(input.time, SLOT_DURATION_MINUTES)
  const range = physicalMs(state.tenant, input.date, input.time, timeEnd)
  if (overlaps(state, input.courtId, range.startsAtMs, range.endsAtMs)) {
    return fail(state, 'Ese horario ya no está libre. Elegí otro.')
  }
  const [id, next] = nextId(state)
  const booking: DemoBooking = {
    id,
    courtId: input.courtId,
    date: input.date,
    timeStart: input.time,
    timeEnd,
    type: 'spontaneous',
    status: 'confirmed',
    priceSnapshot: slot.price,
    depositAmount: 0,
    depositStatus: 'not_required',
    guestName: input.playerName.trim() || 'Jugador',
    createdByStaff: false,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    ...range,
  }
  return {
    state: { ...next, bookings: [...next.bookings, booking] },
    result: { success: true, booking },
  }
}

/** 'HH:MM' + minutos, con el fin a medianoche como '24:00' (convención de `bookings.time_end`). */
function endOf(timeStart: string, mins: number): string {
  const [h, m] = timeStart.split(':').map(Number)
  const end = (h ?? 0) * 60 + (m ?? 0) + mins
  if (end === 24 * 60) return '24:00'
  const wrapped = end % (24 * 60)
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`
}

// ─── Alta desde la grilla (turno, evento o bloqueo) ──────────────────────────

/** Lo que la demo no simula: se avisa en vez de fingir que se guardó. */
export const DEMO_UNSUPPORTED = 'Esto en la demo no se puede. En tu complejo, sí.'

/**
 * Turno, evento de N horas o bloqueo cargado por el staff: `createManualBooking`.
 * - No-`block`: horas enteras (`assertWholeHours`).
 * - Precio: `priceOverride` si viene; `block` = 0; 60 min con la tarifa de la franja;
 *   N horas con `priceForRange` (suma de cada hora).
 * - Ya terminó (`ends_at` pasado) → no se carga; uno en curso sí.
 * - Se pisa con un turno vivo → "ese horario ya está ocupado" (`checkOverlapOrThrow`).
 * - Cobrado al cargar (`depositStatus='paid'` con método): la seña queda en el turno y
 *   entra a caja con `depositCashFlowDescription`, que el saldo no cuenta dos veces
 *   (`recordManualBookingDepositCashFlow`). No puede superar el precio.
 * Jugadores con cuenta y "ya estaba saldado" no se simulan.
 */
export function createManualBooking(
  state: DemoState,
  data: unknown,
  nowMs: number,
): DemoOutcome<Result<{ booking: DemoBooking }>> {
  // El mismo schema que `createBookingAction` (`staffUserId` lo pone la action con la sesión).
  const parsed = createManualBookingSchema.safeParse(
    typeof data === 'object' && data !== null ? { ...data, staffUserId: DEMO_STAFF_ID } : data,
  )
  if (!parsed.success) return fail(state, parsed.error.issues[0]?.message ?? 'Datos inválidos')
  const input = parsed.data
  if (input.playerId || input.markAlreadySettled) return fail(state, DEMO_UNSUPPORTED)
  const paidUpFront =
    input.type !== 'block' &&
    input.depositStatus === 'paid' &&
    (input.depositAmount ?? 0) > 0 &&
    input.depositMethod !== undefined
      ? { amount: input.depositAmount ?? 0, method: input.depositMethod }
      : null

  const court = state.courts.find((c) => c.id === input.courtId)
  if (!court || court.status !== 'online') return fail(state, 'La cancha no está disponible.')

  if (input.type !== 'block') {
    try {
      assertWholeHours(input.timeStart, input.timeEnd)
    } catch (err) {
      return fail(state, err instanceof Error ? err.message : 'Duración inválida.')
    }
  }

  let price: number | null
  if (input.priceOverride !== undefined) price = input.priceOverride
  else if (input.type === 'block') price = 0
  else if (slotDurationMins(input.timeStart, input.timeEnd) === SLOT_DURATION_MINUTES) {
    price = priceForDateSlot(court.pricing, input.date, input.timeStart)
  } else price = priceForRange(court.pricing, input.date, input.timeStart, input.timeEnd)
  if (price === null) return fail(state, 'Ese horario no tiene precio cargado.')
  if (paidUpFront && paidUpFront.amount > price) {
    return fail(state, 'Lo cobrado no puede superar el precio del turno.')
  }

  const range = physicalMs(state.tenant, input.date, input.timeStart, input.timeEnd)
  if (range.endsAtMs <= nowMs) {
    return fail(state, 'Ese horario ya terminó. Elegí uno que todavía no haya pasado.')
  }
  if (overlaps(state, input.courtId, range.startsAtMs, range.endsAtMs)) {
    return fail(state, 'Ese horario ya está ocupado.')
  }

  const [id, afterId] = nextId(state)
  let next = afterId
  const booking: DemoBooking = {
    id,
    courtId: input.courtId,
    date: input.date,
    timeStart: input.timeStart.slice(0, 5),
    timeEnd: input.timeEnd.slice(0, 5),
    type: input.type,
    status: 'confirmed',
    priceSnapshot: price,
    depositAmount: paidUpFront?.amount ?? 0,
    depositStatus: paidUpFront ? 'paid' : 'not_required',
    guestName: input.guestName ?? null,
    createdByStaff: true,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    ...range,
  }
  const cashFlows = [...next.cashFlows]
  if (paidUpFront) {
    let flowId: string
    ;[flowId, next] = nextId(next)
    cashFlows.push({
      id: flowId,
      type: 'income',
      category: 'booking',
      amount: paidUpFront.amount,
      method: paidUpFront.method,
      description: depositCashFlowDescription(id),
      bookingId: id,
      bookingTeam: null,
      occurredAtMs: nowMs,
      clientIdempotencyKey: null,
    })
  }
  return {
    state: { ...next, bookings: [...next.bookings, booking], cashFlows },
    result: { success: true, booking },
  }
}

// ─── Cobros de turno ─────────────────────────────────────────────────────────

type DemoChargeLine = { amount: number; method: CashPaymentMethod; team?: 1 | 2 }
export type DemoChargeInput = {
  bookingId: string
  charges: DemoChargeLine[]
  clientIdempotencyKey?: string
}

/**
 * Qué acción del panel cobra:
 * - `add`: adelanto con el turno sin terminar (`addBookingChargeAction`).
 * - `finish`: terminar y cobrar (`completeAndChargeBookingAction`): pasa a `completed`.
 * - `settle`: cobrar lo que quedó de un turno ya terminado (`chargeDebtAction`).
 */
export type DemoChargeMode = 'add' | 'finish' | 'settle'

/** Cobrado de mostrador de un turno (`category='booking'`, sin el reflejo de la seña). */
function chargesTotalOf(state: DemoState, bookingId: string): number {
  const depositDesc = depositCashFlowDescription(bookingId)
  return state.cashFlows
    .filter(
      (cf) =>
        cf.bookingId === bookingId &&
        cf.category === 'booking' &&
        cf.type === 'income' &&
        cf.description !== depositDesc,
    )
    .reduce((sum, cf) => sum + cf.amount, 0)
}

export function pendingOf(state: DemoState, booking: DemoBooking): number {
  return summarizeBookingCharges({
    priceSnapshot: booking.priceSnapshot,
    depositAmount: booking.depositAmount,
    depositStatus: booking.depositStatus,
    chargesTotal: chargesTotalOf(state, booking.id),
    writtenOff: 0,
  }).pending
}

/**
 * Las reglas de `addBookingChargeAction` / `completeAndChargeBookingAction` /
 * `chargeDebtAction` (`reservas/actions.ts`, `caja/deudas/actions.ts`):
 * - Bloqueo u hora de torneo: no hay a quién cobrarle.
 * - Idempotencia POR LÍNEA (`${key}-${i}`): una línea ya registrada con el mismo
 *   contenido es un reintento (no se vuelve a validar ni a cobrar); con otro
 *   contenido es un conflicto (`resolveIdempotentCharges`).
 * - La plata NUEVA exige el estado de cada acción y no puede superar lo pendiente,
 *   calculado con `summarizeBookingCharges` (ENS-3).
 * - `team` (1 o 2) atribuye el cobro a un equipo (cobro por equipo).
 */
export function chargeBooking(
  state: DemoState,
  mode: DemoChargeMode,
  input: DemoChargeInput,
  nowMs: number,
): DemoOutcome<Result> {
  const booking = state.bookings.find((b) => b.id === input.bookingId)
  if (!booking) return fail(state, 'La reserva no existe.')
  if (booking.type === 'block' || booking.type === 'tournament') {
    return fail(state, 'No se puede cobrar un bloqueo ni una hora de torneo.')
  }
  if (
    input.charges.length === 0 ||
    input.charges.some((c) => !Number.isInteger(c.amount) || c.amount <= 0)
  ) {
    return fail(state, 'Datos inválidos.')
  }

  const keys = input.charges.map((_, i) =>
    input.clientIdempotencyKey ? `${input.clientIdempotencyKey}-${i}` : null,
  )
  const byKey = new Map(
    state.cashFlows.flatMap((cf) =>
      cf.clientIdempotencyKey ? [[cf.clientIdempotencyKey, cf]] : [],
    ),
  )
  let newCharging = 0
  const fresh: number[] = []
  for (let i = 0; i < input.charges.length; i++) {
    const charge = input.charges[i]!
    const key = keys[i]
    const already = key ? byKey.get(key) : undefined
    if (!already) {
      newCharging += charge.amount
      fresh.push(i)
      continue
    }
    if (
      already.amount !== charge.amount ||
      already.method !== charge.method ||
      already.bookingTeam !== (charge.team ?? null) ||
      already.bookingId !== booking.id
    ) {
      return fail(
        state,
        `Este cobro ya se había registrado por ${formatArs(already.amount)}. Refrescá la pantalla: el saldo del turno ya lo tiene en cuenta.`,
      )
    }
  }

  let working = booking
  if (newCharging > 0) {
    if (mode === 'finish') {
      // `completeBooking`: solo un turno confirmado y que ya terminó.
      if (booking.status !== 'confirmed') {
        return fail(state, 'Este turno cambió de estado. Actualizá la página.')
      }
      if (booking.endsAtMs > nowMs) return fail(state, 'El turno todavía no terminó.')
      working = { ...booking, status: 'completed', updatedAtMs: nowMs }
    } else if (mode === 'settle') {
      if (booking.status !== 'completed') {
        return fail(
          state,
          'Este turno cambió de estado y ya no se cobra desde acá. Actualizá la página.',
        )
      }
    } else if (booking.status !== 'confirmed' && booking.status !== 'completed') {
      return fail(state, 'No se puede cobrar una reserva en este estado.')
    }

    const pending = pendingOf(state, booking)
    if (pending <= 0) return fail(state, 'Este turno ya está pagado por completo.')
    if (newCharging > pending) {
      return fail(
        state,
        `El cobro (${formatArs(newCharging)}) supera lo pendiente (${formatArs(pending)}).`,
      )
    }
  }

  let next = working === booking ? state : replaceBooking(state, working)
  const added: DemoCashFlow[] = []
  for (const i of fresh) {
    const charge = input.charges[i]!
    let id: string
    ;[id, next] = nextId(next)
    added.push({
      id,
      type: 'income',
      category: 'booking',
      amount: charge.amount,
      method: charge.method,
      description:
        input.charges.length === 1
          ? 'Cobro de turno'
          : `Cobro de turno (${i + 1}/${input.charges.length})`,
      bookingId: booking.id,
      bookingTeam: charge.team ?? null,
      occurredAtMs: nowMs,
      clientIdempotencyKey: keys[i] ?? null,
    })
  }
  return { state: { ...next, cashFlows: [...next.cashFlows, ...added] }, result: { success: true } }
}

// ─── Ausente ─────────────────────────────────────────────────────────────────

const NO_SHOW_WINDOW_MS = 24 * 60 * 60 * 1000

/**
 * `markNoShow`: un confirmado que ya terminó, o un `completed` dentro de las 24 h de
 * corrección. La seña retenida pasa a `captured` (quedó para el complejo).
 */
export function markNoShow(
  state: DemoState,
  bookingId: string,
  nowMs: number,
): DemoOutcome<Result> {
  const booking = state.bookings.find((b) => b.id === bookingId)
  if (!booking) return fail(state, 'La reserva no existe.')
  if (booking.status === 'completed') {
    if (nowMs - booking.updatedAtMs >= NO_SHOW_WINDOW_MS) {
      return fail(state, 'Pasaron más de 24 horas: ya no se puede marcar como ausente.')
    }
  } else if (booking.status === 'confirmed') {
    if (booking.endsAtMs > nowMs) return fail(state, 'El turno todavía no terminó.')
  } else {
    return fail(state, 'Este turno cambió de estado. Actualizá la página.')
  }
  const updated: DemoBooking = {
    ...booking,
    status: 'no_show',
    depositStatus: booking.depositStatus === 'paid' ? 'captured' : booking.depositStatus,
    updatedAtMs: nowMs,
  }
  return { state: replaceBooking(state, updated), result: { success: true } }
}

// ─── Buffet: venta, fiado y consumos anotados ────────────────────────────────

type TicketLine = { productId: string; qty: number }

function resolveTicket(
  state: DemoState,
  rawLines: TicketLine[],
):
  | {
      ok: true
      lines: Array<{ productId: string; name: string; qty: number; price: number }>
      total: number
    }
  | { ok: false; error: string } {
  const lines = normalizeTicketLines(rawLines)
  if (lines.length === 0) return { ok: false, error: 'El ticket está vacío.' }
  const resolved: Array<{ productId: string; name: string; qty: number; price: number }> = []
  let total = 0
  const productsById = new Map(state.products.map((p) => [p.id, p]))
  for (const line of lines) {
    const product = productsById.get(line.productId)
    if (!product) return { ok: false, error: 'Ese producto ya no existe.' }
    if (!product.isActive) return { ok: false, error: `${product.name} no está a la venta.` }
    if (typeof product.stock === 'number' && product.stock < line.qty) {
      return {
        ok: false,
        error: `No alcanza el stock de ${product.name} (quedan ${product.stock}).`,
      }
    }
    total += product.price * line.qty
    resolved.push({
      productId: product.id,
      name: product.name,
      qty: line.qty,
      price: product.price,
    })
  }
  return { ok: true, lines: resolved, total }
}

/** Resta el stock de los productos que lo llevan (`stock = NULL` = no se controla). */
function withStock(state: DemoState, lines: TicketLine[], sign: -1 | 1): DemoState {
  return {
    ...state,
    products: state.products.map((p) => {
      const line = lines.find((l) => l.productId === p.id)
      if (!line || typeof p.stock !== 'number') return p
      return { ...p, stock: p.stock + sign * line.qty }
    }),
  }
}

/**
 * Venta cobrada en el momento (`sellTicket`): un movimiento `product_sale` con la
 * descripción de `ticketDescription`, y el stock baja. Un reintento con la misma
 * key devuelve el mismo total sin vender dos veces.
 */
export function sellTicket(
  state: DemoState,
  input: {
    lines: TicketLine[]
    method: CanteenSaleMethod
    clientIdempotencyKey: string
    bookingId?: string
  },
  nowMs: number,
): DemoOutcome<Result<{ total: number }>> {
  const dup = state.cashFlows.find((cf) => cf.clientIdempotencyKey === input.clientIdempotencyKey)
  if (dup) return { state, result: { success: true, total: dup.amount } }
  const ticket = resolveTicket(state, input.lines)
  if (!ticket.ok) return fail(state, ticket.error)
  if (input.bookingId && !state.bookings.some((b) => b.id === input.bookingId)) {
    return fail(state, 'La reserva no existe.')
  }

  const [id, next] = nextId(withStock(state, ticket.lines, -1))
  const cashFlow: DemoCashFlow = {
    id,
    type: 'income',
    category: 'product_sale',
    amount: ticket.total,
    method: input.method,
    description: ticketDescription(ticket.lines),
    bookingId: input.bookingId ?? null,
    bookingTeam: null,
    occurredAtMs: nowMs,
    clientIdempotencyKey: input.clientIdempotencyKey,
    items: ticket.lines.map(({ productId, qty }) => ({ productId, qty })),
  }
  return {
    state: { ...next, cashFlows: [...next.cashFlows, cashFlow] },
    result: { success: true, total: ticket.total },
  }
}

const TAB_BOOKING_STATUSES = new Set(['confirmed', 'completed'])
const DEBTOR_NAME_MAX = 80
const BOOKING_TAB_LABEL_PREFIX = 'Consumo de turno · '

/**
 * Fiado (`createTab`): sin plata en caja, el stock baja igual. Con `bookingId` es un
 * consumo anotado al turno y el nombre lo arma el sistema ("Consumo de turno · Cancha · HH:MM"),
 * nunca texto libre sobre una persona.
 */
export function createTab(
  state: DemoState,
  input: {
    lines: TicketLine[]
    clientIdempotencyKey: string
    debtorName?: string
    bookingId?: string
  },
  nowMs: number,
): DemoOutcome<Result<{ debtorName: string; total: number }>> {
  const dup = state.tabs.find((t) => t.clientIdempotencyKey === input.clientIdempotencyKey)
  if (dup)
    return { state, result: { success: true, debtorName: dup.debtorName, total: dup.totalAmount } }

  let debtorName: string
  if (input.bookingId) {
    const booking = state.bookings.find((b) => b.id === input.bookingId)
    if (!booking) return fail(state, 'La reserva no existe.')
    if (
      booking.type === 'block' ||
      booking.type === 'tournament' ||
      !TAB_BOOKING_STATUSES.has(booking.status)
    ) {
      return fail(state, 'A este turno no se le pueden anotar consumos.')
    }
    const courtName = state.courts.find((c) => c.id === booking.courtId)?.name ?? ''
    const tail = ` · ${booking.timeStart.slice(0, 5)}`
    debtorName = `${BOOKING_TAB_LABEL_PREFIX}${courtName.slice(0, DEBTOR_NAME_MAX - BOOKING_TAB_LABEL_PREFIX.length - tail.length)}${tail}`
  } else {
    debtorName = (input.debtorName ?? '').trim()
    if (!debtorName) return fail(state, 'Escribí a nombre de quién va el fiado.')
    if (debtorName.length > DEBTOR_NAME_MAX) return fail(state, 'El nombre es demasiado largo.')
  }

  const ticket = resolveTicket(state, input.lines)
  if (!ticket.ok) return fail(state, ticket.error)
  const [id, next] = nextId(withStock(state, ticket.lines, -1))
  const tab: DemoTab = {
    id,
    debtorName,
    bookingId: input.bookingId ?? null,
    totalAmount: ticket.total,
    items: ticket.lines.map(({ productId, name, qty }) => ({ productId, name, qty })),
    status: 'open',
    clientIdempotencyKey: input.clientIdempotencyKey,
    createdAtMs: nowMs,
  }
  return {
    state: { ...next, tabs: [...next.tabs, tab] },
    result: { success: true, debtorName, total: ticket.total },
  }
}

/**
 * Cobrar un fiado (`settleTab`): las líneas suman EXACTO el total (un fiado no admite
 * pago parcial) y la plata entra hoy como `product_sale`. Un anotado al turno se
 * describe con su nombre; un fiado suelto, "Fiado cobrado — nombre".
 */
export function settleTab(
  state: DemoState,
  input: {
    tabId: string
    charges: Array<{ amount: number; method: CanteenSaleMethod }>
    clientIdempotencyKey: string
  },
  nowMs: number,
): DemoOutcome<Result<{ total: number }>> {
  const tab = state.tabs.find((t) => t.id === input.tabId)
  if (!tab) return fail(state, 'Ese fiado no existe.')
  if (tab.status === 'paid') return { state, result: { success: true, total: tab.totalAmount } }
  if (tab.status !== 'open') return fail(state, 'Ese fiado ya no está abierto.')
  const charging = input.charges.reduce((sum, c) => sum + c.amount, 0)
  if (charging !== tab.totalAmount) {
    return fail(state, `El cobro tiene que ser de ${formatArs(tab.totalAmount)}.`)
  }

  let next: DemoState = state
  const added: DemoCashFlow[] = []
  for (let i = 0; i < input.charges.length; i++) {
    const charge = input.charges[i]!
    let id: string
    ;[id, next] = nextId(next)
    added.push({
      id,
      type: 'income',
      category: 'product_sale',
      amount: charge.amount,
      method: charge.method,
      description: tab.bookingId ? tab.debtorName : `Fiado cobrado — ${tab.debtorName}`,
      bookingId: tab.bookingId,
      bookingTeam: null,
      occurredAtMs: nowMs,
      clientIdempotencyKey: `${input.clientIdempotencyKey}-${i}`,
    })
  }
  return {
    state: {
      ...next,
      cashFlows: [...next.cashFlows, ...added],
      tabs: next.tabs.map((t) => (t.id === tab.id ? { ...t, status: 'paid' } : t)),
    },
    result: { success: true, total: tab.totalAmount },
  }
}

/** Anular un fiado abierto (`cancelTab`): el stock vuelve. */
export function cancelTab(state: DemoState, tabId: string): DemoOutcome<Result> {
  const tab = state.tabs.find((t) => t.id === tabId)
  if (!tab) return fail(state, 'Ese fiado no existe.')
  if (tab.status !== 'open') return fail(state, 'Ese fiado ya no está abierto.')
  const restored = withStock(state, tab.items, 1)
  return {
    state: {
      ...restored,
      tabs: restored.tabs.map((t) => (t.id === tabId ? { ...t, status: 'canceled' } : t)),
    },
    result: { success: true },
  }
}
