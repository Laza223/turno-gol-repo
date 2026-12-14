// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot, type Root } from 'react-dom/client'

const nav = vi.hoisted(() => ({ pathname: '/' }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}))

import { PlayerBottomNav } from '@/components/site/PlayerBottomNav'
import PortalHeader from '@/components/site/PortalHeader'
import { PortalSessionProvider } from '@/components/site/PortalSessionProvider'

/**
 * La home es ISR, y cuando Vercel la regenera la dibuja como `/index`; el navegador está en `/`.
 * La barra de abajo marcaba "Canchas" solo en el navegador: React tiraba #418 en cada carga y
 * volvía a dibujar la página entera (pasó: 2026-12-14, producción).
 *
 * La prueba reproduce eso: HTML del servidor con `/index`, hidratación con `/`.
 */
function chrome() {
  return (
    <PortalSessionProvider
      initialValue={{ session: null, favoriteTenantIds: new Set(), staffPanelPath: null }}
    >
      <PortalHeader variant="overlay" signOutAction={async () => {}} />
      <PlayerBottomNav />
    </PortalSessionProvider>
  )
}

let root: Root | null = null

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('home — hidratación con la ruta del servidor en /index', () => {
  it('no falla la hidratación y deja "Canchas" activa e "Ingresar" volviendo a la home', async () => {
    nav.pathname = '/index'
    const container = document.createElement('div')
    container.innerHTML = renderToString(chrome())
    document.body.appendChild(container)

    // React avisa los atributos distintos solo por consola (y no los corrige).
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const recoverable = vi.fn()
    nav.pathname = '/'
    await act(async () => {
      root = hydrateRoot(container, chrome(), { onRecoverableError: recoverable })
    })

    expect(recoverable).not.toHaveBeenCalled()
    expect(consoleError).not.toHaveBeenCalled()
    expect(container.querySelector('[aria-current="page"]')?.textContent).toBe('Canchas')
    expect(container.querySelector('a[href^="/ingresar"]')?.getAttribute('href')).toBe(
      '/ingresar?next=%2F',
    )
  })
})
