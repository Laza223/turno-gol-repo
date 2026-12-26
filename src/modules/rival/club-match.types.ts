import type { ClubLook } from './club-visual'
import type { ClubRole } from './club.types'
import type { MatchdayBookingState } from './matchday.types'

/** Partido de club (migr. 140): lo que devuelven las lecturas. Ninguna trae `player_id`. */

export type ClubSide = 'home' | 'away'

export type ClubBadge = { name: string; look: ClubLook }

/** Estado del resultado: pendiente de confirmar, oficial o sin acuerdo. */
type ClubResultStatus = 'pending' | 'confirmed' | 'no_agreement'

export type ClubMatchView = {
  home: ClubBadge & { signed: number }
  /** `null` = todavía no hay rival. */
  away: (ClubBadge & { signed: number }) | null
  /** Lugares por club. */
  cap: number
  /** Cuentas por club que hacen falta para que el resultado sea oficial. */
  minPlayers: number
  /** De qué lado juego (por mi club de hoy); `null` = no soy de ninguno de los dos. */
  mySide: ClubSide | null
  myClubRole: ClubRole | null
  /** Mi lugar en el partido, si estoy anotado. */
  myEntryId: string | null
  /** El link para el otro capitán: solo para el dirigente local y mientras falta rival. */
  rivalToken: string | null
  result: {
    status: ClubResultStatus
    /**
     * Marcador y Figura: `null` salvo con el resultado oficial, o pendiente para los capitanes y
     * subcapitanes de los dos clubes. Con "Sin acuerdo", nadie (lo decide la base).
     */
    home: number | null
    away: number | null
    round: number
    proposedBy: ClubSide
    figuraEntryId: string | null
  } | null
  /**
   * Desde cuándo se puede cargar o confirmar: al terminar el turno (migr. 143). `null` si no se
   * pudo leer: la pantalla usa la hora + 60 min (`resultOpensAt`).
   */
  resultFrom: Date | null
  /** Hasta cuándo se puede cargar o confirmar (7 días desde la hora vigente). */
  resultUntil: Date
  canPropose: boolean
  canConfirm: boolean
  /** Resultado confirmado y turno vigente. */
  official: boolean
}

export type ClubMatchPlayer = {
  entryId: string
  side: ClubSide
  nickname: string
  number: number | null
  role: 'field' | 'goalkeeper'
  /** Solo si juega en mi mismo club. */
  clubRole: ClubRole | null
  goals: number
  isMe: boolean
}

/** Qué ve quien abre el link para el otro capitán. */
export type ClubMatchOfferStatus =
  | 'ok'
  | 'own'
  | 'taken'
  | 'closed'
  | 'no_club'
  | 'not_captain'
  | 'not_ready'

export type ClubHistoryRow = {
  code: string
  startsAt: Date
  rival: ClubBadge
  myScore: number
  rivalScore: number
}

/** Hoy: los partidos de mi club que vienen y lo que falta cargar o confirmar. */
export type ClubHomeRow = {
  /** `playing`: se está jugando (migr. 151). */
  kind: 'match' | 'playing' | 'load' | 'confirm'
  code: string
  startsAt: Date
  tenantName: string
  home: ClubBadge
  away: ClubBadge | null
  /** `lost`: el complejo canceló la reserva (Hoy lo marca "Turno cancelado"). */
  bookingState: MatchdayBookingState
}

export type ClubResultInput = {
  home: number
  away: number
  /** Goles de MI club: entrada y cantidad. */
  goals: { entryId: string; count: number }[]
  /** Solo al proponer. */
  figuraEntryId: string | null
}
