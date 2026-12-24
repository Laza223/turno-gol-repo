// "Se busca" (RIVAL Fase 1, Sprint 3, entrega 6, migr. 142): los avisos de falta gente, falta
// arquero o falta rival. Ninguno de estos tipos lleva `player_id`.
import type { ClubLook } from './club-visual'

type SearchApplicationStatus = 'pending' | 'accepted' | 'rejected'
export type SearchRole = 'field' | 'goalkeeper'

export type SearchNeed = { rival: boolean; needPlayers: number; needGoalkeeper: boolean }

/** El aviso tal como lo ve quien lo abre. Sin sesión, `club` y `code` vienen en `null`. */
export type SearchPublic = SearchNeed & {
  tenantName: string
  courtName: string | null
  startsAt: Date
  format: number
  maxStarters: number
  startersCount: number
  isOpen: boolean
  club: { name: string; look: ClubLook } | null
  myStatus: SearchApplicationStatus | null
  myRole: SearchRole | null
  canManage: boolean
  /** Sigo anotado (o soy capitán o subcapitán del club que entró). */
  amIn: boolean
  /** Capitán o subcapitán de otro club que puede jugar. */
  canChallenge: boolean
  /** El link del partido: solo para quien maneja o fue aceptado y sigue adentro. */
  code: string | null
}

/** Un aviso abierto en la lista (los de Fase 1 y los del tablón de v1 juntos). */
export type SearchListItem = SearchNeed & {
  href: string
  tenantName: string
  startsAt: Date
  format: number
  clubName: string | null
}

/** El aviso del partido, para quien lo maneja. */
export type MatchSearch = SearchNeed & {
  id: string
  isOpen: boolean
  hidden: boolean
  pending: number
}

export type SearchApplicant = {
  applicationId: string
  nickname: string
  avatarUrl: string | null
  role: SearchRole | null
  club: { name: string; look: ClubLook } | null
  /** Partidos jugados en los últimos 12 meses. `null` = ninguno, o no aceptó las reglas que lo cuentan. */
  played: number | null
}

export type PublishSearchInput = {
  players: number
  goalkeeper: boolean
  rival: boolean
  /** Solo dígitos, ya normalizado. */
  phone: string
}

/** Un aviso en el tablón y en la página del complejo, donde también hay gente sin sesión. */
export type OpenSearchItem = SearchListItem & { id: string; tenantId: string }
