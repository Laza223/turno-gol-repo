import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  createStatelessClient: vi.fn(),
  needsTerms: vi.fn(),
  capture: vi.fn(),
}))

vi.mock('@/lib/supabase/stateless', () => ({ createStatelessClient: mocks.createStatelessClient }))
vi.mock('@/modules/players/terms-gate', () => ({ needsTermsAcceptance: mocks.needsTerms }))
vi.mock('@/lib/sentry', () => ({ captureException: mocks.capture }))

import { withAppAuth, withPlayerApp } from '@/server/middleware/with-player-app'

const TOKEN = 'aaa.bbb.ccc'
const PLAYER = { id: 'auth-1', email: 'ana@example.com', app_metadata: {} as object }
const PLAYER_META = { is_player: true, player_id: 'player-1' }

function req(method = 'GET', authorization: string | null = `Bearer ${TOKEN}`): NextRequest {
  return new NextRequest('https://turnogol.test/api/mobile/v1/me', {
    method,
    headers: authorization === null ? {} : { authorization },
  })
}

const handler = vi.fn(async () => NextResponse.json({ ok: true }))

async function code(res: Response): Promise<string> {
  return ((await res.json()) as { error: { code: string } }).error.code
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.createStatelessClient.mockReturnValue({ auth: { getUser: mocks.getUser } })
  mocks.getUser.mockResolvedValue({
    data: { user: { ...PLAYER, app_metadata: PLAYER_META } },
    error: null,
  })
  mocks.needsTerms.mockResolvedValue(false)
})

describe('token', () => {
  it.each([
    ['sin header', null],
    ['sin Bearer', TOKEN],
    ['otro esquema', `Basic ${TOKEN}`],
    ['no es un JWT', 'Bearer abc'],
    ['con basura atrás', `Bearer ${TOKEN} x`],
  ])('%s: 401 sin llamar a Supabase', async (_name, header) => {
    const res = await withPlayerApp(handler)(req('GET', header))
    expect(res.status).toBe(401)
    expect(await code(res)).toBe('AUTH_REQUIRED')
    expect(mocks.createStatelessClient).not.toHaveBeenCalled()
    expect(handler).not.toHaveBeenCalled()
  })

  it.each([401, 403, 404])('token rechazado (%i): 401', async (status) => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { status } })
    const res = await withPlayerApp(handler)(req())
    expect(res.status).toBe(401)
    expect(await code(res)).toBe('AUTH_REQUIRED')
    expect(mocks.getUser).toHaveBeenCalledWith(TOKEN)
  })

  it.each([
    ['sin red', { status: 0 }],
    ['sin status', {}],
    ['500', { status: 500 }],
    ['429', { status: 429 }],
    ['sin error ni usuario', null],
  ])('Supabase falla (%s): 503, nunca 401', async (_name, error) => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error })
    const res = await withPlayerApp(handler)(req())
    expect(res.status).toBe(503)
    expect(await code(res)).toBe('AUTH_UNAVAILABLE')
    expect(mocks.capture).toHaveBeenCalled()
    expect(handler).not.toHaveBeenCalled()
  })
})

describe('jugador', () => {
  it('is_player solo en user_metadata: 403', async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { ...PLAYER, user_metadata: PLAYER_META } },
      error: null,
    })
    const res = await withPlayerApp(handler)(req())
    expect(res.status).toBe(403)
    expect(await code(res)).toBe('PLAYER_REQUIRED')
    expect(handler).not.toHaveBeenCalled()
  })

  it('sin player_id: 403', async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { ...PLAYER, app_metadata: { is_player: true } } },
      error: null,
    })
    const res = await withPlayerApp(handler)(req())
    expect(res.status).toBe(403)
    expect(await code(res)).toBe('PLAYER_REQUIRED')
  })

  it('withAppAuth deja pasar una cuenta sin jugador', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: PLAYER }, error: null })
    const res = await withAppAuth(handler)(req('POST'))
    expect(res.status).toBe(200)
  })

  it('le pasa al handler el jugador de app_metadata', async () => {
    await withPlayerApp(handler)(req())
    expect(handler).toHaveBeenCalledWith(expect.anything(), {
      type: 'player',
      id: 'auth-1',
      playerId: 'player-1',
      email: 'ana@example.com',
    })
  })
})

describe('términos', () => {
  beforeEach(() => mocks.needsTerms.mockResolvedValue(true))

  it('una lectura pasa sin términos', async () => {
    const res = await withPlayerApp(handler)(req('GET'))
    expect(res.status).toBe(200)
  })

  it('una escritura sin términos: 403', async () => {
    const res = await withPlayerApp(handler)(req('POST'))
    expect(res.status).toBe(403)
    expect(await code(res)).toBe('TERMS_REQUIRED')
    expect(mocks.needsTerms).toHaveBeenCalledWith('player-1')
    expect(handler).not.toHaveBeenCalled()
  })

  it('requireTerms: false deja escribir', async () => {
    const res = await withPlayerApp(handler, { requireTerms: false })(req('POST'))
    expect(res.status).toBe(200)
  })
})

it('una excepción del handler da 500 sin filtrar el mensaje', async () => {
  const res = await withPlayerApp(async () => {
    throw new Error('secreto interno')
  })(req())
  expect(res.status).toBe(500)
  expect(await res.text()).not.toContain('secreto interno')
  expect(mocks.capture).toHaveBeenCalled()
})
