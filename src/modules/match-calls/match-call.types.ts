export const MATCH_CALL_KINDS = ['rival', 'goalkeeper', 'players'] as const
export type MatchCallKind = (typeof MATCH_CALL_KINDS)[number]

/** Qué se busca. `playersWanted` solo cuando faltan jugadores. */
export type MatchCallNeed = { kind: MatchCallKind; playersWanted: number | null }

/** Lo que lleva cada turno de la Grilla: la marca de que tiene un aviso abierto. */
export type MatchCallBadge = { id: string } & MatchCallNeed

/** El aviso abierto de un turno, para el diálogo del panel. */
export type StaffMatchCall = MatchCallNeed & {
  id: string
  /** Cuántos siguen anotados. Nunca quiénes. */
  signups: number
  /** El link para compartir. */
  url: string
  /** wa.me a quien lo pidió, con su link privado ya escrito. `null` si no se cargó su número. */
  requesterWhatsappUrl: string | null
}

/** Lo que necesita el diálogo al abrirse. */
export type MatchCallDetail = {
  call: StaffMatchCall | null
  /** El teléfono que ya tiene el turno, para no tipearlo de nuevo. */
  suggestedPhone: string | null
  /** Primer nombre de quien reservó: "Avisarle a Martín". */
  requesterName: string | null
}

/** La página del link. Sin personas ni números. */
export type PublicMatchCall = MatchCallNeed & {
  id: string
  tenantId: string
  tenantSlug: string
  tenantName: string
  tenantAddress: string
  tenantCity: string
  courtName: string
  format: number
  startsAt: Date
  isOpen: boolean
  isFull: boolean
  /** `left` = se bajó: puede volver aunque el aviso esté completo. */
  viewer: 'joined' | 'own' | 'left' | null
}

/** Un aviso en la página del complejo. */
export type MatchCallFeedItem = MatchCallNeed & { id: string; startsAt: Date; format: number }

/** Un aviso publicado por un complejo para el tablón global unificado `/rival` (IA-RIVAL §3.3). */
export type GlobalMatchCallFeedItem = MatchCallFeedItem & {
  tenantId: string
  tenantName: string
  tenantSlug: string
}

/** El aviso visto por quien lo pidió, desde su link privado. */
export type RequesterMatchCall = MatchCallNeed & {
  startsAt: Date
  isOpen: boolean
  /** Se cerró porque ya consiguió (y no porque el turno se movió o se canceló). */
  found: boolean
  signups: number
  /** En qué termina el número que ven los anotados; `null` = le escriben al complejo. */
  numberEnding: string | null
}
