import { beforeEach, describe, expect, it, vi } from 'vitest'

// RIVAL Fase 1: las páginas nuevas con la lista de emails vacía, sin sesión y sin permiso para
// armar. La lógica de la base está en `rival-matchday-service-app-role.test.ts`.
const mocks = vi.hoisted(() => ({
  isRivalEnabled: vi.fn(async () => true),
  isMatchdayEnabled: vi.fn(async () => true),
  canCreateAnyMatchday: vi.fn((_email: string | null) => false),
  extractAuthUser: vi.fn(async (): Promise<unknown> => null),
  getArmarOptions: vi.fn(),
  getMatchdayPublic: vi.fn(),
  getMatchdayRoster: vi.fn(async () => []),
  getNicknameDefault: vi.fn(async () => 'Nico'),
  listMyFijos: vi.fn(async (): Promise<unknown[]> => []),
  getRivalWelcomeState: vi.fn(async (): Promise<unknown> => null),
}))

// El guard de términos se prueba en `player-terms-gate.test.ts`: acá el jugador ya los aceptó.
vi.mock('@/modules/players/terms-gate', () => ({
  needsTermsAcceptance: vi.fn(async () => false),
  requireAcceptedTerms: vi.fn(),
  termsGateHref: vi.fn(),
  pathWithQuery: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND')
  }),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }),
}))
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'user-agent': 'test' }),
  cookies: async () => ({ get: () => undefined }),
}))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: mocks.extractAuthUser }))
vi.mock('@/modules/rival/rival.flags', () => ({
  isRivalEnabled: mocks.isRivalEnabled,
  isMatchdayEnabled: mocks.isMatchdayEnabled,
  canCreateAnyMatchday: mocks.canCreateAnyMatchday,
}))
vi.mock('@/modules/rival/fijo.service', () => ({ getRivalCard: vi.fn(async () => null) }))
vi.mock('@/modules/rival/matchday.service', () => ({
  getArmarOptions: mocks.getArmarOptions,
  getMatchdayPublic: mocks.getMatchdayPublic,
  getMatchdayRoster: mocks.getMatchdayRoster,
  getNicknameDefault: mocks.getNicknameDefault,
  listMyFijos: mocks.listMyFijos,
}))
vi.mock('@/modules/rival/rival.service', () => ({
  getRivalWelcomeState: mocks.getRivalWelcomeState,
  getBoardPublishPrefill: vi.fn(),
  getRepeatPrefill: vi.fn(),
  listEligibleTenants: vi.fn(),
  listUpcomingConfirmedBookings: vi.fn(),
  getPublicMatch: vi.fn(),
  getRoster: vi.fn(),
}))
vi.mock('@/app/(player)/rival/matchday-actions', () => ({
  createMatchdayAction: vi.fn(),
  acceptCardAction: vi.fn(),
  joinMatchdayAction: vi.fn(),
  acceptCardAndJoinAction: vi.fn(),
  leaveMatchdayAction: vi.fn(),
  cancelMatchdayAction: vi.fn(),
  findGridBookingAction: vi.fn(),
}))
vi.mock('@/app/(player)/rival/actions', () => ({}))
vi.mock('@/app/(player)/rival/p/[code]/login-actions', () => ({
  sendRivalMagicLinkAction: vi.fn(),
  startGoogleLoginFromRivalAction: vi.fn(),
}))
vi.mock('@/app/(player)/rival/stadium/stadium-font', () => ({
  stadiumDisplayFont: { variable: 'font-test' },
}))

import ArmarPage from '@/app/(player)/rival/armar/page'
import NuevoPartidoPage from '@/app/(player)/rival/nuevo/page'
import RivalCanchaPage from '@/app/(player)/rival/cancha/[code]/page'
import { MatchdayPage } from '@/app/(player)/rival/cancha/[code]/matchday/MatchdayPage'
import { MatchdayUnavailable } from '@/app/(player)/rival/cancha/[code]/matchday/MatchdayUnavailable'

const PLAYER = { type: 'player', playerId: 'p-1', email: 'alguien@example.com' }
const CODE = 'K7M2PQRSTVWX'
const armar = (q: { reserva?: string; fijo?: string; otro?: string } = {}) =>
  ArmarPage({ searchParams: Promise.resolve(q) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.isRivalEnabled.mockResolvedValue(true)
  mocks.isMatchdayEnabled.mockResolvedValue(true)
  mocks.canCreateAnyMatchday.mockReturnValue(false)
  mocks.extractAuthUser.mockResolvedValue(PLAYER)
  mocks.listMyFijos.mockResolvedValue([])
  mocks.getRivalWelcomeState.mockResolvedValue(null)
  mocks.getArmarOptions.mockResolvedValue({
    canCreateAny: false,
    fijos: [],
    booking: null,
    tenants: [],
    nicknameDefault: '',
  })
})

describe('/rival/armar', () => {
  it('lista vacía: 404 sin mirar la sesión ni la base', async () => {
    mocks.isMatchdayEnabled.mockResolvedValue(false)
    await expect(armar()).rejects.toThrow('NOT_FOUND')
    expect(mocks.extractAuthUser).not.toHaveBeenCalled()
    expect(mocks.getArmarOptions).not.toHaveBeenCalled()
  })

  it('sin sesión: al ingreso, con la reserva en la vuelta', async () => {
    mocks.extractAuthUser.mockResolvedValue(null)
    await expect(armar({ reserva: 'r-1' })).rejects.toThrow(
      `REDIRECT:/ingresar?next=${encodeURIComponent('/rival/armar?reserva=r-1')}`,
    )
  })

  it('sin sesión: la vuelta conserva el Fijo y "otro horario"', async () => {
    mocks.extractAuthUser.mockResolvedValue(null)
    await expect(armar({ fijo: 'f-1', otro: '1' })).rejects.toThrow(
      `REDIRECT:/ingresar?next=${encodeURIComponent('/rival/armar?fijo=f-1&otro=1')}`,
    )
    await expect(armar({ fijo: 'f-1' })).rejects.toThrow(
      `REDIRECT:/ingresar?next=${encodeURIComponent('/rival/armar?fijo=f-1')}`,
    )
  })

  it('ni en la lista ni miembro de un Fijo: 404', async () => {
    await expect(armar()).rejects.toThrow('NOT_FOUND')
    expect(mocks.getArmarOptions).toHaveBeenCalledWith('p-1', false, null)
  })

  it('miembro de un Fijo fuera de la lista: entra, sin "armar cualquiera"', async () => {
    mocks.getArmarOptions.mockResolvedValue({
      canCreateAny: false,
      fijos: [{ id: 'f-1' }],
      booking: null,
      tenants: [],
      nicknameDefault: '',
    })
    await expect(armar()).resolves.toBeTruthy()
    expect(mocks.canCreateAnyMatchday).toHaveBeenCalledWith('alguien@example.com')
  })

  it('en la lista: entra aunque no tenga Fijos', async () => {
    mocks.canCreateAnyMatchday.mockReturnValue(true)
    await expect(armar({ reserva: 'r-1' })).resolves.toBeTruthy()
    expect(mocks.getArmarOptions).toHaveBeenCalledWith('p-1', true, 'r-1')
  })
})

describe('/rival/nuevo', () => {
  const nuevo = (q: Record<string, string>) =>
    NuevoPartidoPage({ searchParams: Promise.resolve(q) })

  it('quien puede armar va a /rival/armar, con la reserva', async () => {
    mocks.canCreateAnyMatchday.mockReturnValue(true)
    await expect(nuevo({ reserva: 'r-1' })).rejects.toThrow('REDIRECT:/rival/armar?reserva=r-1')
  })

  it('miembro de un Fijo fuera de la lista se queda en v1 (con el link a su Fijo)', async () => {
    mocks.listMyFijos.mockResolvedValue([{ id: 'f-1' }])
    // `getRivalWelcomeState` null → notFound: llegó a v1 sin redirigir.
    await expect(nuevo({})).rejects.toThrow('NOT_FOUND')
    expect(mocks.getRivalWelcomeState).toHaveBeenCalled()
  })

  it('el link "Armar la fecha de tu Fijo" sale solo para el miembro de un Fijo', async () => {
    // Bienvenida completa: la página dibuja v1 (el form es un Server Component aparte, no se corre).
    mocks.getRivalWelcomeState.mockResolvedValue({
      welcomed: true,
      firstName: 'Nico',
      lastName: 'Pérez',
      position: 'any',
      zone: 'Centro',
    })
    const hasFijoLink = (node: unknown): boolean => {
      if (Array.isArray(node)) return node.some(hasFijoLink)
      if (!node || typeof node !== 'object') return false
      const props = (node as { props?: { href?: unknown; children?: unknown } }).props
      if (!props) return false
      return props.href === '/rival/armar' || hasFijoLink(props.children)
    }
    mocks.listMyFijos.mockResolvedValue([{ id: 'f-1' }])
    expect(hasFijoLink(await nuevo({}))).toBe(true)
    mocks.listMyFijos.mockResolvedValue([])
    expect(hasFijoLink(await nuevo({}))).toBe(false)
  })

  it('con la lista vacía, o repitiendo un partido de v1, se queda en v1', async () => {
    mocks.canCreateAnyMatchday.mockReturnValue(true)
    await expect(nuevo({ desde: 'm-1' })).rejects.toThrow('NOT_FOUND')
    expect(mocks.getRivalWelcomeState).toHaveBeenCalled()
    mocks.isMatchdayEnabled.mockResolvedValue(false)
    await expect(nuevo({})).rejects.toThrow('NOT_FOUND')
    expect(mocks.listMyFijos).not.toHaveBeenCalled()
  })
})

describe('/rival/p/[code] con código de 12', () => {
  const cancha = () =>
    RivalCanchaPage({ params: Promise.resolve({ code: CODE }), searchParams: Promise.resolve({}) })

  it('la ruta reescrita dibuja La cancha', async () => {
    const el = (await cancha()) as { type: unknown }
    expect(el.type).toBe(MatchdayPage)
  })

  it('con el flag `rival` apagado, 404 (como v1)', async () => {
    mocks.isRivalEnabled.mockResolvedValue(false)
    await expect(cancha()).rejects.toThrow('NOT_FOUND')
  })

  it('lista vacía: "no disponible" sin consultar el partido', async () => {
    mocks.isMatchdayEnabled.mockResolvedValue(false)
    const el = (await MatchdayPage({
      code: CODE,
      creado: undefined,
      linkToken: undefined,
      user: null,
    })) as { type: unknown }
    expect(el.type).toBe(MatchdayUnavailable)
    expect(mocks.getMatchdayPublic).not.toHaveBeenCalled()
  })

  it('partido inexistente o complejo oculto: "no disponible"', async () => {
    mocks.getMatchdayPublic.mockResolvedValue(null)
    const el = (await MatchdayPage({
      code: CODE,
      creado: undefined,
      linkToken: undefined,
      user: null,
    })) as { type: unknown }
    expect(el.type).toBe(MatchdayUnavailable)
    expect(mocks.getMatchdayPublic).toHaveBeenCalledWith(CODE, null)
  })
})
