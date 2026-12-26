import { describe, expect, it } from 'vitest'
import {
  clubChallengeUrl,
  clubMatchState,
  clubResultMessage,
} from '@/modules/rival/club-match-display'
import type { ClubMatchPlayer, ClubMatchView } from '@/modules/rival/club-match.types'
import { buildClubCardModel } from '@/modules/rival/result-card'

const LOOK = {
  initials: 'DP',
  shield: 'swiss',
  pattern: 'sash',
  colorA: 'blue',
  colorB: 'yellow',
} as const
const LOOK2 = {
  initials: 'LB',
  shield: 'round',
  pattern: 'stripes',
  colorA: 'red',
  colorB: 'white',
} as const

function view(o: Partial<ClubMatchView> = {}): ClubMatchView {
  return {
    home: { name: 'Deportivo Potrero', look: LOOK, signed: 5 },
    away: { name: 'Los Bravos', look: LOOK2, signed: 5 },
    cap: 7,
    minPlayers: 3,
    mySide: 'home',
    myClubRole: 'captain',
    myEntryId: 'e1',
    rivalToken: null,
    result: {
      status: 'confirmed',
      home: 3,
      away: 1,
      round: 1,
      proposedBy: 'home',
      figuraEntryId: 'e2',
    },
    resultFrom: new Date('2026-12-19T01:00:00Z'),
    resultUntil: new Date('2026-12-26T00:00:00Z'),
    canPropose: false,
    canConfirm: false,
    official: true,
    ...o,
  }
}

const p = (entryId: string, side: 'home' | 'away', nickname: string, goals: number, number = 9) =>
  ({
    entryId,
    side,
    nickname,
    number,
    role: 'field',
    clubRole: null,
    goals,
    isMe: false,
  }) satisfies ClubMatchPlayer

const roster: ClubMatchPlayer[] = [
  p('e1', 'home', 'Nico', 2),
  p('e2', 'home', 'Fede', 1),
  p('e3', 'away', 'Tano', 1),
  p('e4', 'away', 'Gordo', 0),
]

const matchday = {
  tenantName: 'Complejo Norte',
  courtName: 'Cancha 2',
  format: 5,
  startsAt: new Date('2026-12-18T00:00:00Z'),
}

describe('tarjeta del partido de club', () => {
  it('sin resultado oficial no hay tarjeta', () => {
    const pending = view({
      official: false,
      result: {
        status: 'pending',
        home: 3,
        away: 1,
        round: 1,
        proposedBy: 'home',
        figuraEntryId: null,
      },
    })
    expect(buildClubCardModel({ matchday, view: pending, roster, mode: 'solo' })).toBeNull()
    expect(
      buildClubCardModel({ matchday, view: view({ away: null }), roster, mode: 'solo' }),
    ).toBeNull()
  })

  it('"Solo marcador" no lleva ninguna persona', () => {
    const m = buildClubCardModel({ matchday, view: view(), roster, mode: 'solo' })!
    expect(m.highlights).toBe(false)
    expect(m.figura).toBeNull()
    expect(m.home.scorers).toEqual([])
    expect(m.away.scorers).toEqual([])
    const text = JSON.stringify(m)
    for (const name of ['Nico', 'Fede', 'Tano', 'Gordo']) expect(text).not.toContain(name)
    expect([m.home.score, m.away.score]).toEqual([3, 1])
    expect(m.home.name).toBe('Deportivo Potrero')
  })

  it('"Con destacados" suma goleadores (3 y "+N") y la Figura por apodo, sin número', () => {
    const many = [...roster, p('e5', 'home', 'Juan', 1), p('e6', 'home', 'Leo', 1)]
    const m = buildClubCardModel({ matchday, view: view(), roster: many, mode: 'destacados' })!
    expect(m.home.scorers).toEqual(['Nico 2', 'Fede 1', 'Juan 1'])
    expect(m.home.more).toBe(1)
    expect(m.away.scorers).toEqual(['Tano 1'])
    expect(m.figura).toBe('Fede')
    expect(m.figura).not.toMatch(/\d/)
  })
})

describe('textos del partido de club', () => {
  it('el estado de arriba', () => {
    const match = { status: 'open' as const, bookingState: 'verified' as const }
    const now = new Date(view().resultUntil.getTime() - 1)
    expect(clubMatchState(view(), match, now).label).toBe('Oficial verificado')
    expect(
      clubMatchState(
        view({
          official: false,
          result: {
            status: 'no_agreement',
            home: 1,
            away: 0,
            round: 2,
            proposedBy: 'away',
            figuraEntryId: null,
          },
        }),
        match,
        now,
      ).label,
    ).toBe('Sin acuerdo')
    expect(clubMatchState(view(), { status: 'open', bookingState: 'lost' }, now).tone).toBe('red')
    // Pasó el plazo y nadie confirmó: deja de decir que falta algo.
    const late = view().resultUntil
    expect(clubMatchState(view({ official: false, result: null }), match, late).label).toBe(
      'Venció el plazo: no cuenta',
    )
  })

  it('el link del desafío y el mensaje del resultado', () => {
    expect(clubChallengeUrl('https://turnogol.app/rival/p/ABC', 'T'.repeat(32))).toBe(
      `https://turnogol.app/rival/p/ABC?desafio=${'T'.repeat(32)}`,
    )
    const msg = clubResultMessage(
      { home: 'Deportivo Potrero', away: 'Los Bravos', homeScore: 3, awayScore: 1 },
      'https://x',
    )
    expect(msg).toContain('Deportivo Potrero 3-1 Los Bravos')
  })
})
