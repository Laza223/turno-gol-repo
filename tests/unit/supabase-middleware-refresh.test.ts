import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  getUser: vi.fn(),
  createServerClient: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('@supabase/ssr', () => ({
  createServerClient: h.createServerClient,
}))
vi.mock('@/lib/sentry', () => ({
  captureMessage: h.captureMessage,
}))

import { refreshSessionCookies, shouldRefreshSessionFromCookies } from '@/lib/supabase/middleware'

function makeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url')
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.sig`
}

function makeBase64Cookie(session: unknown): string {
  return `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`
}

const NOW = 1_700_000_000

beforeEach(() => {
  vi.clearAllMocks()
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
  delete process.env.SESSION_REFRESH_DISABLED
  h.getUser.mockResolvedValue({ data: { user: null }, error: null })
  h.createServerClient.mockReturnValue({
    auth: { getUser: h.getUser },
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('shouldRefreshSessionFromCookies', () => {
  it('sin cookies de sesión de Supabase devuelve false', () => {
    expect(shouldRefreshSessionFromCookies([], NOW)).toBe(false)
    expect(shouldRefreshSessionFromCookies([{ name: 'other', value: '123' }], NOW)).toBe(false)
  })

  it('con JWT vigente por más de 5 minutos (base64 chunked) devuelve false', () => {
    const token = makeJwt({ exp: NOW + 600 })
    const raw = makeBase64Cookie({ access_token: token, refresh_token: 'r' })
    const half = Math.ceil(raw.length / 2)
    expect(
      shouldRefreshSessionFromCookies(
        [
          { name: 'sb-abcdef-auth-token.1', value: raw.slice(half) },
          { name: 'sb-abcdef-auth-token.0', value: raw.slice(0, half) },
        ],
        NOW,
      ),
    ).toBe(false)
  })

  it('con JWT vigente por más de 5 minutos (JSON plano o array) devuelve false', () => {
    const token = makeJwt({ exp: NOW + 301 })
    expect(
      shouldRefreshSessionFromCookies(
        [{ name: 'sb-abcdef-auth-token', value: JSON.stringify({ access_token: token }) }],
        NOW,
      ),
    ).toBe(false)
    expect(
      shouldRefreshSessionFromCookies(
        [{ name: 'sb-abcdef-auth-token', value: JSON.stringify([token, 'r']) }],
        NOW,
      ),
    ).toBe(false)
  })

  it('con JWT por vencer (<= 5 min) o ya vencido devuelve true', () => {
    expect(
      shouldRefreshSessionFromCookies(
        [
          {
            name: 'sb-abcdef-auth-token',
            value: makeBase64Cookie({ access_token: makeJwt({ exp: NOW + 300 }) }),
          },
        ],
        NOW,
      ),
    ).toBe(true)
    expect(
      shouldRefreshSessionFromCookies(
        [
          {
            name: 'sb-abcdef-auth-token',
            value: makeBase64Cookie({ access_token: makeJwt({ exp: NOW - 10 }) }),
          },
        ],
        NOW,
      ),
    ).toBe(true)
  })

  it('con cookie corrupta o JWT sin exp falla hacia refresco (true)', () => {
    expect(
      shouldRefreshSessionFromCookies(
        [{ name: 'sb-abcdef-auth-token', value: 'not-valid-json' }],
        NOW,
      ),
    ).toBe(true)
    expect(
      shouldRefreshSessionFromCookies(
        [
          {
            name: 'sb-abcdef-auth-token',
            value: makeBase64Cookie({ access_token: makeJwt({ sub: 'u1' }) }),
          },
        ],
        NOW,
      ),
    ).toBe(true)
  })

  it('con sesión real >3180 B fragmentada por @supabase/ssr (base64-, .0/.1) devuelve false y no invoca getUser', async () => {
    const nowSec = Math.floor(Date.now() / 1000)
    const token = makeJwt({
      sub: '11111111-1111-4111-8111-111111111111',
      email: 'jugador@turnogol.app',
      role: 'authenticated',
      exp: nowSec + 1800,
      app_metadata: { is_player: true, player_id: '22222222-2222-4222-8222-222222222222' },
    })
    const session = {
      access_token: token,
      refresh_token: 'refresh-token-value',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: nowSec + 1800,
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'jugador@turnogol.app',
        // Padding realista de metadata para superar los 3180 bytes de MAX_CHUNK_SIZE de @supabase/ssr.
        user_metadata: { bio: 'x'.repeat(2400) },
      },
    }
    const encoded = makeBase64Cookie(session)
    expect(encoded.length).toBeGreaterThan(3180)
    const chunk0 = { name: 'sb-abcdefghij-auth-token.0', value: encoded.slice(0, 3180) }
    const chunk1 = { name: 'sb-abcdefghij-auth-token.1', value: encoded.slice(3180) }

    expect(shouldRefreshSessionFromCookies([chunk1, chunk0], nowSec)).toBe(false)

    const req = new NextRequest('https://turnogol.app/dashboard', {
      headers: { cookie: `${chunk0.name}=${chunk0.value}; ${chunk1.name}=${chunk1.value}` },
    })
    const res = await refreshSessionCookies(req, new Headers(req.headers))
    expect(res.status).toBe(200)
    expect(h.createServerClient).not.toHaveBeenCalled()
    expect(h.getUser).not.toHaveBeenCalled()
  })

  it('con hueco en fragmentos numerados (.0 y .2 sin .1) falla hacia refresco (true)', () => {
    const token = makeJwt({ exp: NOW + 1800 })
    const raw = makeBase64Cookie({ access_token: token, refresh_token: 'r' })
    const half = Math.ceil(raw.length / 2)
    expect(
      shouldRefreshSessionFromCookies(
        [
          { name: 'sb-abcdef-auth-token.0', value: raw.slice(0, half) },
          { name: 'sb-abcdef-auth-token.2', value: raw.slice(half) },
        ],
        NOW,
      ),
    ).toBe(true)
  })
})

describe('refreshSessionCookies', () => {
  it('saltea createServerClient y getUser cuando el token está vigente por más de 5 min', async () => {
    const nowSec = Math.floor(Date.now() / 1000)
    const value = makeBase64Cookie({ access_token: makeJwt({ exp: nowSec + 1800 }) })
    const req = new NextRequest('https://turnogol.app/dashboard', {
      headers: { cookie: `sb-ref-auth-token=${value}` },
    })

    const res = await refreshSessionCookies(req, new Headers(req.headers))
    expect(res.status).toBe(200)
    expect(h.createServerClient).not.toHaveBeenCalled()
    expect(h.getUser).not.toHaveBeenCalled()
  })

  it('hace fail-open con timeout cuando getUser() queda colgado', async () => {
    vi.useFakeTimers()
    h.getUser.mockReturnValue(new Promise(() => {}))

    const nowSec = Math.floor(Date.now() / 1000)
    const value = makeBase64Cookie({ access_token: makeJwt({ exp: nowSec + 60 }) })
    const req = new NextRequest('https://turnogol.app/dashboard', {
      headers: { cookie: `sb-ref-auth-token=${value}` },
    })

    const pending = refreshSessionCookies(req, new Headers(req.headers))
    await vi.advanceTimersByTimeAsync(3_100)
    const res = await pending

    expect(res.status).toBe(200)
    expect(h.getUser).toHaveBeenCalledTimes(1)
    expect(h.captureMessage).toHaveBeenCalledTimes(1)
  })
})
