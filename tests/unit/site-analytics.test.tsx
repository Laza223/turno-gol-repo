// @vitest-environment happy-dom
import type { BeforeSendEvent } from '@vercel/analytics/next'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SiteAnalytics } from '@/components/analytics/SiteAnalytics'

const captured = vi.hoisted(() => ({
  beforeSend: null as null | ((event: unknown) => unknown),
}))

vi.mock('@vercel/analytics/next', () => ({
  Analytics: (props: { beforeSend: (event: unknown) => unknown }) => {
    captured.beforeSend = props.beforeSend
    return null
  },
}))

afterEach(() => cleanup())

function sentUrl(path: string): string | null {
  render(<SiteAnalytics />)
  const event: BeforeSendEvent = { type: 'pageview', url: `https://turnogol.app${path}` }
  const result = captured.beforeSend!(event) as BeforeSendEvent | null
  return result ? result.url.replace('https://turnogol.app', '') : null
}

describe('SiteAnalytics: lo que viaja a Vercel', () => {
  it.each([
    ['/entrega/abc_DEF-123', '/entrega/:token'],
    ['/rival/fichar/abc_DEF-123', '/rival/fichar/:token'],
    ['/rival/p/ABCD234567?desafio=xyz', '/rival/p/:token'],
    ['/rival/cancha/ABCD23456789', '/rival/cancha/:token'],
    [
      '/la-redonda/se-busca/11111111-2222-4333-8444-555555555555/mio/abc_DEF-123',
      '/la-redonda/se-busca/:id/mio/:token',
    ],
  ])('tapa el secreto de %s y sigue midiendo la visita', (path, sent) => {
    expect(sentUrl(path)).toBe(sent)
  })

  it('no toca las rutas sin secreto', () => {
    expect(sentUrl('/rival/club')).toBe('/rival/club')
    expect(sentUrl('/precios')).toBe('/precios')
  })

  it('tapa los ids de reserva y no manda nada del panel', () => {
    expect(sentUrl('/reserva/11111111-2222-4333-8444-555555555555/exito')).toBe(
      '/reserva/:id/exito',
    )
    expect(sentUrl('/grilla')).toBeNull()
  })
})
