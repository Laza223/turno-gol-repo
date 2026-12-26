import { beforeEach, describe, expect, it, vi } from 'vitest'

// El ingreso de "Voy" en el servidor: flag, `next` de partido, `terms=on`, la cookie de Google y el
// vínculo firmado del mail.

const {
  signInWithGooglePlayer,
  signInWithPlayerMagicLink,
  redirect,
  cookieSet,
  cookieDelete,
  flag,
} = vi.hoisted(() => ({
  signInWithGooglePlayer: vi.fn(),
  signInWithPlayerMagicLink: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
  cookieSet: vi.fn(),
  cookieDelete: vi.fn(),
  flag: vi.fn(async () => true),
}))

vi.mock('@/modules/auth/auth.service', () => ({
  signInWithGooglePlayer,
  signInWithPlayerMagicLink,
}))
vi.mock('@/modules/rival/rival.flags', () => ({ isRivalEnabled: flag }))
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ origin: 'http://localhost:3000' }),
  cookies: async () => ({ get: () => undefined, set: cookieSet, delete: cookieDelete }),
}))
vi.mock('next/navigation', () => ({ redirect, RedirectType: { push: 'push', replace: 'replace' } }))
vi.mock('@/shared/rate-limit', () => ({
  enforce: vi.fn(async () => ({ ok: true })),
  parseClientIp: () => '1.1.1.1',
}))

import {
  sendRivalMagicLinkAction,
  startGoogleLoginFromRivalAction,
} from '@/app/(player)/rival/p/[code]/login-actions'
import { GOOGLE_TERMS_COOKIE_NAME } from '@/shared/security/google-terms-cookie'
import { checkRivalIntent, RIVAL_INTENT_COOKIE_NAME } from '@/shared/security/rival-intent'

const CODE = 'ABCDEFGHJK'
const NEXT = `/rival/p/${CODE}`
const idle = { status: 'idle' } as const

function fd(fields: Record<string, string>): FormData {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}

beforeEach(() => {
  vi.clearAllMocks()
  flag.mockResolvedValue(true)
  vi.stubEnv('IMPERSONATION_COOKIE_SECRET', 'test-secret-at-least-16-chars-long')
  signInWithGooglePlayer.mockResolvedValue({ url: 'https://accounts.google.com/o' })
  signInWithPlayerMagicLink.mockResolvedValue({ ok: true })
})

describe('con el flag apagado', () => {
  it('las dos devuelven error sin tocar cookies, mail ni Google', async () => {
    flag.mockResolvedValue(false)
    const form = fd({ next: NEXT, terms: 'on', email: 'a@example.com' })
    expect(await sendRivalMagicLinkAction(idle, form)).toMatchObject({ status: 'error' })
    expect(await startGoogleLoginFromRivalAction(idle, form)).toMatchObject({ status: 'error' })
    expect(signInWithPlayerMagicLink).not.toHaveBeenCalled()
    expect(signInWithGooglePlayer).not.toHaveBeenCalled()
    expect(cookieSet).not.toHaveBeenCalled()
  })
})

describe('un next que no es de armar, pedir ni un partido', () => {
  it.each([
    '/mis-reservas',
    '/rival/mis-partidos',
    '/rival/fichar/corto',
    '/rival/p/corto',
    '/rival/nuevo/otra-cosa',
    '/rival/partido/no-es-un-uuid',
    'https://evil.com/rival/p/ABCDEFGHJK',
    '',
  ])('da error (%j) y no manda nada', async (next) => {
    const form = fd({ next, terms: 'on', email: 'a@example.com' })
    expect(await sendRivalMagicLinkAction(idle, form)).toMatchObject({ status: 'error' })
    expect(await startGoogleLoginFromRivalAction(idle, form)).toMatchObject({ status: 'error' })
    expect(signInWithPlayerMagicLink).not.toHaveBeenCalled()
    expect(signInWithGooglePlayer).not.toHaveBeenCalled()
    expect(cookieSet).not.toHaveBeenCalled()
  })
})

describe('fichar en un club y activar el aviso', () => {
  const TOKEN = 'ABCDEFGH'.repeat(4)
  const TENANT = '11111111-1111-4111-8111-111111111111'
  it.each([
    [`/rival/fichar/${TOKEN}`, `/rival/fichar/${TOKEN}`],
    ['/rival', '/rival'],
    [`/rival?complejo=${TENANT}`, `/rival?complejo=${TENANT}`],
    ['/rival?complejo=no-es-un-id&x=1', '/rival'],
  ])('%s crea la cuenta por mail y vuelve a %s, sin vínculo', async (next, back) => {
    const form = fd({ next, terms: 'on', email: 'a@example.com' })
    expect(await sendRivalMagicLinkAction(idle, form)).toMatchObject({ status: 'sent' })
    expect(signInWithPlayerMagicLink).toHaveBeenCalledWith(
      'a@example.com',
      `http://localhost:3000/api/auth/callback?next=${encodeURIComponent(back)}`,
      expect.objectContaining({ agreedTerms: true }),
    )
  })
})

describe('sin terms=on', () => {
  it('el mail no se manda', async () => {
    const r = await sendRivalMagicLinkAction(idle, fd({ next: NEXT, email: 'a@example.com' }))
    expect(r).toMatchObject({ status: 'error', field: 'terms' })
    expect(signInWithPlayerMagicLink).not.toHaveBeenCalled()
  })

  it('Google no setea cookies (y borra las viejas) ni redirige', async () => {
    const r = await startGoogleLoginFromRivalAction(idle, fd({ next: NEXT, terms: 'off' }))
    expect(r).toMatchObject({ status: 'error', field: 'terms' })
    expect(cookieSet).not.toHaveBeenCalled()
    expect(cookieDelete).toHaveBeenCalledWith(GOOGLE_TERMS_COOKIE_NAME)
    expect(cookieDelete).toHaveBeenCalledWith(RIVAL_INTENT_COOKIE_NAME)
    expect(signInWithGooglePlayer).not.toHaveBeenCalled()
    expect(redirect).not.toHaveBeenCalled()
  })
})

describe('la cookie de Google', () => {
  it.each([
    ['production', true],
    ['development', false],
  ])('con NODE_ENV=%s sale httpOnly, lax y secure=%s', async (env, secure) => {
    vi.stubEnv('NODE_ENV', env)
    await expect(
      startGoogleLoginFromRivalAction(idle, fd({ next: NEXT, terms: 'on' })),
    ).rejects.toThrow('NEXT_REDIRECT:https://accounts.google.com/o')
    const intent = cookieSet.mock.calls
      .map((c) => c[0] as Record<string, unknown>)
      .find((c) => c.name === RIVAL_INTENT_COOKIE_NAME)
    expect(intent).toMatchObject({ httpOnly: true, sameSite: 'lax', secure, path: '/' })
    expect(checkRivalIntent({ cookieToken: String(intent!.value) }, { code: CODE })).toEqual({
      ok: true,
    })
    expect(signInWithGooglePlayer).toHaveBeenCalledWith(
      `http://localhost:3000/api/auth/callback?next=${encodeURIComponent(NEXT)}`,
    )
  })
})

describe('el mail', () => {
  it('el next lleva ?rival_intent= con un token que verifica para ESE partido y ESE email', async () => {
    const r = await sendRivalMagicLinkAction(
      idle,
      fd({ next: NEXT, terms: 'on', email: 'Ana@Example.com' }),
    )
    expect(r).toMatchObject({ status: 'sent', email: 'ana@example.com' })
    const redirectTo = signInWithPlayerMagicLink.mock.calls[0]![1] as string
    const next = new URL(redirectTo).searchParams.get('next')!
    const url = new URL(next, 'http://localhost')
    expect(url.pathname).toBe(NEXT)
    const token = url.searchParams.get('rival_intent')!
    const check = (email: string, code: string) =>
      checkRivalIntent({ linkToken: token, email }, { code })
    expect(check('ana@example.com', CODE)).toEqual({ ok: true })
    expect(check('otra@example.com', CODE)).toMatchObject({ ok: false })
    expect(check('ana@example.com', 'ZZZZZZZZZZ')).toMatchObject({ ok: false })
  })
})

describe('armar y pedir sumarme: crean la cuenta pero no se auto-envían', () => {
  const MATCH_ID = '3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'

  it.each([
    ['/rival/nuevo', '/rival/nuevo'],
    ['/rival/nuevo?x=1', '/rival/nuevo'],
    [`/rival/partido/${MATCH_ID}`, `/rival/partido/${MATCH_ID}`],
    [`/rival/partido/${MATCH_ID}?y=2`, `/rival/partido/${MATCH_ID}`],
  ])(
    'el mail de %s vuelve a %s SIN vínculo firmado y con el consentimiento +18',
    async (raw, back) => {
      const r = await sendRivalMagicLinkAction(
        idle,
        fd({ next: raw, terms: 'on', email: 'ana@example.com' }),
      )
      expect(r).toMatchObject({ status: 'sent', email: 'ana@example.com' })
      const [email, redirectTo, signup] = signInWithPlayerMagicLink.mock.calls[0]!
      expect(email).toBe('ana@example.com')
      expect(new URL(redirectTo as string).searchParams.get('next')).toBe(back)
      expect(signup).toMatchObject({ agreedTerms: true })
    },
  )

  it('sin terms=on el mail tampoco sale', async () => {
    const r = await sendRivalMagicLinkAction(
      idle,
      fd({ next: '/rival/nuevo', email: 'a@example.com' }),
    )
    expect(r).toMatchObject({ status: 'error', field: 'terms' })
    expect(signInWithPlayerMagicLink).not.toHaveBeenCalled()
  })

  it('Google setea la cookie de términos pero NO la del vínculo del partido', async () => {
    await expect(
      startGoogleLoginFromRivalAction(idle, fd({ next: '/rival/nuevo', terms: 'on' })),
    ).rejects.toThrow('NEXT_REDIRECT:https://accounts.google.com/o')
    const names = cookieSet.mock.calls.map((c) => (c[0] as Record<string, unknown>).name)
    expect(names).toEqual([GOOGLE_TERMS_COOKIE_NAME])
    expect(signInWithGooglePlayer).toHaveBeenCalledWith(
      `http://localhost:3000/api/auth/callback?next=${encodeURIComponent('/rival/nuevo')}`,
    )
  })

  it('"Voy" sigue llevando el vínculo: la cookie del partido se setea', async () => {
    await expect(
      startGoogleLoginFromRivalAction(idle, fd({ next: NEXT, terms: 'on' })),
    ).rejects.toThrow('NEXT_REDIRECT')
    const names = cookieSet.mock.calls.map((c) => (c[0] as Record<string, unknown>).name)
    expect(names).toEqual([GOOGLE_TERMS_COOKIE_NAME, RIVAL_INTENT_COOKIE_NAME])
  })
})

describe('RIVAL Fase 1: partido de 12 símbolos', () => {
  const MD = 'ABCDEFGH23KM'

  it('Google: la cookie lleva el rol de ?rol=arquero y vuelve al partido sin query', async () => {
    await expect(
      startGoogleLoginFromRivalAction(
        idle,
        fd({ next: `/rival/p/${MD}?rol=arquero`, terms: 'on' }),
      ),
    ).rejects.toThrow('NEXT_REDIRECT:https://accounts.google.com/o')
    const intent = cookieSet.mock.calls
      .map((c) => c[0] as Record<string, unknown>)
      .find((c) => c.name === RIVAL_INTENT_COOKIE_NAME)
    expect(checkRivalIntent({ cookieToken: String(intent!.value) }, { code: MD })).toEqual({
      ok: true,
      role: 'goalkeeper',
    })
    expect(signInWithGooglePlayer).toHaveBeenCalledWith(
      `http://localhost:3000/api/auth/callback?next=${encodeURIComponent(`/rival/p/${MD}`)}`,
    )
  })

  it('el mail: sin ?rol el vínculo es de jugador', async () => {
    await sendRivalMagicLinkAction(
      idle,
      fd({ next: `/rival/p/${MD}`, terms: 'on', email: 'a@b.co' }),
    )
    const redirectTo = signInWithPlayerMagicLink.mock.calls[0]![1] as string
    const next = new URL(new URL(redirectTo).searchParams.get('next')!, 'http://localhost')
    expect(next.pathname).toBe(`/rival/p/${MD}`)
    const token = next.searchParams.get('rival_intent')!
    expect(checkRivalIntent({ linkToken: token, email: 'a@b.co' }, { code: MD })).toEqual({
      ok: true,
      role: 'field',
    })
  })

  it('"Reclamar mi lugar": ?reclamar=1 viaja firmado (mail y Google) y vuelve sin query', async () => {
    await sendRivalMagicLinkAction(
      idle,
      fd({ next: `/rival/p/${MD}?reclamar=1&rol=arquero`, terms: 'on', email: 'a@b.co' }),
    )
    const redirectTo = signInWithPlayerMagicLink.mock.calls[0]![1] as string
    const next = new URL(new URL(redirectTo).searchParams.get('next')!, 'http://localhost')
    expect(next.pathname).toBe(`/rival/p/${MD}`)
    expect(next.searchParams.get('reclamar')).toBeNull()
    const token = next.searchParams.get('rival_intent')!
    expect(checkRivalIntent({ linkToken: token, email: 'a@b.co' }, { code: MD })).toEqual({
      ok: true,
      claim: true,
    })

    await expect(
      startGoogleLoginFromRivalAction(idle, fd({ next: `/rival/p/${MD}?reclamar=1`, terms: 'on' })),
    ).rejects.toThrow('NEXT_REDIRECT:https://accounts.google.com/o')
    const intent = cookieSet.mock.calls
      .map((c) => c[0] as Record<string, unknown>)
      .find((c) => c.name === RIVAL_INTENT_COOKIE_NAME)
    expect(checkRivalIntent({ cookieToken: String(intent!.value) }, { code: MD })).toEqual({
      ok: true,
      claim: true,
    })
  })

  it('un código de 10 (v1) no lleva el reclamo aunque venga ?reclamar=1', async () => {
    const V1 = 'ABCDEFGH23'
    await sendRivalMagicLinkAction(
      idle,
      fd({ next: `/rival/p/${V1}?reclamar=1`, terms: 'on', email: 'a@b.co' }),
    )
    const redirectTo = signInWithPlayerMagicLink.mock.calls[0]![1] as string
    const next = new URL(new URL(redirectTo).searchParams.get('next')!, 'http://localhost')
    const token = next.searchParams.get('rival_intent')!
    expect(checkRivalIntent({ linkToken: token, email: 'a@b.co' }, { code: V1 })).toEqual({
      ok: true,
    })
  })

  it('11 o 13 símbolos no son un partido', async () => {
    for (const bad of ['ABCDEFGH23K', 'ABCDEFGH23KMN']) {
      const r = await sendRivalMagicLinkAction(
        idle,
        fd({ next: `/rival/p/${bad}`, terms: 'on', email: 'a@b.co' }),
      )
      expect(r).toMatchObject({ status: 'error' })
    }
  })
})
