// @vitest-environment happy-dom
//
// La page de /ingresar con React real. El panel de "enviado", el reenvío y el corte de red
// viven en ingresar-resend.test.tsx.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ userAgent: '' }))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

const searchStr = vi.fn(() => '')
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(searchStr()),
}))

vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'user-agent': mocks.userAgent }),
}))

vi.mock('@/app/(auth)/ingresar/actions', () => ({
  playerLoginAction: vi.fn(),
  startGoogleLoginFromIngresar: vi.fn(),
}))

import IngresarPage from '@/app/(auth)/ingresar/page'

const INSTAGRAM_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 Instagram 340.0.0.18.109 (iPhone14,5; iOS 17_5; es_AR)'

beforeEach(() => {
  searchStr.mockReturnValue('')
  mocks.userAgent = ''
})
afterEach(cleanup)

const renderPage = async () => render(await IngresarPage())
const buttonNames = () =>
  screen
    .getAllByRole('button')
    .filter((b) => !b.closest('header'))
    .map((b) => b.textContent)

describe('IngresarPage — acceso jugador', () => {
  it('renderiza el form de email con el submit "Mandame el link"', async () => {
    await renderPage()
    expect(screen.getByLabelText(/email/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /mandame el link/i })).toBeTruthy()
  })

  it('monta la hoja sobre la cancha nocturna: marcador portal-glass, tema propio y campo 16px', async () => {
    const { container } = await renderPage()
    const frame = container.querySelector('[data-auth-frame]')
    expect(frame?.hasAttribute('data-portal-glass')).toBe(true)
    expect(frame?.classList.contains('dark')).toBe(false)
    expect(frame?.getAttribute('style')).toBeNull()
    expect(container.querySelector('.ig-login__hero')).not.toBeNull()
    expect(container.querySelector('.ig-login__sheet')).not.toBeNull()
    const title = screen.getByRole('heading', { level: 1, name: 'Tu partido arranca acá.' })
    expect(title.className).toMatch(/\big-login__title\b/)
    const email = screen.getByLabelText(/email/i)
    expect(email.className).toMatch(/\big-login__input\b/)
  })

  it('muestra el aviso de cuenta eliminada con ?deleted=1', async () => {
    searchStr.mockReturnValue('deleted=1')
    await renderPage()
    expect(screen.getByText(/tu cuenta fue eliminada/i)).toBeTruthy()
  })

  it('muestra clickwrap +18 con link a Términos y condiciones', async () => {
    await renderPage()
    const link = screen.getByRole('link', { name: /Términos y condiciones/i })
    expect(link.getAttribute('href')).toBe('/terminos')
    expect(screen.getByText(/mayor de 18 años/i)).toBeTruthy()
  })

  it('en un navegador común va primero Google; en el de Instagram, el email y después un Google que abre el navegador', async () => {
    mocks.userAgent =
      'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36'
    await renderPage()
    expect(buttonNames()).toEqual(['Continuar con Google', 'Mandame el link'])
    expect(screen.queryByText('Te abrimos tu navegador para que entres con Google.')).toBeNull()
    cleanup()

    mocks.userAgent = INSTAGRAM_UA
    await renderPage()
    expect(buttonNames()).toEqual(['Mandame el link', 'Continuar con Google'])
    expect(screen.getByText('Te abrimos tu navegador para que entres con Google.')).toBeTruthy()
  })
})

describe('IngresarPage — copy según el destino (next)', () => {
  const h1 = () => screen.getByRole('heading', { level: 1 }).textContent

  it('next=/rival/mis-partidos: "Entrá a tus partidos." con clickwrap inline', async () => {
    const node = await IngresarPage({
      searchParams: Promise.resolve({ next: '/rival/mis-partidos' }),
    })
    render(node)
    expect(h1()).toBe('Entrá a tus partidos.')
    expect(screen.getByRole('link', { name: /Términos y condiciones/i })).toBeTruthy()
  })

  it('next=/rival/tablon: "Entrá a RIVAL."', async () => {
    render(await IngresarPage({ searchParams: Promise.resolve({ next: '/rival/tablon' }) }))
    expect(h1()).toBe('Entrá a RIVAL.')
  })

  it.each([
    undefined,
    '/mis-reservas',
    '/rivalidad',
    '//evil.com',
    'https://evil.com',
    '/\\evil.com',
  ])('next=%s no activa RIVAL: sigue "Tu partido arranca acá."', async (next) => {
    render(await IngresarPage({ searchParams: Promise.resolve({ next }) }))
    expect(h1()).toBe('Tu partido arranca acá.')
  })

  it('un next repetido (array) tampoco activa RIVAL', async () => {
    render(await IngresarPage({ searchParams: Promise.resolve({ next: ['/rival/tablon', '/x'] }) }))
    expect(h1()).toBe('Tu partido arranca acá.')
  })
})
