// Hoy, el cambio de turno y "Pedí tu cancha" (migr. 137).
import type { MatchdayBookingState, TeamSide } from './matchday.types'

export type HomeMatch = {
  code: string
  fijoId: string | null
  /** El nombre del Fijo (propio o automático); `null` en un partido suelto. */
  fijoName: string | null
  nameIsCustom: boolean
  tenantName: string
  /** Solo con turno verificado. */
  courtName: string | null
  format: number
  startsAt: Date
  maxStarters: number
  startersCount: number
  goalkeepersCount: number
  /** Rotan el arco: no se ofrece "Arquero". */
  rotatingGoal?: boolean
  myStatus: 'starter' | 'bench' | null
  myTeam: TeamSide | null
  bookingState: MatchdayBookingState
  /** El complejo movió el turno y el grupo todavía no lo dio por visto. */
  moved: boolean
  /** Ya empezó y todavía no se puede cargar el resultado. */
  playing?: boolean
}

/** Un partido en el que estaba anotado y que otro canceló: se avisa hasta su hora. */
type HomeCanceled = Pick<
  HomeMatch,
  'code' | 'startsAt' | 'tenantName' | 'fijoName' | 'nameIsCustom'
>

/** El partido jugado que puedo cargar. */
type HomePendingResult = {
  code: string
  startsAt: Date
  tenantName: string
  fijoName: string | null
}

/** Mi próxima reserva online sin partido armado. */
export type HomeBooking = {
  bookingId: string
  startsAt: Date
  tenantName: string
  courtName: string
  format: number
}

export type HomeFijo = {
  id: string
  name: string
  nameIsCustom: boolean
  weekday: number
  localTime: string
  tenantName: string
  /** La próxima vez que toca jugar, solo si no hay fecha armada en los próximos 7 días. */
  unarmedAt: Date | null
  /** Mi puesto en la tabla; `null` si todavía no figuro. */
  rank: number | null
  points: number
  /** Fechas que cuentan en la tabla. */
  dates: number
}

export type Home = {
  /** El que se está jugando y los que vienen, por fecha. */
  matches: HomeMatch[]
  canceled: HomeCanceled[]
  pendingResult: HomePendingResult | null
  booking: HomeBooking | null
  fijos: HomeFijo[]
}

/** Un partido del tablón (v1) en el que estoy: en Hoy va en "Después" y abre su pantalla. */
export type HomeBoardMatch = {
  id: string
  startsAt: Date
  tenantName: string
  confirmed: number
  capacity: number
  pending: boolean
}

export type TurnChange =
  | {
      kind: 'moved'
      seenStartsAt: Date
      seenCourtName: string | null
      startsAt: Date
      courtId: string
      courtName: string
      format: number
      formatChanged: boolean
    }
  | { kind: 'canceled'; startsAt: Date; byPlayer: boolean }

export type VenueRequestInput = {
  venueName: string
  city: string
  instagram: string
  frequency: 'weekly' | 'sometimes'
}
