// Datos de ejemplo para las stories de Mi Club (sin personas reales).
import type { ClubInvite, ClubMember, MyClub, MyClubState } from '@/modules/rival/club.types'
import type { ClubLook } from '@/modules/rival/club-visual'

export const NOW = new Date('2026-12-18T15:00:00Z')
const DAY = 86_400_000

export const LOOK: ClubLook = {
  initials: 'DP',
  shield: 'swiss',
  pattern: 'sash',
  colorA: 'blue',
  colorB: 'yellow',
}

export const OTHER_LOOK: ClubLook = {
  initials: 'LQ',
  shield: 'modern',
  pattern: 'halves',
  colorA: 'red',
  colorB: 'white',
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const forming: MyClub = {
  id: id(1),
  name: 'Deportivo Potrero',
  look: LOOK,
  state: 'forming',
  members: 3,
  createdAt: new Date(NOW.getTime() - 3 * DAY),
  activatedAt: null,
  homeTenantId: id(90),
  homeTenantName: 'Complejo Norte',
  myMemberId: id(11),
  myRole: 'captain',
  myNumber: 10,
  invite: { token: 'K3P9ABCDEFGHJKMNPQRSTUVWXYZ23456', paused: false },
  nameChangeFrom: null,
  visualChangeFrom: null,
}

export const official: MyClub = {
  ...forming,
  state: 'official',
  members: 7,
  activatedAt: new Date(NOW.getTime() - 20 * DAY),
}

const m = (n: number, nickname: string, number: number, extra: Partial<ClubMember> = {}) => ({
  memberId: id(10 + n),
  nickname,
  number,
  role: 'player' as const,
  isFounder: false,
  isMe: false,
  ...extra,
})

export const roster: ClubMember[] = [
  m(1, 'Nico', 10, { role: 'captain', isFounder: true, isMe: true }),
  m(2, 'Lucho', 1),
  m(3, 'Tincho', 9),
]

export const bigRoster: ClubMember[] = [
  m(1, 'Nico', 10, { role: 'captain', isFounder: true, isMe: true }),
  m(2, 'Lucho', 1, { role: 'vice' }),
  m(3, 'Tincho', 9),
  m(4, 'Fede', 5),
  m(5, 'Gonza', 4),
  m(6, 'Santi', 7),
  m(7, 'Mati', 11),
]

export const noClub: MyClubState = { club: null, transferUntil: null, foundUntil: null }

export const invite: ClubInvite = {
  clubId: id(1),
  name: 'Deportivo Potrero',
  look: LOOK,
  state: 'forming',
  members: 3,
  takenNumbers: [1, 9, 10],
  myStatus: 'ok',
  waitUntil: null,
  other: null,
}

export const days = (n: number) => new Date(NOW.getTime() + n * DAY)
