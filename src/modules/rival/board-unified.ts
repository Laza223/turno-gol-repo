// Lógica pura del tablón unificado `Rival` (`/rival`, IA-RIVAL.md §3.3):
// combina avisos publicados por jugadores (`rival_searches`) + avisos publicados por complejos
// (`match_calls`), ordenados cronológicamente y filtrables por rol y complejo. Sin personas ni DB.
import { badgeLabel } from '@/lib/booking/match-call-badge'
import type { GlobalMatchCallFeedItem } from '@/modules/match-calls/match-call.types'
import { searchTitle } from './search-display'
import type { OpenSearchItem } from './search.types'

export type RivalRoleFilter = 'all' | 'player' | 'goalkeeper' | 'rival'

export const ROLE_FILTER_OPTIONS: ReadonlyArray<{
  value: RivalRoleFilter
  param: string | null
  label: string
}> = [
  { value: 'all', param: null, label: 'Todos' },
  { value: 'player', param: 'jugador', label: 'Jugador' },
  { value: 'goalkeeper', param: 'arquero', label: 'Arquero' },
  { value: 'rival', param: 'rival', label: 'Rival' },
]

export function parseRoleFilter(raw: string | undefined): RivalRoleFilter {
  if (raw === 'jugador') return 'player'
  if (raw === 'arquero') return 'goalkeeper'
  if (raw === 'rival') return 'rival'
  return 'all'
}

export function roleFilterParam(role: RivalRoleFilter): string | null {
  return ROLE_FILTER_OPTIONS.find((o) => o.value === role)?.param ?? null
}

export type UnifiedBoardItem = {
  id: string
  /** `complex` muestra el badge explícito "Publicado por el complejo". */
  source: 'player' | 'complex'
  href: string
  tenantId: string
  tenantName: string
  startsAt: Date
  format: number
  /** Etiqueta de lo que falta ("Faltan 2", "Se busca arquero", "Buscan rival", etc.). */
  badge: string
  isRival: boolean
  needsPlayer: boolean
  needsGoalkeeper: boolean
  ctaLabel: 'Quiero sumarme' | 'Jugarles'
}

export function buildUnifiedBoardFeed(
  searches: readonly OpenSearchItem[],
  calls: readonly GlobalMatchCallFeedItem[],
): UnifiedBoardItem[] {
  const fromPlayers: UnifiedBoardItem[] = searches.map((s) => ({
    id: `search-${s.id}`,
    source: 'player',
    href: s.href,
    tenantId: s.tenantId,
    tenantName: s.tenantName,
    startsAt: s.startsAt,
    format: s.format,
    badge: searchTitle(s, s.clubName),
    isRival: s.rival,
    needsPlayer: !s.rival && s.needPlayers > 0,
    needsGoalkeeper: !s.rival && s.needGoalkeeper,
    ctaLabel: s.rival ? 'Jugarles' : 'Quiero sumarme',
  }))

  const fromComplexes: UnifiedBoardItem[] = calls.map((c) => {
    const isRival = c.kind === 'rival'
    return {
      id: `call-${c.id}`,
      source: 'complex',
      href: `/${c.tenantSlug}/se-busca/${c.id}`,
      tenantId: c.tenantId,
      tenantName: c.tenantName,
      startsAt: c.startsAt,
      format: c.format,
      badge: badgeLabel(c).long,
      isRival,
      needsPlayer: c.kind === 'players',
      needsGoalkeeper: c.kind === 'goalkeeper',
      ctaLabel: isRival ? 'Jugarles' : 'Quiero sumarme',
    }
  })

  return [...fromPlayers, ...fromComplexes].sort(
    (a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id),
  )
}

export function filterUnifiedBoardFeed(
  items: readonly UnifiedBoardItem[],
  filters: { role: RivalRoleFilter; tenantId: string | null },
): UnifiedBoardItem[] {
  return items.filter((item) => {
    if (filters.tenantId && item.tenantId !== filters.tenantId) return false
    if (filters.role === 'player') return item.needsPlayer
    if (filters.role === 'goalkeeper') return item.needsGoalkeeper
    if (filters.role === 'rival') return item.isRival
    return true
  })
}

export function collectFeedTenants(
  items: readonly UnifiedBoardItem[],
): { id: string; name: string }[] {
  const byId = new Map<string, string>()
  for (const item of items) byId.set(item.tenantId, item.tenantName)
  return [...byId]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
}
