// Textos de "Se busca". Puro (sin DB): el día sale del reloj ART.
import { addDays } from '@/shared/dates/art'
import { artDateOf } from '@/shared/time/art-date'
import { dayLabel } from './rival-display'
import type { SearchListItem, SearchNeed } from './search.types'

const players = (n: number) => (n === 1 ? '1 jugador' : `${n} jugadores`)

/** "Falta 1 arquero", "Faltan 2 jugadores", "Faltan 1 jugador y 1 arquero", "Buscan rival". */
export function searchTitle(need: SearchNeed, clubName: string | null = null): string {
  if (need.rival) return clubName ? `${clubName} busca rival` : 'Buscan rival'
  const n = need.needPlayers
  if (need.needGoalkeeper && n > 0) return `Faltan ${players(n)} y 1 arquero`
  if (need.needGoalkeeper) return 'Falta 1 arquero'
  if (n === 0) return 'Ya no falta nadie'
  return n === 1 ? 'Falta 1 jugador' : `Faltan ${n} jugadores`
}

/** La frase de la tarjeta de quien publicó: "Buscan 1 jugador y 1 arquero". */
export function searchSummary(need: SearchNeed): string {
  if (need.rival) return 'Buscan rival'
  const parts = [
    need.needPlayers > 0 ? players(need.needPlayers) : null,
    need.needGoalkeeper ? '1 arquero' : null,
  ].filter(Boolean)
  return `Buscan ${parts.join(' y ')}`
}

export type SearchFilter = 'all' | 'player' | 'goalkeeper' | 'rival'

export function matchesFilter(item: SearchNeed, filter: SearchFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'rival') return item.rival
  if (filter === 'goalkeeper') return item.needGoalkeeper
  return !item.rival && item.needPlayers > 0
}

/** "Hoy", "Mañana" o "Sábado 24". */
export function searchDayLabel(startsAt: Date, now: Date): string {
  const day = artDateOf(startsAt)
  const today = artDateOf(now)
  if (day === today) return 'Hoy'
  if (day === addDays(today, 1)) return 'Mañana'
  return dayLabel(day)
}

/** Agrupa por día una lista ya ordenada por hora. */
export function groupByDay(
  items: SearchListItem[],
  now: Date,
): { label: string; items: SearchListItem[] }[] {
  const groups: { label: string; items: SearchListItem[] }[] = []
  for (const item of items) {
    const label = searchDayLabel(item.startsAt, now)
    const last = groups.at(-1)
    if (last?.label === label) last.items.push(item)
    else groups.push({ label, items: [item] })
  }
  return groups
}

/** El bloque de Hoy: los de hoy; si no hay ninguno de hoy, los dos que siguen. */
export function hoySearches(
  items: SearchListItem[],
  now: Date,
): { title: 'Se busca hoy' | 'Se busca'; items: SearchListItem[] } | null {
  if (items.length === 0) return null
  const today = items.filter((i) => artDateOf(i.startsAt) === artDateOf(now))
  return today.length > 0
    ? { title: 'Se busca hoy', items: today.slice(0, 2) }
    : { title: 'Se busca', items: items.slice(0, 2) }
}

/** El mensaje para pasar el aviso a otro grupo. Sin precios ni nombres. */
export function buildSearchMessage(
  need: SearchNeed,
  match: { tenantName: string; startsAt: Date; format: number },
  when: string,
  url: string,
): string {
  return `${searchTitle(need)} para jugar en ${match.tenantName}.\n${when} · Fútbol ${match.format}\nPostulate acá: ${url}`
}
