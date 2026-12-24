import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@supabase/supabase-js'

// `provisionPlayer`: el alta del jugador y sus claims, sin redirect ni cliente de cookies. Lo que la
// web hace con cada resultado (signOut local, redirect a /verify) lo cubren los `auth-callback-*`.

const { getOrCreatePlayer, updateUserById, deleteFactor, warn, error } = vi.hoisted(() => ({
  deleteFactor: vi.fn(),
  getOrCreatePlayer: vi.fn(),
  updateUserById: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/modules/players/player.service', () => ({ getOrCreatePlayer }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ auth: { admin: { updateUserById, mfa: { deleteFactor } } } }),
}))
vi.mock('@/shared/lib/logger', () => ({ logger: { warn, error } }))

import { provisionPlayer } from '@/modules/auth/player-provision.service'

const token = (payload: object) =>
  `e30.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.firma`
const TOKEN = token({ amr: [{ method: 'otp', timestamp: 1 }] })
const OPTS = { agreedTerms: true, termsVersion: 'v1', accessToken: TOKEN }

const fetchMock = vi.fn()

function user(over: Partial<User> = {}): User {
  return {
    id: 'auth-1',
    email: 'tomas@example.com',
    app_metadata: {},
    user_metadata: {},
    ...over,
  } as User
}

beforeEach(() => {
  vi.clearAllMocks()
  getOrCreatePlayer.mockResolvedValue({ id: 'p1', wasCreated: true, hasAgreedTerms: true })
  updateUserById.mockResolvedValue({ error: null })
  deleteFactor.mockResolvedValue({ error: null })
  fetchMock.mockResolvedValue(Response.json({}))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://auth.local')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon')
})

describe('provisionPlayer', () => {
  it('sin email: no_email, sin tocar nada', async () => {
    expect(await provisionPlayer(user({ email: undefined }), OPTS)).toEqual({
      ok: false,
      reason: 'no_email',
    })
    expect(getOrCreatePlayer).not.toHaveBeenCalled()
  })

  it.each([
    ['staff', { staff_user_id: 'su-1' }],
    ['dueño de un complejo', { tenant_id: 't1' }],
    ['super admin', { is_system_admin: true }],
  ])('una cuenta de %s se rechaza: no se le suma el rol de jugador', async (_n, meta) => {
    const r = await provisionPlayer(user({ app_metadata: meta }), OPTS)
    expect(r).toEqual({ ok: false, reason: 'account_conflict' })
    expect(getOrCreatePlayer).not.toHaveBeenCalled()
    expect(updateUserById).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('cuenta nueva: crea el jugador, escribe los claims y avisa que la sesión quedó vieja', async () => {
    const r = await provisionPlayer(user({ app_metadata: { provider: 'email' } }), OPTS)

    expect(r).toEqual({
      ok: true,
      player: { id: 'p1', wasCreated: true, hasAgreedTerms: true },
      claimsUpdated: true,
    })
    expect(updateUserById).toHaveBeenCalledWith('auth-1', {
      app_metadata: { provider: 'email', is_player: true, player_id: 'p1' },
    })
  })

  it('con los claims ya al día no vuelve a escribirlos', async () => {
    const r = await provisionPlayer(
      user({ app_metadata: { is_player: true, player_id: 'p1' } }),
      OPTS,
    )
    expect(r).toMatchObject({ ok: true, claimsUpdated: false })
    expect(updateUserById).not.toHaveBeenCalled()
  })

  it('claims de otro jugador (player_id distinto): los reescribe', async () => {
    const r = await provisionPlayer(
      user({ app_metadata: { is_player: true, player_id: 'viejo' } }),
      OPTS,
    )
    expect(r).toMatchObject({ ok: true, claimsUpdated: true })
  })

  it('si falla la escritura de claims: provision_failed y queda logueado', async () => {
    updateUserById.mockResolvedValue({ error: new Error('auth caído') })
    expect(await provisionPlayer(user(), OPTS)).toEqual({ ok: false, reason: 'provision_failed' })
    expect(error).toHaveBeenCalledWith(
      'No se pudo provisionar al jugador en el callback',
      expect.objectContaining({ authUserId: 'auth-1', error: 'auth caído' }),
    )
  })

  it('si falla el alta del jugador: provision_failed, sin escribir claims', async () => {
    getOrCreatePlayer.mockRejectedValue(new Error('base caída'))
    expect(await provisionPlayer(user(), OPTS)).toEqual({ ok: false, reason: 'provision_failed' })
    expect(updateUserById).not.toHaveBeenCalled()
  })

  describe('la cuenta del jugador queda sin contraseña', () => {
    it('en el alta la descarta con la sesión del propio jugador, antes de escribir los claims', async () => {
      await provisionPlayer(user(), OPTS)

      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit]
      expect(url).toBe('http://auth.local/auth/v1/user')
      expect(init.method).toBe('PUT')
      expect(init.headers).toMatchObject({ authorization: `Bearer ${TOKEN}`, apikey: 'anon' })
      const { password } = JSON.parse(init.body as string) as { password: string }
      expect(password.length).toBeGreaterThanOrEqual(32)
      expect(password.length).toBeLessThanOrEqual(72)
      expect(fetchMock.mock.invocationCallOrder[0]).toBeLessThan(
        updateUserById.mock.invocationCallOrder[0]!,
      )
    })

    it('si no la puede descartar no escribe los claims: el próximo ingreso lo reintenta', async () => {
      fetchMock.mockResolvedValue(Response.json({ error_code: 'x' }, { status: 422 }))

      expect(await provisionPlayer(user(), OPTS)).toEqual({ ok: false, reason: 'provision_failed' })
      expect(updateUserById).not.toHaveBeenCalled()
    })

    it('quita antes el segundo factor, que trabaría el cambio', async () => {
      await provisionPlayer(user({ factors: [{ id: 'f1' }] as User['factors'] }), OPTS)

      expect(deleteFactor).toHaveBeenCalledWith({ userId: 'auth-1', id: 'f1' })
      expect(deleteFactor.mock.invocationCallOrder[0]).toBeLessThan(
        fetchMock.mock.invocationCallOrder[0]!,
      )
    })

    it('si no puede quitar el segundo factor no escribe los claims', async () => {
      deleteFactor.mockResolvedValue({ error: new Error('auth caído') })
      const r = await provisionPlayer(user({ factors: [{ id: 'f1' }] as User['factors'] }), OPTS)

      expect(r).toEqual({ ok: false, reason: 'provision_failed' })
      expect(updateUserById).not.toHaveBeenCalled()
    })

    it('con los claims ya al día no toca nada', async () => {
      await provisionPlayer(user({ app_metadata: { is_player: true, player_id: 'p1' } }), OPTS)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it.each([
      ['contraseña', token({ amr: [{ method: 'password', timestamp: 1 }] })],
      [
        'contraseña, ya refrescada',
        token({ amr: [{ method: 'token_refresh' }, { method: 'password' }] }),
      ],
      ['no se sabe qué (token sin `amr`)', token({ sub: 'auth-1' })],
      ['no se sabe qué (token ilegible)', ''],
    ])('sesión abierta con %s: no da de alta ni toca la cuenta', async (_n, accessToken) => {
      const r = await provisionPlayer(user(), { ...OPTS, accessToken })

      expect(r).toEqual({ ok: false, reason: 'provision_failed' })
      expect(getOrCreatePlayer).not.toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
      expect(updateUserById).not.toHaveBeenCalled()
    })
  })

  it('pasa el consentimiento y la marca de RIVAL solo cuando corresponde', async () => {
    await provisionPlayer(user(), { ...OPTS, agreedTerms: false, termsVersion: 'v9' })
    expect(getOrCreatePlayer.mock.calls[0]![3]).toEqual({
      agreedToTerms: false,
      termsVersion: 'v9',
    })

    await provisionPlayer(user(), { ...OPTS, signupSource: 'rival' })
    expect(getOrCreatePlayer.mock.calls[1]![3]).toEqual({
      agreedToTerms: true,
      termsVersion: 'v1',
      signupSource: 'rival',
    })
  })

  describe('de dónde sale el nombre', () => {
    const nameFor = async (u: Partial<User>) => {
      getOrCreatePlayer.mockClear()
      await provisionPlayer(user(u), OPTS)
      return getOrCreatePlayer.mock.calls[0]!.slice(1, 3)
    }

    it('el que mandó el magic link gana', async () => {
      expect(
        await nameFor({
          user_metadata: { first_name: 'Tomás', last_name: 'Pérez', given_name: 'Otro' },
        }),
      ).toEqual(['Tomás', 'Pérez'])
    })

    it('el perfil de Google (given/family)', async () => {
      expect(await nameFor({ user_metadata: { given_name: 'Ana', family_name: 'Gómez' } })).toEqual(
        ['Ana', 'Gómez'],
      )
    })

    it('el nombre completo, partido en el primer espacio', async () => {
      expect(await nameFor({ user_metadata: { full_name: 'Ana María Gómez' } })).toEqual([
        'Ana',
        'María Gómez',
      ])
    })

    it('sin nada: la parte local del email, y apellido vacío', async () => {
      expect(await nameFor({})).toEqual(['tomas', ''])
    })
  })
})
