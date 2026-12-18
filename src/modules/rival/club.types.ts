import type { ClubLook } from './club-visual'

/** Mi Club (migr. 139): lo que devuelven las lecturas. Ninguna trae `player_id`. */

export type ClubRole = 'captain' | 'vice' | 'player'

/** Lo que el plantel ve de su club. */
export type MyClub = {
  id: string
  name: string
  look: ClubLook
  state: 'forming' | 'official'
  members: number
  createdAt: Date
  activatedAt: Date | null
  homeTenantId: string | null
  homeTenantName: string | null
  myMemberId: string
  myRole: ClubRole
  myNumber: number
  /** Solo para el capitán. */
  invite: { token: string; paused: boolean } | null
  /** Desde cuándo puede volver a cambiar el nombre; `null` = ya. Solo para el capitán. */
  nameChangeFrom: Date | null
  /** Desde cuándo puede volver a cambiar escudo y camiseta; `null` = ya. Solo para el capitán. */
  visualChangeFrom: Date | null
}

/** Mi situación: el club (si tengo) y hasta cuándo espero para fichar y para fundar. */
export type MyClubState = {
  club: MyClub | null
  transferUntil: Date | null
  foundUntil: Date | null
}

export type ClubMember = {
  memberId: string
  nickname: string
  number: number
  role: ClubRole
  isFounder: boolean
  isMe: boolean
}

/** Lo que ve quien abre el link para fichar (con sesión). Sin personas. */
export type ClubInvite = {
  clubId: string
  name: string
  look: ClubLook
  state: 'forming' | 'official'
  members: number
  takenNumbers: number[]
  myStatus: 'ok' | 'member' | 'other_club' | 'wait' | 'full'
  waitUntil: Date | null
  /** Mi club vigente, si es otro. */
  other: { name: string; look: ClubLook; official: boolean } | null
}

export type JoinResult = { clubId: string; activated: boolean; members: number }
