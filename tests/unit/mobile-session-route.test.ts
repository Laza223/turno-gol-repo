import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  guard: vi.fn(),
  provision: vi.fn(),
  getAppPlayer: vi.fn(),
  track: vi.fn(),
  secure: vi.fn(),
}))

vi.mock('@/lib/supabase/stateless', () => ({
  createStatelessClient: () => ({ auth: { getUser: mocks.getUser } }),
}))
vi.mock('@/modules/players/terms-gate', () => ({ needsTermsAcceptance: vi.fn() }))
vi.mock('@/shared/rate-limit/route-guard', () => ({ guard: mocks.guard }))
vi.mock('@/modules/auth/player-provision.service', () => ({ provisionPlayer: mocks.provision }))
vi.mock('@/modules/auth/unclaimed-account', () => ({ secureUnclaimedAccount: mocks.secure }))
vi.mock('@/modules/players/app-player.service', () => ({ getAppPlayer: mocks.getAppPlayer }))
vi.mock('@/shared/observability', () => ({ track: { auth: mocks.track } }))

import { POST } from '@/app/api/mobile/v1/session/route'
import { CURRENT_TERMS_VERSION } from '@/shared/terms'

const AUTH_USER = {
  id: 'auth-1',
  email: 'ana@example.com',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { is_player: true },
}
const PLAYER = {
  id: '5b0f4f1e-6f3a-4a39-9a55-2f1d3c4b5a69',
  email: 'ana@example.com',
  firstName: 'ana',
  lastName: '',
  phone: null,
  termsAccepted: false,
}

const req = () =>
  new NextRequest('https://turnogol.test/api/mobile/v1/session', {
    method: 'POST',
    headers: { authorization: 'Bearer aaa.bbb.ccc' },
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getUser.mockResolvedValue({ data: { user: AUTH_USER }, error: null })
  mocks.guard.mockResolvedValue(null)
  mocks.secure.mockResolvedValue(true)
  mocks.provision.mockResolvedValue({ ok: true, player: { id: PLAYER.id }, claimsUpdated: true })
  mocks.getAppPlayer.mockResolvedValue(PLAYER)
})

describe('POST /api/mobile/v1/session', () => {
  it('da de alta sin aceptar términos y devuelve el jugador', async () => {
    const res = await POST(req())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ data: { player: PLAYER } })
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(mocks.provision).toHaveBeenCalledWith(AUTH_USER, {
      accessToken: 'aaa.bbb.ccc',
      agreedTerms: false,
      termsVersion: CURRENT_TERMS_VERSION,
    })
    expect(mocks.guard).toHaveBeenCalledWith('mobileSession', 'auth-1')
    expect(mocks.track).toHaveBeenCalledWith('player.login', { playerId: PLAYER.id })
  })

  it.each([
    ['account_conflict', 409, 'ACCOUNT_CONFLICT'],
    ['no_email', 400, 'EMAIL_REQUIRED'],
    ['provision_failed', 503, 'SESSION_FAILED'],
  ])('%s: %i %s', async (reason, status, code) => {
    mocks.provision.mockResolvedValue({ ok: false, reason })
    const res = await POST(req())
    expect(res.status).toBe(status)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code)
    expect(mocks.track).not.toHaveBeenCalled()
  })

  it('dueño a mitad del alta (mail y contraseña, sin marca de jugador): 409 sin darlo de alta', async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { ...AUTH_USER, user_metadata: { first_name: 'Ana' } } },
      error: null,
    })
    const res = await POST(req())
    expect(res.status).toBe(409)
    expect(mocks.provision).not.toHaveBeenCalled()
    expect(mocks.secure).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'auth-1' }),
      'aaa.bbb.ccc',
    )
  })

  it('la cuenta que se rechaza y no se puede asegurar: 503', async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { ...AUTH_USER, user_metadata: {} } },
      error: null,
    })
    mocks.secure.mockResolvedValue(false)
    expect((await POST(req())).status).toBe(503)
  })

  it.each([['google'], ['apple']])(
    'cuenta nueva de %s, sin marca: se da de alta',
    async (provider) => {
      mocks.getUser.mockResolvedValue({
        data: {
          user: {
            ...AUTH_USER,
            app_metadata: { provider, providers: [provider] },
            user_metadata: { name: 'Ana' },
          },
        },
        error: null,
      })
      expect((await POST(req())).status).toBe(200)
    },
  )

  it('jugador no encontrado: 404', async () => {
    mocks.getAppPlayer.mockResolvedValue(null)
    const res = await POST(req())
    expect(res.status).toBe(404)
  })

  it('límite: 429 sin dar de alta', async () => {
    mocks.guard.mockResolvedValue(NextResponse.json({}, { status: 429 }))
    const res = await POST(req())
    expect(res.status).toBe(429)
    expect(mocks.provision).not.toHaveBeenCalled()
  })
})
