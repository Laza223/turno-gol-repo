import type { MatchdayRosterEntry } from '@/modules/rival/matchday.types'

/** Una ficha anónima (sin sesión): se sabe el rol, nunca la persona. */
type AnonEntry = { role: 'field' | 'goalkeeper'; anon: true }
export type PitchEntry = MatchdayRosterEntry | AnonEntry

export const isAnon = (e: PitchEntry): e is AnonEntry => 'anon' in e

/** Las fichas de los titulares sin sesión: primero los arqueros, después los jugadores. */
export function anonStarters(startersCount: number, goalkeepersCount: number): AnonEntry[] {
  const gks = Math.min(goalkeepersCount, startersCount)
  return Array.from({ length: startersCount }, (_, i) => ({
    role: i < gks ? 'goalkeeper' : 'field',
    anon: true,
  }))
}
