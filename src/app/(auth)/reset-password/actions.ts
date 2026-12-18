'use server'

import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { passwordSchema } from '@/modules/auth/password'
import { touchStaffLastLogin } from '@/modules/auth/auth.service'
import { captureException } from '@/lib/sentry'
import { getImpersonationSession } from '@/modules/auth/impersonation.server'
import { SELLER_HOME_PATH, isSellerAccount } from '@/modules/auth/account-kind'

// `success` NO navega desde acá — mismo motivo que login/actions.ts: un
// redirect() server-side depende de que el navegador aplique el Set-Cookie
// recién puesto antes del siguiente GET, carrera real en WebKit móvil. El
// cliente hace `window.location.assign(path)` sobre la respuesta que ya
// tiene la cookie aplicada.
export type ResetState =
  | { status: 'idle' }
  | { status: 'error'; message: string }
  | { status: 'success'; path: string }

const schema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Las contraseñas no coinciden.',
  })

/**
 * Fija la nueva contraseña. Sirve a dos casos (spec §4.4):
 *  1) Recovery (link de "olvidé mi contraseña") — sesión recovery activa.
 *  2) Cambio forzado (tras reset del SuperAdmin) — limpia force_password_change.
 * Requiere una sesión activa (recovery o login con temp). Éxito → /dashboard
 * (el vendedor, a /vendedor).
 */
export async function resetPasswordAction(
  _prev: ResetState,
  formData: FormData,
): Promise<ResetState> {
  const parsed = schema.safeParse({
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  })
  if (!parsed.success) {
    return { status: 'error', message: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }
  }

  // Mismo patrón que updateUserEmailAction (settings/perfil/actions.ts):
  // supabase.auth.updateUser() actúa sobre la sesión REAL de cookies, que
  // durante una impersonación es la del SuperAdmin, no la del tenant
  // impersonado. Esta pantalla es alcanzable escribiendo la URL a mano
  // mientras impersona (no hay link ni CTA que lleve acá en ese estado); sin
  // este bloqueo se terminaría cambiando la contraseña de la cuenta más
  // privilegiada del sistema en vez de la del tenant.
  if (await getImpersonationSession()) {
    return {
      status: 'error',
      message: 'No podés cambiar contraseñas mientras estás impersonando un complejo.',
    }
  }

  const supabase = await createClient()
  const { data, error: getErr } = await supabase.auth.getUser()
  if (getErr || !data?.user) {
    return {
      status: 'error',
      message:
        'El link expiró o la sesión no es válida. Pedí uno nuevo desde "Olvidé mi contraseña".',
    }
  }
  const user = data.user

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
  if (error) {
    if (error.code === 'same_password') {
      return { status: 'error', message: 'Esa ya es tu contraseña actual. Elegí una diferente.' }
    }
    if (error.code === 'weak_password') {
      return {
        status: 'error',
        message:
          'Esa contraseña es fácil de adivinar o está en una base de datos de filtraciones conocidas. Probá con otra.',
      }
    }
    captureException(error)
    return { status: 'error', message: 'No pudimos actualizar la contraseña. Probá de nuevo.' }
  }

  // Quien recupera la cuenta echa a las demás sesiones: si alguien ocupó este mail
  // antes de que el dueño real lo confirmara, pierde el acceso. Best-effort.
  try {
    const { error: signOutErr } = await supabase.auth.signOut({ scope: 'others' })
    if (signOutErr)
      captureException(signOutErr, { tags: { flow: 'reset_password_signout_others' } })
  } catch (err) {
    captureException(err, { tags: { flow: 'reset_password_signout_others' } })
  }

  // Cambio forzado: limpiar el flag (null = delete en GoTrue) y refrescar la
  // sesión para que el próximo request entre sin el redirect a /reset-password.
  if (user.app_metadata?.force_password_change === true) {
    const admin = createAdminClient()
    await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, force_password_change: null, staff_invited: null },
    })
    await supabase.auth.refreshSession()
    // Recién ahora el invitado terminó el alta: deja de figurar "pendiente".
    const staffUserId = user.app_metadata?.staff_user_id
    if (typeof staffUserId === 'string') await touchStaffLastLogin(staffUserId)
  }

  // El vendedor no tiene panel de complejo: vuelve al suyo.
  const path = isSellerAccount(user.app_metadata ?? {}) ? SELLER_HOME_PATH : '/dashboard'
  return { status: 'success', path }
}
