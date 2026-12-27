// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const nav = vi.hoisted(() => ({ pathname: '/explorar' }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}))

import PortalFrame from '@/components/site/PortalFrame'
import PortalHeader from '@/components/site/PortalHeader'
import { PortalSessionProvider } from '@/components/site/PortalSessionProvider'
import { rivalScreenMode } from '@/components/site/rival-nav'

afterEach(() => {
  cleanup()
  nav.pathname = '/explorar'
})

const PLAYER = {
  playerId: 'p1',
  firstName: 'Tomás',
  lastName: 'Gómez',
  avatarUrl: null,
  email: 'tomas@test.com',
}

/** El marco completo del portal (encabezado, contenido y barra). */
function portal(
  pathname: string,
  {
    rivalEnabled = true,
    session = PLAYER,
  }: { rivalEnabled?: boolean; session?: typeof PLAYER | null } = {},
) {
  nav.pathname = pathname
  return render(
    <PortalSessionProvider
      initialValue={{
        session,
        favoriteTenantIds: new Set(),
        staffPanelPath: null,
        rivalEnabled,
      }}
    >
      <PortalFrame
        header={<PortalHeader signOutAction={async () => {}} />}
        footer={<footer>pie</footer>}
      >
        <p>contenido</p>
      </PortalFrame>
    </PortalSessionProvider>,
  )
}

const bar = () => screen.queryByRole('navigation', { name: 'Navegación del jugador' })
const links = (el: HTMLElement) => [...el.querySelectorAll('a')].map((a) => a.textContent)
const active = (el: HTMLElement) =>
  [...el.querySelectorAll('a[aria-current="page"]')].map((a) => a.textContent)

describe('navegación única de 4 pestañas (IA-RIVAL Fase 1)', () => {
  it.each([
    ['/hoy', 'Hoy'],
    ['/rival/hoy', 'Hoy'],
    ['/mis-reservas', 'Hoy'],
    ['/reserva/abc/exito', 'Hoy'],
    ['/explorar', 'Canchas'],
    ['/', 'Canchas'],
    ['/rival', 'Rival'],
    ['/rival/reglas', 'Rival'],
    ['/rival/tablon', 'Rival'],
    ['/configuracion', 'Perfil'],
    ['/perfil', 'Perfil'],
    ['/rival/perfil', 'Perfil'],
  ])('%s deja activa %s sin CanchasSwitch ni Equipos', (pathname, tab) => {
    portal(pathname)
    expect(screen.queryByRole('navigation', { name: 'Canchas' })).toBeNull()
    expect(links(bar()!)).toEqual(['Hoy', 'Canchas', 'Rival', 'Perfil'])
    expect(active(bar()!)).toEqual([tab])
  })

  it('con el flag rival apagado se oculta solo Rival y quedan Hoy, Canchas y Perfil', () => {
    portal('/explorar', { rivalEnabled: false })
    expect(links(bar()!)).toEqual(['Hoy', 'Canchas', 'Perfil'])
    expect(active(bar()!)).toEqual(['Canchas'])
  })

  it.each([
    '/rival/p/ABCDEFGHJKMN',
    '/rival/armar',
    '/rival/aviso/x',
    '/rival/fijos/abc',
    '/ingresar',
    '/verify',
    '/aceptar-terminos',
    '/eliminar-cuenta',
    '/club-norte/se-busca/abc',
  ])('en %s (pantalla enfocada) no hay barra ni relleno', (p) => {
    const { container } = portal(p)
    expect(bar()).toBeNull()
    const frame = container.firstElementChild as HTMLElement
    expect(frame.className).not.toContain('pb-(--portal-tabbar-space)')
  })

  it('el encabezado de la compu muestra solo Hoy, Canchas y Rival y marca uno solo', () => {
    portal('/hoy')
    const main = screen.getByRole('navigation', { name: 'Principal' })
    expect(links(main)).toEqual(['Hoy', 'Canchas', 'Rival'])
    expect(active(main)).toEqual(['Hoy'])
    cleanup()
    portal('/rival')
    expect(active(screen.getByRole('navigation', { name: 'Principal' }))).toEqual(['Rival'])
    cleanup()
    portal('/configuracion')
    expect(active(screen.getByRole('navigation', { name: 'Principal' }))).toEqual([])
  })

  it('clasifica pantallas completas, bare y portal de vidrio', () => {
    expect(rivalScreenMode('/hoy')).toBeNull()
    expect(rivalScreenMode('/rival/hoy')).toBeNull()
    expect(rivalScreenMode('/perfil')).toBeNull()
    expect(rivalScreenMode('/rival/perfil')).toBeNull()
    expect(rivalScreenMode('/rival/fijos/1')).toBe('bare')
    expect(rivalScreenMode('/rival/p/ABCDEFGHJKMN')).toBe('bare')
    expect(rivalScreenMode('/rival/armar')).toBe('bare')
    expect(rivalScreenMode('/rival/aviso/1')).toBe('bare')
    expect(rivalScreenMode('/rival/p/ABCDEFGH')).toBeNull()
    expect(rivalScreenMode('/rival')).toBeNull()
    expect(rivalScreenMode('/explorar')).toBeNull()
  })
})

describe('el logo del celu en RIVAL', () => {
  const head = (c: HTMLElement) => c.firstElementChild!.getAttribute('data-rival-head')

  it('muestra un solo logo y el swap lleva siempre a /rival', () => {
    for (const p of ['/rival/aviso/1', '/rival/p/ABCDEFGHJKMN', '/rival/fijos/1']) {
      expect(head(portal(p).container)).toBe('own')
      cleanup()
    }
    for (const p of ['/rival', '/rival/reglas', '/rival/p/ABCDEFGH']) {
      expect(head(portal(p).container)).toBe('swap')
      const logo = screen.getByRole('link', { name: 'RIVAL, inicio' })
      expect(logo.getAttribute('href')).toBe('/rival')
      cleanup()
    }
    for (const p of ['/explorar', '/hoy', '/perfil']) {
      expect(head(portal(p).container)).toBeNull()
      expect(screen.queryByRole('link', { name: 'RIVAL, inicio' })).toBeNull()
      cleanup()
    }
  })
})
