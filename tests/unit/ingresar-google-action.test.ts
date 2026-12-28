import { beforeEach, describe, expect, it, vi } from 'vitest'

// "Usar otra cuenta de Google" (/verify) reutiliza la action de /ingresar y le
// suma un campo oculto: el selector de cuentas lo pide SOLO ese botón.
// Con `terms=on` (desde `/ingresar`), además deja la cookie de términos para
// evitar una pantalla extra en cuentas nuevas.

const {
  signInWithGooglePlayer,
  signInWithPlayerMagicLink,
  redirect,
  cookieSet,
  cookieDelete,
  enforce,
} = vi.hoisted(() => ({
  signInWithGooglePlayer: vi.fn(),
  signInWithPlayerMagicLink: vi.fn(),
  redirect: vi.fn(),
  cookieSet: vi.fn(),
  cookieDelete: vi.fn(),
  enforce: vi.fn(async () => ({ ok: true })),
}))

vi.mock('@/modules/auth/auth.service', () => ({
  signInWithGooglePlayer,
  signInWithPlayerMagicLink,
}))
vi.mock('next/headers', () => ({
  headers: () => new Headers({ origin: 'http://localhost:3000' }),
  cookies: async () => ({ set: cookieSet, delete: cookieDelete }),
}))
vi.mock('next/navigation', () => ({ redirect }))
vi.mock('@/shared/rate-limit/apply', () => ({ enforce }))
vi.mock('@/shared/security/google-terms-cookie', () => ({
  GOOGLE_TERMS_COOKIE_NAME: 'tg_google_terms',
  GOOGLE_TERMS_COOKIE_TTL_MS: 600_000,
  buildGoogleTermsCookie: () => 'signed-terms-cookie',
}))

import { playerLoginAction, startGoogleLoginFromIngresar } from '@/app/(auth)/ingresar/actions'

function fd(fields: Record<string, string>): FormData {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}

beforeEach(() => {
  vi.clearAllMocks()
  signInWithGooglePlayer.mockResolvedValue({ url: 'https://accounts.google.com/o' })
  signInWithPlayerMagicLink.mockResolvedValue({ ok: true })
  enforce.mockResolvedValue({ ok: true })
})

describe('startGoogleLoginFromIngresar', () => {
  it.each([
    ['select_account=1 -> pide el selector de cuentas', { select_account: '1' }, true],
    ['sin el campo (login normal) -> igual que siempre', {}, false],
  ])('%s', async (_name, extra, selectAccount) => {
    await startGoogleLoginFromIngresar(fd({ next: '/club-x/reservar?court=1', ...extra }))

    expect(signInWithGooglePlayer).toHaveBeenCalledWith(
      'http://localhost:3000/api/auth/callback?next=%2Fclub-x%2Freservar%3Fcourt%3D1',
      { selectAccount },
    )
    expect(cookieDelete).toHaveBeenCalledWith('tg_google_terms')
    expect(redirect).toHaveBeenCalledWith('https://accounts.google.com/o')
  })

  it('con terms=on setea la cookie firmada de términos para evitar /aceptar-terminos', async () => {
    await startGoogleLoginFromIngresar(fd({ next: '/hoy', terms: 'on' }))
    expect(cookieSet).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'tg_google_terms',
        value: 'signed-terms-cookie',
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
      }),
    )
    expect(redirect).toHaveBeenCalledWith('https://accounts.google.com/o')
  })
})

describe('playerLoginAction — puerta única con alta +18 inline', () => {
  it('envía magic link con alta automática y consentimiento +18, default next=/hoy', async () => {
    const res = await playerLoginAction(
      { status: 'idle' },
      fd({ email: '  NUEVO@Ejemplo.com ', terms: 'on' }),
    )
    expect(res).toEqual({ status: 'sent', email: 'nuevo@ejemplo.com' })
    expect(signInWithPlayerMagicLink).toHaveBeenCalledWith(
      'nuevo@ejemplo.com',
      'http://localhost:3000/api/auth/callback?next=%2Fhoy',
      expect.objectContaining({
        agreedTerms: true,
        firstName: 'Nuevo',
        lastName: '',
      }),
    )
  })

  it('sin terms=on rechaza antes de mandar el email', async () => {
    const res = await playerLoginAction({ status: 'idle' }, fd({ email: 'nuevo@example.com' }))
    expect(res.status).toBe('error')
    expect(signInWithPlayerMagicLink).not.toHaveBeenCalled()
  })
})
