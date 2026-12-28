// @vitest-environment happy-dom
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

// RIVAL Fase 1, entrega 4: el puente en la reserva confirmada. Lo que más importa acá es que la
// pantalla de los complejos reales NO cambie: con la lista vacía, para quien no puede armar, fuera
// de la ventana o si la lectura falla, el HTML es el mismo que sin el puente.

const h = vi.hoisted(() => {
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.example.test')
  return {
    extractAuthUser: vi.fn(),
    execute: vi.fn(),
    isRivalEnabled: vi.fn(async () => true),
    isMatchdayEnabled: vi.fn(async () => false),
    canCreateAny: vi.fn(() => false),
    getBookingBridge: vi.fn(),
    captureException: vi.fn(),
  }
})

vi.mock('next/navigation', () => ({
  RedirectType: { push: 'push', replace: 'replace' },
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`)
  },
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/reserva/x/exito',
}))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: h.extractAuthUser }))
vi.mock('@/shared/db/client', () => ({
  withPlayerContext: (_pid: string, fn: (tx: { execute: typeof h.execute }) => unknown) =>
    fn({ execute: h.execute }),
}))
vi.mock('@/modules/rival/rival.flags', () => ({
  isRivalEnabled: h.isRivalEnabled,
  isMatchdayEnabled: h.isMatchdayEnabled,
  canCreateAnyMatchday: h.canCreateAny,
}))
vi.mock('@/modules/rival/matchday.service', () => ({ getBookingBridge: h.getBookingBridge }))
vi.mock('@/lib/sentry', () => ({ captureException: h.captureException }))

import { artDateOf } from '@/shared/time/art-date'
import type { MatchdayPublic } from '@/modules/rival/matchday.types'
import ReservaExitoPage from '@/app/reserva/[bookingId]/exito/page'

const BOOKING_ID = '11111111-2222-4333-8444-555555555555'
const TENANT_ID = '99999999-2222-4333-8444-555555555555'
const params = { params: Promise.resolve({ bookingId: BOOKING_ID }) }

/** Un turno pasado mañana a las 21:00 ART: adentro de la ventana de RIVAL. */
function soon(hoursAhead = 48): { startsAt: string; startsOn: string } {
  const d = new Date(Math.ceil((Date.now() + hoursAhead * 3_600_000) / 3_600_000) * 3_600_000)
  return { startsAt: d.toISOString(), startsOn: artDateOf(d) }
}

function row(when = soon()) {
  return {
    status: 'confirmed',
    tenantId: TENANT_ID,
    startsAt: when.startsAt,
    createdAt: new Date(),
    depositAmount: 0,
    depositStatus: 'not_required',
    priceSnapshot: 1_234_500,
    hidePrices: false,
    courtName: 'Cancha 2',
    courtFormat: 5,
    tenantName: 'Club Norte',
    tenantSlug: 'club-norte',
    address: 'Av. Siempreviva 742',
    city: 'Rosario',
    latitude: null,
    longitude: null,
    timeStart: '21:00:00',
    timeEnd: '22:00:00',
    date: when.startsOn,
    startsOn: when.startsOn,
  }
}

const match: MatchdayPublic = {
  id: '00000000-0000-4000-8000-000000000001',
  code: 'K7M2PQRSTVWX',
  tenantName: 'Club Norte',
  tenantSlug: 'club-norte',
  tenantCity: 'Rosario',
  courtName: 'Cancha 2',
  startsAt: new Date(soon().startsAt),
  format: 5,
  maxStarters: 10,
  startersCount: 4,
  goalkeepersCount: 1,
  benchCount: 0,
  status: 'open',
  bookingState: 'verified',
  kind: 'casual',
  fijoName: null,
  myStatus: 'starter',
  myRole: 'field',
  canManage: true,
}

beforeEach(() => {
  vi.clearAllMocks()
  h.extractAuthUser.mockResolvedValue({
    type: 'player',
    id: 'u1',
    playerId: 'p1',
    email: 'a@b.com',
  })
  h.isRivalEnabled.mockResolvedValue(true)
  h.isMatchdayEnabled.mockResolvedValue(false)
  h.canCreateAny.mockReturnValue(false)
  h.getBookingBridge.mockResolvedValue(null)
})
afterEach(() => cleanup())
afterAll(() => vi.unstubAllEnvs())

/** La pantalla como queda sin el puente (lista vacía): la referencia de "igual que hoy". */
async function baselineHtml(r = row()): Promise<string> {
  h.isMatchdayEnabled.mockResolvedValue(false)
  h.execute.mockResolvedValue([r])
  const { container } = render(await ReservaExitoPage(params))
  const html = container.innerHTML
  cleanup()
  return html
}

const hrefs = () => [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))

describe('la pantalla no cambia', () => {
  it('con el puente apagado no lee RIVAL Fase 1 y el botón de reserva ya apunta a /rival/armar', async () => {
    h.execute.mockResolvedValue([row()])
    render(await ReservaExitoPage(params))
    expect(h.getBookingBridge).not.toHaveBeenCalled()
    expect(
      screen.getByRole('link', { name: 'Armar lista para el grupo' }).getAttribute('href'),
    ).toBe(`/rival/armar?reserva=${BOOKING_ID}`)
    expect(hrefs()).not.toContain(`/rival/nuevo?reserva=${BOOKING_ID}`)
  })

  it('sin permiso para armar, si la lectura falla o fuera de la ventana: el mismo HTML', async () => {
    const base = await baselineHtml()
    h.isMatchdayEnabled.mockResolvedValue(true)

    // Quien no puede armar (ni lista ni Fijo de ese día): el service devuelve null.
    h.getBookingBridge.mockResolvedValueOnce(null)
    let r = render(await ReservaExitoPage(params))
    expect(r.container.innerHTML).toBe(base)
    cleanup()

    // La lectura se cae: se avisa a Sentry y la reserva confirmada sale igual.
    h.getBookingBridge.mockRejectedValueOnce(new Error('db down'))
    r = render(await ReservaExitoPage(params))
    expect(r.container.innerHTML).toBe(base)
    expect(h.captureException).toHaveBeenCalledTimes(1)
    cleanup()

    // Sin partido y el turno fuera de la ventana de RIVAL: no se ofrece armar.
    const far = row(soon(24 * 30))
    const farBase = await baselineHtml(far)
    h.isMatchdayEnabled.mockResolvedValue(true)
    h.execute.mockResolvedValue([far])
    h.getBookingBridge.mockResolvedValueOnce({ kind: 'none' })
    r = render(await ReservaExitoPage(params))
    expect(r.container.innerHTML).toBe(farBase)
  })

  it('RIVAL apagado: ni el puente ni el botón viejo', async () => {
    h.isRivalEnabled.mockResolvedValue(false)
    h.isMatchdayEnabled.mockResolvedValue(true)
    h.execute.mockResolvedValue([row()])
    render(await ReservaExitoPage(params))
    expect(h.getBookingBridge).not.toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: /Armar/ })).toBeNull()
  })
})

describe('los tres estados (lista cargada y puede armar)', () => {
  beforeEach(() => {
    h.isMatchdayEnabled.mockResolvedValue(true)
    h.canCreateAny.mockReturnValue(true)
    h.execute.mockResolvedValue([row()])
  })

  it('sin partido: "Armar lista para el grupo" es el CTA primario y los secundarios quedan abajo', async () => {
    h.getBookingBridge.mockResolvedValue({ kind: 'none' })
    render(await ReservaExitoPage(params))
    expect(h.canCreateAny).toHaveBeenCalledWith('a@b.com')
    expect(h.getBookingBridge).toHaveBeenCalledWith('p1', true, {
      id: BOOKING_ID,
      tenantId: TENANT_ID,
      startsAt: expect.any(Date),
    })
    const armar = screen.getByRole('link', { name: 'Armar lista para el grupo' })
    expect(armar.getAttribute('href')).toBe(`/rival/armar?reserva=${BOOKING_ID}`)
    const hoy = screen.getByRole('link', { name: 'Ver en Hoy' })
    expect(hoy.getAttribute('href')).toBe('/hoy')
    const grupo = screen.getByRole('link', { name: 'Avisar datos del turno por WhatsApp' })
    expect(armar.compareDocumentPosition(grupo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(hrefs()).not.toContain(`/rival/nuevo?reserva=${BOOKING_ID}`)
  })

  it('con partido nuevo: el cupo real, CTA primario "Pasar link por WhatsApp" y "Ver partido"', async () => {
    h.getBookingBridge.mockResolvedValue({ kind: 'matchday', match })
    render(await ReservaExitoPage(params))
    expect(screen.getByText(/4\/10 en cancha · faltan 6/)).toBeTruthy()
    const passEl = screen.getByRole('link', { name: 'Pasar link por WhatsApp' })
    const pass = passEl.getAttribute('href')!
    expect(pass).toMatch(/^https:\/\/wa\.me\/\?text=/)
    const text = decodeURIComponent(pass.split('?text=')[1]!)
    expect(text).toContain('https://app.example.test/rival/p/K7M2PQRSTVWX')
    expect(text).toContain('Ya estamos 4/10')
    expect(text).not.toMatch(/\$/)
    const ver = screen.getByRole('link', { name: 'Ver partido' })
    expect(ver.getAttribute('href')).toBe('/rival/p/K7M2PQRSTVWX')
    expect(passEl.compareDocumentPosition(ver) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver en Hoy' }).getAttribute('href')).toBe('/hoy')
    expect(screen.queryByRole('link', { name: /Armar/ })).toBeNull()
  })

  it('con partido de v1: el link a ese y "Avisar datos del turno por WhatsApp"', async () => {
    h.getBookingBridge.mockResolvedValue({ kind: 'v1', code: 'ABCDEFGH23' })
    render(await ReservaExitoPage(params))
    expect(screen.getByRole('link', { name: 'Ver tu partido' }).getAttribute('href')).toBe(
      '/rival/p/ABCDEFGH23',
    )
    expect(screen.getByRole('link', { name: 'Avisar datos del turno por WhatsApp' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Armar/ })).toBeNull()
  })

  it('con partido, aunque el turno esté fuera de la ventana: se muestra igual', async () => {
    h.execute.mockResolvedValue([row(soon(24 * 30))])
    h.getBookingBridge.mockResolvedValue({ kind: 'v1', code: 'ABCDEFGH23' })
    render(await ReservaExitoPage(params))
    expect(screen.getByRole('link', { name: 'Ver tu partido' })).toBeTruthy()
  })
})
