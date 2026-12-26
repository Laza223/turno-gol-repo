// Bloquear y denunciar (RIVAL Fase 1, Sprint 4, entrega 2, migr. 145). Ninguno de estos tipos
// lleva `player_id`: a una persona se la señala por el lugar donde se la ve.

/** Desde dónde se señala a una persona. */
export const PERSON_REF_KINDS = [
  'entry',
  'application',
  'publisher',
  'fijo_member',
  'club_member',
] as const
type PersonRefKind = (typeof PERSON_REF_KINDS)[number]

/** Desde dónde se señala un nombre (invitado, Fijo o club). */
export const NAME_REF_KINDS = [
  'guest',
  'fijo',
  'club_home',
  'club_away',
  'club',
  'club_application',
] as const
type NameRefKind = (typeof NAME_REF_KINDS)[number]

/** `code` es el link del partido; solo lo usan las referencias que salen de un partido. */
export type PersonRef = { kind: PersonRefKind; ref: string; code: string | null }
export type NameRef = { kind: NameRefKind; ref: string | null; code: string | null }

export const PERSON_REPORT_REASONS = [
  'aggression',
  'no_show_search',
  'offensive_name',
  'whatsapp_spam',
  'underage_suspected',
] as const
export type PersonReportReason = (typeof PERSON_REPORT_REASONS)[number]

/** Lo que necesita el menú de una persona. */
export type PersonInfo = {
  nickname: string
  /** Mi bloqueo sobre esta persona, si la bloqueé. */
  blockId: string | null
  /** Entró por un aviso a este partido y ya pasó la hora. */
  canReportNoShow: boolean
}

export type BlockedPerson = { blockId: string; nickname: string }

/** Alguien que entró por un aviso a un partido que ya pasó. */
export type AcceptedApplicant = { applicationId: string; nickname: string }

/** Un partido que jugué, para volver a encontrar a alguien. */
export type PlayedMatch = { code: string; startsAt: Date; tenantName: string }
