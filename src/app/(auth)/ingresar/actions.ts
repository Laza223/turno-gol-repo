'use server'

import { z } from 'zod'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { signInWithPlayerMagicLink, signInWithGooglePlayer } from '@/modules/auth/auth.service'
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

/**
 * Puerta única por email para jugadores (/ingresar): sirve tanto para cuentas existentes como para
 * altas nuevas, con clickwrap +18 y términos inline (`terms=on`, igual que LoginGate) para evitar
 * el salto extra por `/aceptar-terminos`.
 */
export async function playerLoginAction(
  _prev: PlayerLoginState,
  formData: FormData,
): Promise<PlayerLoginState> {
  const { email: tipeado } = echoFields(formData, ['email'] as const)
  const email = z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ message: 'Ingresá un email válido' }))
    .safeParse(formData.get('email'))
  if (!email.success)
    return { status: 'error', message: 'Ingresá un email válido.', email: tipeado }

  if (formData.get('terms') !== 'on') {
    return { status: 'error', message: TERMS_REQUIRED_MESSAGE, email: tipeado }
  }

  const rl = await enforce('authMagicLink', email.data)
  if (!rl.ok) {
    return { status: 'error', message: 'Demasiados intentos. Esperá un minuto.', email: tipeado }
  }

  const nextRaw = formData.get('next')
  const safeNext = sanitizeNext(typeof nextRaw === 'string' ? nextRaw : null, '/hoy')
  const redirectTo = `${await callbackOrigin()}/api/auth/callback?next=${encodeURIComponent(safeNext)}`
  const result = await signInWithPlayerMagicLink(email.data, redirectTo, {
    firstName: nameFromEmail(email.data),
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
  return { status: 'sent', email: email.data }
}

/**
 * Google en /ingresar: cuando llega desde el formulario con clickwrap (`terms=on`), setea la cookie
 * firmada de términos para que un jugador nuevo entre directo sin pasar por `/aceptar-terminos`.
 *
 * También la usa el botón "Usar otra cuenta de Google" de /verify (sin `terms`, con
 * `select_account=1`): borra cualquier cookie previa para no heredar un consentimiento viejo.
 */
export async function startGoogleLoginFromIngresar(formData: FormData): Promise<void> {
  const nextRaw = formData.get('next')
  const safeNext = sanitizeNext(typeof nextRaw === 'string' ? nextRaw : null, '/hoy')
  const redirectTo = `${await callbackOrigin()}/api/auth/callback?next=${encodeURIComponent(safeNext)}`

  const cookieStore = await cookies()
  if (formData.get('terms') === 'on') {
    cookieStore.set({
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      name: GOOGLE_TERMS_COOKIE_NAME,
      value: buildGoogleTermsCookie(CURRENT_TERMS_VERSION),
      maxAge: Math.floor(GOOGLE_TERMS_COOKIE_TTL_MS / 1000),
    })
  } else {
    cookieStore.delete(GOOGLE_TERMS_COOKIE_NAME)
  }

  const result = await signInWithGooglePlayer(redirectTo, {
    selectAccount: formData.get('select_account') === '1',
  })
  if (!result.url) redirect('/ingresar')
  redirect(result.url)
}
