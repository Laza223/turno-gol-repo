// Lógica pura de unificación y deduplicación para `/hoy` (IA-RIVAL.md §3.1).
// Sin DB ni React: combina reservas (`bookings`) + partidos RIVAL (`rival_home`, `rival_md_played`)
// deduplicando estrictamente por `booking_id` (vía `rival_match_code`) para que nunca aparezcan dos
// tarjetas para el mismo horario.
import type { MisReservasBookingRow } from '@/app/(player)/mis-reservas/MisReservasView'
import type { Home, HomeBoardMatch, HomeFijo, HomeMatch } from '@/modules/rival/hoy.types'
import { fijoNameFor } from '@/modules/rival/matchday-display'
import type { PlayedMatch } from '@/modules/rival/safety.types'

/** Reservas por página en `/hoy` (compartido con tests de paginación). */
export const HOY_PAGE_SIZE = 20

export type HoyBookingRow = MisReservasBookingRow & {
  /** Instante físico de inicio (`bookings.starts_at`, ISO), fuente de verdad para el orden. */
  starts_at: string
  /** Origen del partido vinculado a esta reserva (`matchday` de 12 símbolos o `v1` pasivo). */
  rival_match_source?: 'v1' | 'matchday' | null
}

type UnarmedFijo = HomeFijo & { unarmedAt: Date }

export type HoyUpcomingItem =
  | { kind: 'linked'; id: string; startsAt: Date; booking: HoyBookingRow; match: HomeMatch }
  | { kind: 'booking'; id: string; startsAt: Date; booking: HoyBookingRow }
  | { kind: 'match'; id: string; startsAt: Date; match: HomeMatch }
  | { kind: 'board'; id: string; startsAt: Date; board: HomeBoardMatch }
  | { kind: 'fijo'; id: string; startsAt: Date; fijo: UnarmedFijo }

export type HoyHistoryItem =
  | { kind: 'booking'; id: string; startsAt: Date; booking: HoyBookingRow }
  | { kind: 'played'; id: string; startsAt: Date; match: PlayedMatch }

export type HoyUrgentNotice =
  | { kind: 'pending_payment'; booking: HoyBookingRow }
  | { kind: 'canceled_match'; code: string; startsAt: Date; label: string }
  | { kind: 'pending_result'; code: string; startsAt: Date; label: string }

const byAsc = (a: { startsAt: Date }, b: { startsAt: Date }) =>
  a.startsAt.getTime() - b.startsAt.getTime()

const byDesc = (a: { startsAt: Date }, b: { startsAt: Date }) =>
  b.startsAt.getTime() - a.startsAt.getTime()

/**
 * Construye la agenda de `Próximos`:
 * - Si una reserva tiene un partido RIVAL vinculado (`rival_match_source === 'matchday'`) presente
 *   en `home.matches`, se fusionan en UNA sola tarjeta (`kind: 'linked'`).
 * - Los partidos de `home.matches` sin reserva propia en esta página salen como `kind: 'match'`.
 * - Las reservas sin partido RIVAL salen como `kind: 'booking'` (no se repite `home.booking`).
 * - El protagonista es el primer evento concreto próximo (no terminado); si no hay eventos
 *   concretos, el primer Fijo sin fecha armada (`kind: 'fijo'`).
 */
export function buildUpcomingTimeline(
  bookings: readonly HoyBookingRow[],
  home: Home,
  board: readonly HomeBoardMatch[] = [],
  page = 0,
): { protagonist: HoyUpcomingItem | null; after: HoyUpcomingItem[] } {
  const matchByCode = new Map<string, HomeMatch>()
  for (const m of home.matches) matchByCode.set(m.code, m)

  const consumedMatches = new Set<string>()
  const consumedBoardCodes = new Set<string>()
  const concrete: HoyUpcomingItem[] = []

  for (const booking of bookings) {
    if (
      booking.rival_match_source === 'matchday' &&
      booking.rival_match_code &&
      matchByCode.has(booking.rival_match_code)
    ) {
      const match = matchByCode.get(booking.rival_match_code)!
      consumedMatches.add(match.code)
      concrete.push({
        kind: 'linked',
        id: `linked-${booking.id}`,
        startsAt: match.startsAt,
        booking,
        match,
      })
    } else {
      if (booking.rival_match_source === 'v1' && booking.rival_match_code) {
        consumedBoardCodes.add(booking.rival_match_code)
      }
      concrete.push({
        kind: 'booking',
        id: `booking-${booking.id}`,
        startsAt: new Date(booking.starts_at),
        booking,
      })
    }
  }

  // En páginas > 0 solo se pagina el resto de reservas (no se repiten los partidos de página 1).
  if (page === 0) {
    for (const match of home.matches) {
      if (consumedMatches.has(match.code)) continue
      concrete.push({
        kind: 'match',
        id: `match-${match.code}`,
        startsAt: match.startsAt,
        match,
      })
    }

    for (const item of board) {
      if (consumedBoardCodes.has(item.id)) continue
      concrete.push({
        kind: 'board',
        id: `board-${item.id}`,
        startsAt: item.startsAt,
        board: item,
      })
    }
  }

  concrete.sort((a, b) => {
    const aEnded = a.kind === 'booking' && a.booking.ended ? 1 : 0
    const bEnded = b.kind === 'booking' && b.booking.ended ? 1 : 0
    if (aEnded !== bEnded) return aEnded - bEnded
    return byAsc(a, b)
  })

  const unarmedFijos: HoyUpcomingItem[] =
    page === 0
      ? home.fijos
          .filter((f): f is UnarmedFijo => f.unarmedAt !== null)
          .sort((a, b) => a.unarmedAt.getTime() - b.unarmedAt.getTime())
          .map((fijo) => ({
            kind: 'fijo' as const,
            id: `fijo-${fijo.id}`,
            startsAt: fijo.unarmedAt,
            fijo,
          }))
      : []

  if (page > 0) {
    return { protagonist: null, after: concrete }
  }

  if (concrete.length > 0) {
    const [protagonist, ...rest] = concrete
    const after = [...rest, ...unarmedFijos].sort(byAsc)
    return { protagonist: protagonist!, after }
  }

  if (unarmedFijos.length > 0) {
    const [protagonist, ...rest] = unarmedFijos
    return { protagonist: protagonist!, after: rest }
  }

  return { protagonist: null, after: [] }
}

/**
 * Historial unificado (`?tab=historial`):
 * combina reservas pasadas/canceladas + partidos RIVAL jugados (`played`), excluyendo cualquier
 * partido RIVAL cuyo código ya esté vinculado a una reserva de la página (cero duplicados).
 */
export function buildHistoryTimeline(
  bookings: readonly HoyBookingRow[],
  played: readonly PlayedMatch[] = [],
  page = 0,
): HoyHistoryItem[] {
  const linkedCodes = new Set<string>()
  const items: HoyHistoryItem[] = []

  for (const booking of bookings) {
    if (booking.rival_match_code) linkedCodes.add(booking.rival_match_code)
    items.push({
      kind: 'booking',
      id: `booking-${booking.id}`,
      startsAt: new Date(booking.starts_at),
      booking,
    })
  }

  if (page === 0) {
    for (const match of played) {
      if (linkedCodes.has(match.code)) continue
      items.push({
        kind: 'played',
        id: `played-${match.code}`,
        startsAt: match.startsAt,
        match,
      })
    }
  }

  return items.sort(byDesc)
}

/**
 * Aviso urgente único (máx. 1 arriba de la tarjeta protagonista, IA-RIVAL §3.1):
 * 1. Reserva esperando seña que NO sea ya la tarjeta protagonista (para no duplicar el botón).
 * 2. Partido RIVAL cancelado por quien lo armó.
 * 3. Resultado pendiente de cargar.
 */
export function pickUrgentNotice(
  bookings: readonly HoyBookingRow[],
  home: Home,
  protagonist: HoyUpcomingItem | null,
): HoyUrgentNotice | null {
  const protagonistBookingId =
    protagonist?.kind === 'booking' || protagonist?.kind === 'linked'
      ? protagonist.booking.id
      : null

  const pendingBooking = bookings.find(
    (b) =>
      b.status === 'pending_payment' &&
      (b.pay_deposit === 'open' || b.pay_deposit === 'processing') &&
      b.id !== protagonistBookingId,
  )
  if (pendingBooking) {
    return { kind: 'pending_payment', booking: pendingBooking }
  }

  const canceled = home.canceled[0]
  if (canceled) {
    return {
      kind: 'canceled_match',
      code: canceled.code,
      startsAt: canceled.startsAt,
      label: fijoNameFor(canceled) ?? canceled.tenantName,
    }
  }

  const pending = home.pendingResult
  if (pending) {
    return {
      kind: 'pending_result',
      code: pending.code,
      startsAt: pending.startsAt,
      label: fijoNameFor(pending) ?? pending.tenantName,
    }
  }

  return null
}
