import { createAdminClient } from '@/lib/supabase/admin'
import { captureException } from '@/lib/sentry'
import { hasStaffOrAdminClaims } from '@/modules/auth/account-kind'

/**
 * Borra la cuenta de acceso (Supabase Auth: mail e identidades de Google) de un
 * jugador que eliminó su cuenta. No se puede deshacer. Es un efecto externo: va
 * DESPUÉS del commit de `anonymizePlayer`. Idempotente: si ya no existe, está hecho.
 *
 * Nunca borra una cuenta con claims de staff o superadmin: con ella se entra a un
 * panel. Devuelve `false` si no se pudo borrar, para que quien llama deje reintentar.
 */
export async function deletePlayerAuthAccount(authUserId: string): Promise<boolean> {
  try {
    const admin = createAdminClient().auth.admin
    const found = await admin.getUserById(authUserId)
    if (found.error) {
      if (found.error.status === 404) return true
      throw found.error
    }
    if (hasStaffOrAdminClaims(found.data.user.app_metadata ?? {})) {
      captureException(new Error('Baja de jugador sobre una cuenta con claims de staff'), {
        tags: { flow: 'player_removal' },
        extra: { authUserId },
      })
      return true
    }
    const { error } = await admin.deleteUser(authUserId)
    if (error && error.status !== 404) throw error
    return true
  } catch (err) {
    captureException(err, { tags: { flow: 'player_removal' }, extra: { authUserId } })
    return false
  }
}
