import { describe, expect, it } from 'vitest'
import type { MatchdayResult, MatchdayRosterEntry } from '@/modules/rival/matchday.types'
import {
  bumpGoal,
  canLoadResult,
  goalsLoaded,
  resultOpensAt,
  initialPostMatch,
  postMatchChanged,
  postMatchProblem,
  resultPayload,
  scorersBySide,
  setScore,
  swapSides,
  switchSide,
  toggleRemoved,
} from '@/modules/rival/post-match'

const e = (id: string, name = id): MatchdayRosterEntry =>
  ({ entryId: id, displayName: name, status: 'starter', role: 'field' }) as MatchdayRosterEntry
const S = [e('a', 'Nico'), e('b', 'Fede'), e('c', 'Tincho'), e('d', 'Rahul')]
const TEAMS = { a: 'white', b: 'white', c: 'bib', d: 'bib' } as const

const START = new Date('2026-12-14T00:00:00Z')
const match = (over: Partial<Parameters<typeof canLoadResult>[0]> = {}) => ({
  startsAt: START,
  canManage: true,
  status: 'open' as const,
  bookingState: 'verified' as const,
  ...over,
})
const at = (ms: number) => new Date(START.getTime() + ms)
const DAY = 24 * 60 * 60 * 1000

const HOUR = 60 * 60 * 1000

describe('canLoadResult (3A)', () => {
  it('desde que termina el turno hasta 7 días después de la hora, solo quien gestiona y sin resultado', () => {
    // Sin el dato de la base: la hora + 60 min (migr. 143).
    expect(canLoadResult(match(), null, at(-1))).toBe(false)
    expect(canLoadResult(match(), null, at(0))).toBe(false)
    expect(canLoadResult(match(), null, at(HOUR - 1))).toBe(false)
    expect(canLoadResult(match(), null, at(HOUR))).toBe(true)
    expect(canLoadResult(match(), null, at(7 * DAY - 1))).toBe(true)
    expect(canLoadResult(match(), null, at(7 * DAY))).toBe(false)
    expect(canLoadResult(match({ canManage: false }), null, at(2 * HOUR))).toBe(false)
    expect(canLoadResult(match({ status: 'canceled' }), null, at(2 * HOUR))).toBe(false)
    expect(canLoadResult(match({ bookingState: 'lost' }), null, at(2 * HOUR))).toBe(false)
    expect(canLoadResult(match(), {} as MatchdayResult, at(2 * HOUR))).toBe(false)
  })

  it('con el fin del turno de la base: un evento de 3 h abre a las 3 h', () => {
    const long = match({ resultFrom: at(3 * HOUR) })
    expect(canLoadResult(long, null, at(2 * HOUR))).toBe(false)
    expect(canLoadResult(long, null, at(3 * HOUR))).toBe(true)
    expect(resultOpensAt(long)).toEqual(at(3 * HOUR))
    expect(resultOpensAt(match({ resultFrom: null }))).toEqual(at(HOUR))
  })
})

describe('el editor', () => {
  it('arranca con los equipos guardados, o todos sin pechera', () => {
    expect(initialPostMatch(S, { ...TEAMS }, null).side).toEqual(TEAMS)
    expect(Object.values(initialPostMatch(S, null, null).side)).toEqual([
      'white',
      'white',
      'white',
      'white',
    ])
  })

  it('cada gol se carga una vez: si pasa el marcador, lo sube; con marcador puesto, lo llena', () => {
    let s = initialPostMatch(S, { ...TEAMS }, null)
    s = bumpGoal(S, s, 'white', 'a', 1)
    s = bumpGoal(S, s, 'white', null, 1)
    expect(s).toMatchObject({ whiteScore: 2, bibScore: 0, goals: { a: 1 }, ownGoalsWhite: 1 })
    s = setScore(S, s, 'white', 3)
    s = bumpGoal(S, s, 'white', 'b', 1)
    expect(s.whiteScore).toBe(3)
    expect(goalsLoaded(S, s, 'white')).toBe(3)
  })

  it('restar un gol baja el marcador solo si lo había subido él', () => {
    let s = bumpGoal(S, initialPostMatch(S, { ...TEAMS }, null), 'white', 'a', 1)
    s = bumpGoal(S, s, 'white', 'a', -1)
    expect(s.whiteScore).toBe(0)
    expect(postMatchChanged(s, initialPostMatch(S, { ...TEAMS }, null))).toBe(false)
    // Restar donde no hay goles no toca nada.
    expect(bumpGoal(S, s, 'white', 'b', -1)).toBe(s)
    // Con el marcador puesto a mano, sacar un gol deja un gol sin autor.
    s = bumpGoal(S, setScore(S, s, 'white', 1), 'white', 'a', 1)
    s = bumpGoal(S, s, 'white', 'a', -1)
    expect(s.whiteScore).toBe(1)
    expect(goalsLoaded(S, s, 'white')).toBe(0)
  })

  it('el marcador no pasa del máximo', () => {
    let s = setScore(S, initialPostMatch(S, { ...TEAMS }, null), 'white', 999)
    const max = s.whiteScore
    for (let i = 0; i < max + 5; i++) s = bumpGoal(S, s, 'white', 'a', 1)
    expect(s.whiteScore).toBe(max)
    expect(s.goals.a).toBe(max)
  })

  it('bajar el marcador descarga goles hasta entrar', () => {
    let s = initialPostMatch(S, { ...TEAMS }, null)
    s = setScore(S, s, 'bib', 3)
    s = bumpGoal(S, s, 'bib', 'c', 1)
    s = bumpGoal(S, s, 'bib', 'd', 1)
    s = bumpGoal(S, s, 'bib', null, 1)
    s = setScore(S, s, 'bib', 1)
    expect(goalsLoaded(S, s, 'bib')).toBe(1)
  })

  it('cambiar de equipo borra sus goles; cruzar solo entre lados distintos', () => {
    let s = setScore(S, initialPostMatch(S, { ...TEAMS }, null), 'white', 1)
    s = bumpGoal(S, s, 'white', 'a', 1)
    s = switchSide(s, 'a')
    expect(s.side.a).toBe('bib')
    expect(s.goals).toEqual({})
    expect(swapSides(s, 'a', 'c')).toBe(s)
    expect(swapSides(s, 'a', 'b').side).toMatchObject({ a: 'white', b: 'bib' })
  })

  it('quitar del acta saca goles y Figura', () => {
    let s = setScore(S, initialPostMatch(S, { ...TEAMS }, null), 'white', 1)
    s = { ...bumpGoal(S, s, 'white', 'a', 1), figuraEntryId: 'a' }
    s = toggleRemoved(s, 'a')
    expect(s.removed).toEqual(['a'])
    expect(s.goals).toEqual({})
    expect(s.figuraEntryId).toBeNull()
    expect(toggleRemoved(s, 'a').removed).toEqual([])
  })

  it('"Guardar resultado" pide pecheras; con dos o más que jugaron', () => {
    expect(postMatchProblem(S, initialPostMatch(S, null, null))).toBe('no_bib')
    expect(postMatchProblem(S, initialPostMatch(S, { ...TEAMS }, null))).toBeNull()
    let s = initialPostMatch(S, { ...TEAMS }, null)
    for (const id of ['a', 'b', 'c']) s = toggleRemoved(s, id)
    expect(postMatchProblem(S, s)).toBe('too_few')
  })

  it('el envío: con equipos, sin equipos ("solo el marcador") y con quitados', () => {
    let s = setScore(S, initialPostMatch(S, { ...TEAMS }, null), 'white', 2)
    s = bumpGoal(S, s, 'white', 'a', 1)
    s = bumpGoal(S, s, 'white', null, 1)
    s = toggleRemoved({ ...s, figuraEntryId: 'c' }, 'd')
    expect(resultPayload(S, s, true)).toEqual({
      whiteScore: 2,
      bibScore: 0,
      split: true,
      white: ['a', 'b'],
      bib: ['c'],
      removed: ['d'],
      goals: [{ entryId: 'a', count: 1 }],
      ownGoalsWhite: 1,
      ownGoalsBib: 0,
      figuraEntryId: 'c',
    })
    expect(resultPayload(S, s, false)).toMatchObject({
      split: false,
      white: ['a', 'b', 'c'],
      bib: [],
      goals: [],
      ownGoalsWhite: 0,
      figuraEntryId: 'c',
    })
  })

  it('detecta cambios sin importar el orden', () => {
    const a = initialPostMatch(S, { ...TEAMS }, null)
    expect(
      postMatchChanged(a, { ...a, side: { d: 'bib', c: 'bib', b: 'white', a: 'white' } }),
    ).toBe(false)
    expect(postMatchChanged(a, setScore(S, a, 'bib', 1))).toBe(true)
  })
})

describe('scorersBySide (3E)', () => {
  it('por lado, de más a menos; nunca el gol en contra', () => {
    const r = {
      split: true,
      white: ['a', 'b'],
      bib: ['c', 'd'],
      goals: { b: 2, a: 1, d: 1 },
      ownGoalsWhite: 3,
    } as unknown as MatchdayResult
    expect(scorersBySide(r, S)).toEqual({ white: 'Fede 2, Nico 1', bib: 'Rahul 1' })
    expect(scorersBySide({ ...r, goals: {} }, S)).toEqual({ white: null, bib: null })
  })
})
