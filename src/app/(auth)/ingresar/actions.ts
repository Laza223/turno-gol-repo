'use server'

import { z } from 'zod'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { signInWithGooglePlayer, signInWithPlayerMagicLink } from '@/modules/auth/auth.service'
import { enforce } from '@/shared/rate-limit/apply'
import { sanitizeNext } from '@/lib/safe-redirect'
import { echoFields } from '@/shared/forms/echo'
import { nameFromEmail } from '@/shared/forms/name-from-email'
import { CURRENT_TERMS_VERSION, TERMS_REQUIRED_MESSAGE } from '@/shared/terms'
import {
  buildGoogleTermsCookie,
  GOOGLE_TERMS_COOKIE_NAME,
  GOOGLE_TERMS_COOKIE_TTL_MS,
} from '@/shared/security/google-terms-cookie'

export type PlayerLoginState =
  | { status: 'idle' }
  | { status: 'sent'; email: string }
  | { status: 'error'; message: string; email?: string }

async function callbackOrigin(): Promise<string> {
  return (await headers()).get('origin') ?? process.env.NEXT_PUBLIC_APP_URL ?? ''
}

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ message: 'Ingresá un email válido.' })),
  terms: z.literal('on', { error: TERMS_REQUIRED_MESSAGE }),
})

/**
 * Magic link de ingreso y alta de jugador en `/ingresar`.
 * Crea la cuenta si el email es nuevo (mismo clickwrap +18 y Términos que `/reservar` y RIVAL,
 * ADR-012) para que también funcione desde navegadores embebidos como Instagram, donde Google
 * está bloqueado. Si la cuenta ya existe, `getOrCreatePlayer` conserva su nombre y consentimiento.
 */
export async function playerLoginAction(
  _prev: PlayerLoginState,
  formData: FormData,
): Promise<PlayerLoginState> {
  const { email: tipeado } = echoFields(formData, ['email'] as const)
  const parsed = loginSchema.safeParse({
    email: formData.get('email'),
    terms: formData.get('terms'),
  })
  if (!parsed.success) {
    return {
      status: 'error',
      message: parsed.error.issues[0]?.message ?? 'Ingresá un email válido.',
      email: tipeado,
    }
  }

  const rl = await enforce('authMagicLink', parsed.data.email)
  if (!rl.ok) {
    return { status: 'error', message: 'Demasiados intentos. Esperá un minuto.', email: tipeado }
  }

  const nextRaw = formData.get('next')
  const safeNext = sanitizeNext(typeof nextRaw === 'string' ? nextRaw : null, '/mis-reservas')
  const redirectTo = `${await callbackOrigin()}/api/auth/callback?next=${encodeURIComponent(safeNext)}`

  const result = await signInWithPlayerMagicLink(parsed.data.email, redirectTo, {
    firstName: nameFromEmail(parsed.data.email),
    lastName: '',
    agreedTerms: true,
    termsVersion: CURRENT_TERMS_VERSION,
  })
  if (!result.ok) {
    return {
      status: 'error',
      message: 'No pudimos enviar el email. Probá de nuevo.',
      email: tipeado,
    }
  }
  return { status: 'sent', email: parsed.data.email }
}

/**
 * Google en `/ingresar`: cuando llega `terms=on` (clickwrap del formulario), deja la cookie
 * firmada de términos para que un jugador nuevo no pase por una pantalla extra.
 *
 * También la usa el botón "Usar otra cuenta de Google" de `/verify` (sin `terms=on`, con
 * `select_account=1`): ahí la cookie no se setea y `/aceptar-terminos` sigue actuando si hace falta.
 */
export async function startGoogleLoginFromIngresar(formData: FormData): Promise<void> {
  const nextRaw = formData.get('next')
  const safeNext = sanitizeNext(typeof nextRaw === 'string' ? nextRaw : null)
  const redirectTo = `${await callbackOrigin()}/api/auth/callback?next=${encodeURIComponent(safeNext)}`

  if (formData.get('terms') === 'on') {
    const cookieStore = await cookies()
    // Flags literales en el bloque (los exige `cookie-flags.test.ts`).
    cookieStore.set({
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      name: GOOGLE_TERMS_COOKIE_NAME,
      value: buildGoogleTermsCookie(CURRENT_TERMS_VERSION),
      maxAge: Math.floor(GOOGLE_TERMS_COOKIE_TTL_MS / 1000),
    })
  }

  const result = await signInWithGooglePlayer(redirectTo, {
    selectAccount: formData.get('select_account') === '1',
  })
  if (!result.url) redirect('/ingresar')
  redirect(result.url)
}
