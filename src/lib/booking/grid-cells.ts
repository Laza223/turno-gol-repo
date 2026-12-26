import type {
  BookingStatus,
  BookingType,
  DepositStatus,
  PaymentMethodValue,
} from '@/modules/bookings/booking.types'
import type {
  AbonadoBillingMode,
  SettlementKind,
  SettlementPaymentOrigin,
} from '@/modules/settlements/settlement.types'
import type { MatchCallBadge } from '@/modules/match-calls/match-call.types'
import type { CourtRow } from '@/modules/courts/court.types'
import { effectiveCloseMins } from '@/shared/time/operating-day'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type GridBooking = {
  id: string
  courtId: string
  date: string
  timeStart: string
  timeEnd: string
  status: BookingStatus
  type: BookingType
  guestName: string | null
  playerFirstName: string | null
  playerLastName: string | null
  priceSnapshot: number
  // Detalle de pago para el popover de la grilla. Opcionales: el payload
  // Realtime y fixtures viejas pueden no traerlos; el popover degrada a "—".
  paymentMethod?: PaymentMethodValue | null
  depositStatus?: DepositStatus | null
  depositAmount?: number | null
  // B15: ancla del hold. Un `pending_payment` retiene la cancha 6 min desde acá
  // (`modules/bookings/hold`), y sin este dato la grilla decía "Esperando seña"
  // sin poder mostrar cuánto falta — el encargado no sabía si atender el
  // teléfono o esperar. Opcional por la misma razón que los de arriba: el
  // payload de Realtime puede no traerlo, y ahí simplemente no se muestra
  // el contador en vez de inventar uno.
  createdAt?: string | Date | null
  // Quién cargó el turno: `null` = no lo cargó el staff (reserva online o del
  // bot). Lo usa el cartel de reserva nueva para no avisar de lo que el
  // encargado acaba de cargar él mismo. Opcional: la carga inicial del servidor
  // no lo trae (esos turnos ya estaban, no son nuevos).
  createdByStaff?: string | null
  // Plata efectivamente cobrada del turno (seña contada + cobros de mostrador)
  // y lo que falta, ambos en centavos. Los calcula summarizeBookingCharges en
  // el server. Sin ellos la grilla no puede saber si un turno terminado quedó
  // sin cobrar, así que "No cobrado" simplemente no se dispara — nunca se
  // inventa.
  totalPaid?: number | null
  pending?: number | null
  // Lo dado por perdido del turno ("Dar por perdido"), en centavos. Ya está
  // restado de `pending`; no cuenta como cobrado. Opcional como `pending`.
  writtenOff?: number | null
  // Cuánto de `totalPaid` se atribuyó a cada equipo (decisión del dueño
  // 2026-09-25, cobro por equipo): centavos, o `null`/ausente en cobros sin
  // atribuir. Opcionales: Realtime crudo y fixtures viejas no los traen — ahí
  // `teamDues` (charge-copy.ts) cae al reparto deducido de siempre.
  team1Paid?: number | null
  team2Paid?: number | null
  // Sólo lo necesita el panel para linkear a `/torneos/{id}`. Opcional porque
  // los payloads viejos (fixtures, Realtime crudo) pueden no traerlo, y ahí el
  // link simplemente no se ofrece.
  tournamentId?: string | null
  // Instantes físicos (`bookings.starts_at`/`ends_at`), fuente de "ya
  // terminó" para el modal de cobro (paso 3, docs/producto/reservas-y-grilla.md).
  // Opcionales: un evento de Realtime crudo
  // los trae siempre (replica la fila completa), pero el tipo queda laxo por
  // las fixtures/stories que no los cargan — ahí el modal cae al fallback de
  // `hasEnded` que ya calcula la grilla y no muestra el renglón "cuándo".
  startsAtMs?: number | null
  endsAtMs?: number | null
  /** Migr. 108: acuerdo del abonado y saldado/pack vinculado al turno. */
  abonadoId?: string | null
  abonadoBillingMode?: AbonadoBillingMode | null
  settlementId?: string | null
  settlementKind?: SettlementKind | null
  settlementOrigin?: SettlementPaymentOrigin | null
  settlementAmount?: number | null
  /** El aviso "Se busca" abierto de este turno (migr. 150). No viaja por Realtime. */
  matchCall?: MatchCallBadge | null
}

export type CellState =
  | { kind: 'free' }
  | { kind: 'booking'; booking: GridBooking; rowSpan: number }
  | { kind: 'skip' }

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

function timeToMins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

function minsToTime(mins: number): string {
  const h = Math.floor(mins / 60) % 24
  const m = mins % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function addDays(dateStr: string, n: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Lunes ISO de la semana que contiene a `dateStr` (la semana arranca lunes). */
export function mondayOf(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`)
  return addDays(dateStr, -((d.getUTCDay() + 6) % 7))
}

export function generateTimeSlots(
  openHhmm: string,
  closeHhmm: string,
  closesNextDay = false,
): string[] {
  const openMins = timeToMins(openHhmm)
  // Día operativo: con closesNextDay un cierre post-medianoche (02:00) corre a
  // 26:00, así el loop emite ...23:00, 00:00, 01:00 EN ORDEN (las madrugadas
  // quedan al final de la grilla, no al principio). minsToTime envuelve %24.
  const closeMins = effectiveCloseMins(openHhmm, closeHhmm, closesNextDay)
  const slots: string[] = []
  for (let t = openMins; t < closeMins; t += 60) {
    slots.push(minsToTime(t))
  }
  return slots
}

// ---------------------------------------------------------------------------
// countCollapsibleLeading — madrugada muerta (pages/grilla.md §5)
// ---------------------------------------------------------------------------

/**
 * Cuántos slots INICIALES se pueden colapsar en la banda "Sin actividad":
 * la corrida inicial de slots pasados donde TODAS las canchas están libres.
 *
 * - El slot en curso (empezado pero no terminado) nunca se colapsa: si la
 *   corrida termina porque el siguiente slot todavía no es pasado, el último
 *   de la corrida es el que está transcurriendo → queda visible.
 * - Un slot pasado con reserva (Jugada/Ausente/bloqueo) corta la corrida:
 *   lo pendiente de revisión no se esconde.
 * - Mínimo 2 filas para que la banda pague su propio alto; nunca se colapsa
 *   el día entero.
 */
export function countCollapsibleLeading(
  slots: string[],
  courts: Pick<CourtRow, 'id'>[],
  cells: Map<string, CellState>,
  isPast: (slotTime: string) => boolean,
): number {
  let run = 0
  for (const slot of slots) {
    if (!isPast(slot)) break
    const allFree = courts.every((c) => cells.get(`${c.id}:${slot}`)?.kind === 'free')
    if (!allFree) break
    run++
  }
  if (run === 0) return 0

  const nextIsPast = run < slots.length && isPast(slots[run]!)
  const collapsible = nextIsPast ? run : run - 1

  if (collapsible < 2) return 0
  return Math.min(collapsible, slots.length - 1)
}

// ---------------------------------------------------------------------------
// Index builder — O(N) single pass; key = `${courtId}:${HH:MM}`
// ---------------------------------------------------------------------------

export function buildBookingsIndex(bookings: GridBooking[]): Map<string, GridBooking> {
  const index = new Map<string, GridBooking>()
  for (const b of bookings) {
    const key = `${b.courtId}:${b.timeStart.slice(0, 5)}`
    if (!index.has(key)) index.set(key, b)
  }
  return index
}

// ---------------------------------------------------------------------------
// computeCells — O(slots × courts) with O(1) lookup via index
// ---------------------------------------------------------------------------

export function computeCells(
  slots: string[],
  courts: Pick<CourtRow, 'id'>[],
  bookingsByKey: Map<string, GridBooking>,
): Map<string, CellState> {
  const cells = new Map<string, CellState>()

  for (const court of courts) {
    const coveredSlots = new Set<number>()

    for (let si = 0; si < slots.length; si++) {
      const slotTime = slots[si]!
      const key = `${court.id}:${slotTime}`

      if (coveredSlots.has(si)) {
        cells.set(key, { kind: 'skip' })
        continue
      }

      const candidate = bookingsByKey.get(`${court.id}:${slotTime}`)
      const booking =
        candidate !== undefined &&
        (candidate.status === 'confirmed' ||
          candidate.status === 'pending_payment' ||
          candidate.status === 'completed' ||
          candidate.status === 'no_show' ||
          candidate.type === 'block')
          ? candidate
          : undefined

      if (booking) {
        const startMins = timeToMins(booking.timeStart.slice(0, 5))
        const endMins = timeToMins(booking.timeEnd.slice(0, 5))
        const durationMins = (endMins === 0 ? 24 * 60 : endMins) - startMins
        const rowSpan = Math.max(1, Math.round(durationMins / 60))
        cells.set(key, { kind: 'booking', booking, rowSpan })
        for (let j = si + 1; j < si + rowSpan; j++) {
          coveredSlots.add(j)
        }
      } else {
        cells.set(key, { kind: 'free' })
      }
    }
  }

  return cells
}

// ---------------------------------------------------------------------------
// sumPendingCents — "¿qué falta cobrar hoy?" (encabezado de la grilla)
// ---------------------------------------------------------------------------

/**
 * ¿Este turno de la grilla ya terminó? Mismo criterio físico que `hasEndedAt`
 * (dashboard/today-board.ts): el instante `ends_at`, nunca la hora de pared
 * (`time_end='24:00'` y los slots de madrugada de un `closes_next_day` la
 * arruinan). Sin `endsAtMs` (Realtime crudo, fixtures viejas) degrada al
 * `status` — el comportamiento previo a esta bandera.
 */
export function hasBookingEnded(b: GridBooking, nowMs: number): boolean {
  // `nowMs <= 0` = todavía no hidrató (`useNowMsAfterHydration`): sin hora, el
  // único "terminó" que se puede afirmar es el que ya dice la DB.
  if (nowMs <= 0 || b.endsAtMs == null) return b.status === 'completed'
  return b.endsAtMs <= nowMs
}

/**
 * Lo que falta cobrar de los turnos visibles del día. Suma `pending` de los
 * turnos de cliente que YA se jugaron: `completed`, y `confirmed` solo si ya
 * TERMINÓ (`hasBookingEnded`) — el auto-complete tarda ~30 min en pasarlo a
 * `completed`, y hasta el 2026-09-25 un `confirmed` todavía por jugar sumaba
 * acá igual, así que el chip "N sin cobrar" contaba turnos que ni se
 * habían jugado. Deja afuera `no_show` — el veto del repo es que un no-show NO
 * es deuda — y `pending_payment`, que es un hold de 6 min que se libera solo.
 * Un torneo tiene price_snapshot 0, así que nunca suma solo con eso; un
 * `block` se excluye por TIPO, explícitamente: el schema ya blinda que un
 * bloqueo no cargue plata (rediseño 2026-09-14), pero esta suma no depende de
 * esa garantía para no mentir si algún día deja de cumplirse. Ignora los
 * turnos sin dato de plata (Realtime crudo antes del reconcile) en vez de
 * contarlos como cero: el número baja un instante, nunca miente hacia arriba.
 */
/** Un turno cuenta para "N sin cobrar": mismo criterio que {@link sumPendingCents}. */
export function isPendingCollection(b: GridBooking, nowMs: number): boolean {
  return (
    typeof b.pending === 'number' &&
    b.pending > 0 &&
    b.type !== 'block' &&
    (b.status === 'completed' || (b.status === 'confirmed' && hasBookingEnded(b, nowMs)))
  )
}

export function sumPendingCents(
  bookings: GridBooking[],
  nowMs: number,
): { totalCents: number; count: number } {
  let totalCents = 0
  let count = 0
  for (const b of bookings) {
    if (isPendingCollection(b, nowMs)) {
      totalCents += b.pending!
      count++
    }
  }
  return { totalCents, count }
}
