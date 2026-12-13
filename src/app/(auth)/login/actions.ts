'use server'

import { z } from 'zod'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import {
  provisionAndRouteStaff,
  signInWithPassword,
  OrphanedStaffSessionError,
} from '@/modules/auth/auth.service'
import {
  SELLER_HOME_PATH,
  isPlayerAccount,
  isSellerAccount,
} from '@/modules/auth/account-kind'
import { MIN_PASSWORD_LENGTH } from '@/modules/auth/password'
import { SIGNUP_FINISH_PATH } from '@/modules/onboarding/onboarding.steps'
import { enforce } from '@/shared/rate-limit/apply'
import { echoFields } from '@/shared/forms/echo'

const GENERIC = 'Email o contraseña incorrectos.'

const schema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(MIN_PASSWORD_LENGTH),
})

// `success` NO navega desde acá: un `redirect()` server-side en esta Action
// depende de que el navegador aplique el Set-Cookie recién puesto ANTES del
// siguiente GET a la ruta protegida — carrera real en WebKit (Safari/Chrome
// iOS) que dejaba al usuario rebotado a un /login en blanco pese a que el
// login había funcionado (ensayo real 2026-08-15). El componente cliente hace
// `window.location.assign(path)`, una navegación completa sobre la respuesta
// que el browser YA tiene con la cookie aplicada.
export type LoginState =
  | { status: 'idle' }
  | { status: 'error'; message: string; unconfirmedEmail?: string; email?: string }
  | { status: 'success'; path: string }

async function callbackOrigin(): Promise<string> {
  return (await headers()).get('origin') ?? process.env.NEXT_PUBLIC_APP_URL ?? ''
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  // El email se devuelve SIEMPRE que haya error, para no obligar a retipearlo.
  // La contraseña nunca: `echoFields` la bloquea por nombre.
  const { email } = echoFields(formData, ['email'] as const)
  const parsed = schema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  })
  // Respuesta genérica también ante zod inválido: no revela qué campo falló ni si
  // el email existe (§6.2).
  if (!parsed.success) return { status: 'error', message: GENERIC, email }

  const rl = await enforce('authPassword', parsed.data.email)
  if (!rl.ok) {
    return {
      status: 'error',
      message: 'Demasiados intentos. Esperá unos minutos y probá de nuevo.',
      email,
    }
  }

  const result = await signInWithPassword(parsed.data.email, parsed.data.password)
  if (!result.ok) {
    if (result.code === 'email_not_confirmed') {
      return {
        status: 'error',
        message: 'Tenés que confirmar tu email antes de entrar.',
        unconfirmedEmail: parsed.data.email,
        email,
      }
    }
    return { status: 'error', message: GENERIC, email }
  }

  // Un jugador (passwordless por diseño) puede haber fijado una password vía
  // "olvidé mi contraseña" (ese flujo no filtra por tipo de cuenta) e intentar
  // entrar por acá. provisionAndRouteStaff no chequea is_player: sin este
  // corte crearía una fila espuria en staff_users (audit_report.md 3-10).
  // Mismo criterio que extractRealAuthUser (auth.middleware.ts).
  if (isPlayerAccount(result.user)) {
    // `local`: cierra solo la sesión de este intento, no las del jugador en otros dispositivos.
    await (await createClient()).auth.signOut({ scope: 'local' })
    return { status: 'error', message: GENERIC, email }
  }

  // Cambio forzado (contraseña temporal del SuperAdmin): atajo que evita un render
  // del layout. El enforcement real vive también en el layout admin (R8).
  if (result.user.app_metadata?.force_password_change === true) {
    return { status: 'success', path: '/reset-password' }
  }

  // Un super admin (is_system_admin) va directo al panel /super-admin: no es
  // staff de ningún complejo, así que provisionAndRouteStaff lo mandaría a
  // /onboarding (0 tenants). El guard requireSystemAdmin del layout revalida.
  if (result.user.app_metadata?.is_system_admin === true) {
    return { status: 'success', path: '/super-admin' }
  }

  // Un vendedor tampoco es staff: provisionAndRouteStaff le crearía claims de
  // complejo y lo mandaría a /onboarding. Su panel revalida la fila y el flag.
  if (isSellerAccount(result.user.app_metadata ?? {})) {
    return { status: 'success', path: SELLER_HOME_PATH }
  }

  // JWT con staff_user_id huérfano (típicamente reset de DB local sin reseed
  // completo, no un flujo real en operación normal): en vez de dejar que el
  // throw llegue sin manejar a la pantalla de error genérica de Next.js, se
  // cierra la sesión y se le pide reloguearse con el mismo mecanismo de error
  // inline que ya usa este form (GENERIC arriba).
  let path: string
  try {
    ;({ path } = await provisionAndRouteStaff(result.user))
  } catch (err) {
    if (err instanceof OrphanedStaffSessionError) {
      await (await createClient()).auth.signOut({ scope: 'local' })
      return { status: 'error', message: 'Tu sesión expiró, volvé a iniciar sesión.', email }
    }
    throw err
  }
  // Viene del alta pública con un mail que ya tenía cuenta: si todavía no tiene complejo,
  // en vez de arrancar el asistente de cero, se crea el que cargó (lo lee del celular).
  if (path === '/onboarding' && formData.get('next') === SIGNUP_FINISH_PATH) {
    path = SIGNUP_FINISH_PATH
  }
  return { status: 'success', path }
}

// ── Reenvío de confirmación de alta (caso email no confirmado) ──────────────

export type ResendState =
  { status: 'idle' } | { status: 'sent' } | { status: 'error'; message: string }

export async function resendConfirmationAction(
  _prev: ResendState,
  formData: FormData,
): Promise<ResendState> {
  const email = z.string().trim().toLowerCase().pipe(z.email()).safeParse(formData.get('email'))
  if (!email.success) return { status: 'error', message: 'Email inválido.' }

  const rl = await enforce('authMagicLink', email.data)
  if (!rl.ok) {
    return { status: 'error', message: 'Demasiados intentos. Esperá un minuto.' }
  }

  const supabase = await createClient()
  await supabase.auth.resend({
    type: 'signup',
    email: email.data,
    // El `?next=` es ignorado por la rama staff del callback, pero es OBLIGATORIO: da
    // el `?` separador para que confirmation.html concatene `&token_hash=…` sobre
    // `{{ .RedirectTo }}`. Mismo valor y mismo motivo que el alta (register/actions.ts).
    options: {
      emailRedirectTo: `${await callbackOrigin()}/api/auth/callback?next=${encodeURIComponent('/onboarding')}`,
    },
  })
  // Respuesta genérica: confirma siempre, exista o no la cuenta.
  return { status: 'sent' }
}
