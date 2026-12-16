/** Mis Fijos (migr. 136): lo que devuelven las lecturas. Ninguna trae `player_id`. */

export type FijoListItem = {
  id: string
  name: string
  nameIsCustom: boolean
  weekday: number
  localTime: string
  tenantName: string
  /** La próxima fecha armada, o `null` si falta armarla. */
  nextStartsAt: Date | null
  myStatus: 'starter' | 'bench' | null
}

export type FijoSummary = {
  id: string
  name: string
  nameIsCustom: boolean
  weekday: number
  localTime: string
  tenantName: string
  isAdmin: boolean
  /** Otro admin del grupo (el más antiguo), si hay. */
  otherAdmin: string | null
  /** El miembro más antiguo aparte de mí: hereda si salgo y era el único admin. */
  heir: string | null
  /** Fechas que hoy cuentan en la tabla. */
  countedDates: number
  /** La próxima fecha armada. */
  nextCode: string | null
  /** La última fecha jugada sin turno que todavía puedo vincular. */
  pending: { code: string; startsAt: Date } | null
}

export type FijoTableRow = {
  nickname: string
  points: number
  played: number
  wins: number
  streak: number
  goals: number
  isMe: boolean
}

export type FijoHistoryRow = {
  code: string
  startsAt: Date
  bookingState: 'verified' | 'unlinked' | 'lost'
  score: { white: number; bib: number } | null
  figura: string | null
  canLoad: boolean
}

export type FijoMember = {
  memberId: string
  nickname: string
  avatarUrl: string | null
  isAdmin: boolean
  isMe: boolean
}

export type FijoPage = {
  summary: FijoSummary
  table: FijoTableRow[]
  history: FijoHistoryRow[]
  roster: FijoMember[]
}
