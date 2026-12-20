import { describe, expect, it } from 'vitest'
import {
  renderRivalSearchAccepted,
  renderRivalSearchApplied,
} from '@/modules/notifications/templates/rival-search'
import {
  buildSearchMessage,
  groupByDay,
  hoySearches,
  matchesFilter,
  searchSummary,
  searchTitle,
} from '@/modules/rival/search-display'
import type { SearchListItem, SearchNeed } from '@/modules/rival/search.types'

// 2026-12-20 12:00 ART.
const NOW = new Date('2026-12-20T15:00:00Z')

const need = (needPlayers: number, needGoalkeeper = false, rival = false): SearchNeed => ({
  needPlayers,
  needGoalkeeper,
  rival,
})

const item = (iso: string, n: SearchNeed = need(1)): SearchListItem => ({
  ...n,
  href: `/rival/aviso/${iso}`,
  tenantName: 'Complejo de prueba',
  startsAt: new Date(iso),
  format: 5,
  clubName: null,
})

describe('textos de "Se busca"', () => {
  it('título según lo que falta', () => {
    expect(searchTitle(need(1))).toBe('Falta 1 jugador')
    expect(searchTitle(need(2))).toBe('Faltan 2 jugadores')
    expect(searchTitle(need(0, true))).toBe('Falta 1 arquero')
    expect(searchTitle(need(1, true))).toBe('Faltan 1 jugador y 1 arquero')
    expect(searchTitle(need(0, false, true), 'Los de Siempre')).toBe('Los de Siempre busca rival')
    expect(searchTitle(need(0))).toBe('Ya no falta nadie')
    expect(searchSummary(need(2, true))).toBe('Buscan 2 jugadores y 1 arquero')
  })

  it('los filtros separan jugador, arquero y rival', () => {
    expect(matchesFilter(need(0, true), 'player')).toBe(false)
    expect(matchesFilter(need(0, true), 'goalkeeper')).toBe(true)
    expect(matchesFilter(need(0, false, true), 'rival')).toBe(true)
    expect(matchesFilter(need(0, false, true), 'player')).toBe(false)
  })

  it('el día sale del reloj argentino, también pasada la medianoche UTC', () => {
    const groups = groupByDay([item('2026-12-21T02:00:00Z'), item('2026-12-21T22:00:00Z')], NOW)
    expect(groups.map((g) => g.label)).toEqual(['Hoy', 'Mañana'])
  })

  it('Hoy muestra los de hoy; sin ninguno, los dos que siguen; sin avisos, nada', () => {
    expect(hoySearches([], NOW)).toBeNull()
    expect(
      hoySearches([item('2026-12-20T22:00:00Z'), item('2026-12-22T22:00:00Z')], NOW),
    ).toMatchObject({ title: 'Se busca hoy', items: [{ tenantName: 'Complejo de prueba' }] })
    const later = hoySearches(
      [item('2026-12-22T22:00:00Z'), item('2026-12-23T22:00:00Z'), item('2026-12-24T22:00:00Z')],
      NOW,
    )
    expect(later?.title).toBe('Se busca')
    expect(later?.items).toHaveLength(2)
  })

  it('el mensaje para pasar el aviso no lleva nombres ni precios', () => {
    const message = buildSearchMessage(
      need(1),
      { tenantName: 'Complejo de prueba', startsAt: NOW, format: 5 },
      'Hoy 21:00',
      'https://ejemplo.test/a',
    )
    expect(message).toBe(
      'Falta 1 jugador para jugar en Complejo de prueba.\nHoy 21:00 · Fútbol 5\nPostulate acá: https://ejemplo.test/a',
    )
  })
})

describe('mails de "Se busca"', () => {
  const data = {
    tenantName: 'Complejo de prueba',
    dateLabel: 'domingo 20 a las 21:00',
    url: 'https://ejemplo.test/a',
  }

  it('dicen qué pasó y qué hacer', () => {
    expect(renderRivalSearchApplied(data).subject).toBe(
      'Se postularon a tu aviso de Complejo de prueba',
    )
    expect(renderRivalSearchAccepted(data).subject).toBe(
      'Te aceptaron en el partido de Complejo de prueba',
    )
  })
})
