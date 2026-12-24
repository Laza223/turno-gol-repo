import type { User } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { discardPassword, openedWithPassword } from '@/lib/supabase/own-session'
import { logger } from '@/shared/lib/logger'
import { hasStaffOrAdminClaims } from './account-kind'

/**
 * Deja al mail y a Google como únicas llaves de la cuenta: quita el segundo factor (trabaría el
 * cambio, y ningún jugador lo usa) y descarta la contraseña, con la sesión de quien está entrando.
 * Lanza si algo falla.
 */
export async function dropCredentials(user: User, accessToken: string): Promise<void> {
  const removed = await Promise.all(
    (user.factors ?? []).map((factor) =>
      createAdminClient().auth.admin.mfa.deleteFactor({ userId: user.id, id: factor.id }),
    ),
  )
  const failed = removed.find((result) => result.error)
  if (failed) throw failed.error
  await discardPassword(accessToken)
}

/**
 * Para el ingreso por mail o Google que NO termina en el alta de jugador (se rechaza, o va al alta
 * de un complejo). Una cuenta sin ningún rol grabado todavía no es de nadie: todas las que crea
 * TurnoGol para su gente nacen con el suyo, así que lo que traiga no lo puso quien acaba de probar
 * el mail. `false` = no se pudo, y el llamador no sigue con la sesión.
 */
export async function secureUnclaimedAccount(user: User, accessToken: string): Promise<boolean> {
  const meta: Record<string, unknown> = user.app_metadata ?? {}
  if (
    hasStaffOrAdminClaims(meta) ||
    meta.is_player === true ||
    typeof meta.player_id === 'string'
  ) {
    return true
  }
  try {
    if (!openedWithPassword(accessToken)) await dropCredentials(user, accessToken)
    return true
  } catch (err) {
    logger.error('No se pudo asegurar una cuenta sin rol', {
      module: 'auth-callback',
      authUserId: user.id,
      error: err instanceof Error ? err.message : String(err),
    })
    return false
  }
}
