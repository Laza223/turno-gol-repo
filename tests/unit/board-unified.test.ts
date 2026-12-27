import { describe, expect, it } from 'vitest'
import {
  buildUnifiedBoardFeed,
  collectFeedTenants,
  filterUnifiedBoardFeed,
  parseRoleFilter,
} from '@/modules/rival/board-unified'
import type { GlobalMatchCallFeedItem } from '@/modules/match-calls/match-call.types'
import type { OpenSearchItem } from '@/modules/rival/search.types'

const search = (over: Partial<OpenSearchItem> = {}): OpenSearchItem => ({
  id: 's-1',
  tenantId: 't1',
  tenantName: 'El Galpón',
  href: '/rival/aviso/s-1',
  startsAt: new Date('2026-12-15T22:00:00Z'),
  format: 5,
  clubName: null,
  rival: false,
  needPlayers: 2,
  needGoalkeeper: true,
  ...over,
})

const call = (over: Partial<GlobalMatchCallFeedItem> = {}): GlobalMatchCallFeedItem => ({
  id: 'c-1',
  tenantId: 't2',
  tenantName: 'Open Door',
  tenantSlug: 'open-door',
  startsAt: new Date('2026-12-15T21:00:00Z'),
  format: 7,
  kind: 'rival',
  playersWanted: null,
  ...over,
})

describe('board-unified — feed único de avisos de jugadores + complejos', () => {
  it('ordena cronológicamente avisos de jugadores y match_calls de complejos con origen y link propios', () => {
    const feed = buildUnifiedBoardFeed([search()], [call()])
    expect(feed).toHaveLength(2)
    expect(feed[0]).toMatchObject({
      source: 'complex',
      href: '/open-door/se-busca/c-1',
      tenantName: 'Open Door',
      isRival: true,
      ctaLabel: 'Jugarles',
    })
    expect(feed[1]).toMatchObject({
      source: 'player',
      href: '/rival/aviso/s-1',
      tenantName: 'El Galpón',
      needsPlayer: true,
      needsGoalkeeper: true,
      ctaLabel: 'Quiero sumarme',
    })
  })

  it('filtra por rol (jugador, arquero, rival) y por complejo sin mezclar', () => {
    const feed = buildUnifiedBoardFeed(
      [
        search({ id: 's-players', needPlayers: 2, needGoalkeeper: false }),
        search({ id: 's-gk', needPlayers: 0, needGoalkeeper: true }),
      ],
      [
        call({ id: 'c-rival', kind: 'rival', tenantId: 't2' }),
        call({ id: 'c-gk', kind: 'goalkeeper', tenantId: 't1' }),
      ],
    )

    expect(
      filterUnifiedBoardFeed(feed, { role: 'player', tenantId: null }).map((i) => i.id),
    ).toEqual(['search-s-players'])
    expect(
      filterUnifiedBoardFeed(feed, { role: 'goalkeeper', tenantId: null }).map((i) => i.id),
    ).toEqual(['call-c-gk', 'search-s-gk'])
    expect(
      filterUnifiedBoardFeed(feed, { role: 'rival', tenantId: null }).map((i) => i.id),
    ).toEqual(['call-c-rival'])
    expect(filterUnifiedBoardFeed(feed, { role: 'all', tenantId: 't2' }).map((i) => i.id)).toEqual([
      'call-c-rival',
    ])
  })

  it('parseRoleFilter mapea query params en español y cae a all en basura', () => {
    expect(parseRoleFilter('jugador')).toBe('player')
    expect(parseRoleFilter('arquero')).toBe('goalkeeper')
    expect(parseRoleFilter('rival')).toBe('rival')
    expect(parseRoleFilter('cualquiera')).toBe('all')
    expect(parseRoleFilter(undefined)).toBe('all')
  })

  it('collectFeedTenants deduplica y ordena complejos alfabéticamente', () => {
    const feed = buildUnifiedBoardFeed([search()], [call(), call({ id: 'c-2' })])
    expect(collectFeedTenants(feed)).toEqual([
      { id: 't1', name: 'El Galpón' },
      { id: 't2', name: 'Open Door' },
    ])
  })
})
