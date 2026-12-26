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

/** El marco completo del portal (encabezado, contenido y barra). `rivalV2: undefined` = como antes. */
function portal(pathname: string, rivalV2?: boolean, session: typeof PLAYER | null = PLAYER) {
  nav.pathname = pathname
  return render(
    <PortalSessionProvider
      initialValue={{
        session,
        favoriteTenantIds: new Set(),
        staffPanelPath: null,
        rivalEnabled: true,
        ...(rivalV2 === undefined ? {} : { rivalV2 }),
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

describe('fuera de la lista de RIVAL el portal no cambia', () => {
  it.each(['/', '/explorar', '/mis-reservas', '/rival/fijos/x', '/rival/perfil'])(
    '%s: sin selector, sin estilo nuevo y con las pestañas de siempre',
    (pathname) => {
      const { container } = portal(pathname, false)
      expect(container.querySelector('[data-rival-screen], [data-rival]')).toBeNull()
      expect(screen.queryByRole('navigation', { name: 'Canchas' })).toBeNull()
      expect(links(bar()!)).toEqual(['Canchas', 'Rival', 'Reservas', 'Cuenta'])
      expect(screen.queryByRole('link', { name: 'Hoy' })).toBeNull()
      expect(screen.queryByRole('link', { name: 'Equipos' })).toBeNull()
    },
  )

  it.each(['/rival/armar', '/rival/p/ABCDEFGHJKMN', '/rival/aviso/x'])(
    '%s: tiene su propio pie, así que tampoco lleva la barra',
    (pathname) => {
      const { container } = portal(pathname, false)
      expect(bar()).toBeNull()
      expect(container.querySelector('[data-rival-screen="bare"]')).not.toBeNull()
    },
  )

  it('el HTML es el mismo que sin el campo (lo que ve cualquiera antes de hidratar)', () => {
    // `data-just-activated` es la animación de la pestaña recién tocada: depende del render anterior.
    const html = (rivalV2?: boolean) => {
      const out = portal('/explorar', rivalV2).container.innerHTML
      cleanup()
      return out.replaceAll(' data-just-activated=""', '')
    }
    expect(html(false)).toBe(html())
  })
})

describe('en la lista de RIVAL', () => {
  it.each([
    ['/rival/hoy', 'Hoy'],
    ['/rival', 'Hoy'],
    ['/rival/tablon', 'Hoy'],
    ['/explorar', 'Canchas'],
    ['/', 'Canchas'],
    ['/mis-reservas', 'Canchas'],
    ['/rival/equipos', 'Equipos'],
    ['/rival/fijos/abc', 'Equipos'],
    ['/configuracion', 'Perfil'],
    ['/rival/perfil', 'Perfil'],
  ])('%s deja activa %s', (pathname, tab) => {
    portal(pathname, true)
    expect(links(bar()!)).toEqual(['Hoy', 'Canchas', 'Equipos', 'Perfil'])
    expect(active(bar()!)).toEqual([tab])
  })

  it('Canchas suma el selector, en las dos pantallas y solo ahí', () => {
    portal('/mis-reservas', true)
    const sw = screen.getByRole('navigation', { name: 'Canchas' })
    expect(links(sw)).toEqual(['Reservar cancha', 'Mis reservas'])
    expect(active(sw)).toEqual(['Mis reservas'])
    cleanup()
    portal('/configuracion', true)
    expect(screen.queryByRole('navigation', { name: 'Canchas' })).toBeNull()
  })

  it.each(['/rival/p/ABCDEFGHJKMN', '/rival/armar'])('en %s no hay barra ni relleno', (p) => {
    const { container } = portal(p, true)
    expect(bar()).toBeNull()
    const frame = container.firstElementChild as HTMLElement
    expect(frame.getAttribute('data-rival-screen')).toBe('bare')
    expect(frame.className).not.toContain('pb-(--portal-tabbar-space)')
  })

  it('el encabezado de la compu suma Hoy, Equipos y Perfil y marca solo uno', () => {
    portal('/rival/hoy', true)
    const main = screen.getByRole('navigation', { name: 'Principal' })
    expect(links(main)).toEqual([
      'Hoy',
      'Buscar canchas',
      'Equipos',
      'Rival',
      'Mis reservas',
      'Perfil',
    ])
    expect(active(main)).toEqual(['Hoy'])
    cleanup()
    portal('/rival/perfil', true)
    expect(active(screen.getByRole('navigation', { name: 'Principal' }))).toEqual(['Perfil'])
  })

  it('las pantallas completas son las de RIVAL; el tablón (8 símbolos) no', () => {
    expect(rivalScreenMode('/rival/hoy')).toBe('full')
    expect(rivalScreenMode('/rival/equipos')).toBe('full')
    expect(rivalScreenMode('/rival/perfil')).toBe('full')
    expect(rivalScreenMode('/rival/fijos/1')).toBe('full')
    expect(rivalScreenMode('/rival/p/ABCDEFGHJKMN')).toBe('bare')
    expect(rivalScreenMode('/rival/p/ABCDEFGH')).toBeNull()
    expect(rivalScreenMode('/rival/tablon')).toBeNull()
    expect(rivalScreenMode('/explorar')).toBeNull()
  })
})

describe('el logo del celu en RIVAL, dentro o fuera de la lista', () => {
  const head = (c: HTMLElement) => c.firstElementChild!.getAttribute('data-rival-head')

  it.each([true, false])('un solo logo (rivalV2: %s)', (rivalV2) => {
    // La pantalla trae el suyo: el encabezado del portal no va (globals.css).
    for (const p of ['/rival/aviso/1', '/rival/hoy', '/rival/p/ABCDEFGHJKMN']) {
      expect(head(portal(p, rivalV2).container)).toBe('own')
      cleanup()
    }
    for (const p of ['/rival', '/rival/reglas', '/rival/p/ABCDEFGH']) {
      expect(head(portal(p, rivalV2).container)).toBe('swap')
      const logo = screen.getByRole('link', { name: 'RIVAL, inicio' })
      expect(logo.getAttribute('href')).toBe(rivalV2 ? '/rival/hoy' : '/rival')
      cleanup()
    }
    expect(head(portal('/explorar', rivalV2).container)).toBeNull()
    expect(screen.queryByRole('link', { name: 'RIVAL, inicio' })).toBeNull()
  })
})
