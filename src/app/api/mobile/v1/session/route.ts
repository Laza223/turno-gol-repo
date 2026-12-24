import type { User } from '@supabase/supabase-js'
import { isPlayerAccount } from '@/modules/auth/account-kind'
import { provisionPlayer } from '@/modules/auth/player-provision.service'
import { secureUnclaimedAccount } from '@/modules/auth/unclaimed-account'
import { getAppPlayer } from '@/modules/players/app-player.service'
import { withAppAuth } from '@/server/middleware/with-player-app'
import { apiError, notFound } from '@/shared/api-error'
import { validatedJson } from '@/shared/api-output'
import { sessionResponseSchema } from '@/shared/mobile-api/session'
import { track } from '@/shared/observability'
import { guard } from '@/shared/rate-limit/route-guard'
import { CURRENT_TERMS_VERSION } from '@/shared/terms'

export const dynamic = 'force-dynamic'

const FAILURES = {
  account_conflict: [
    409,
    'ACCOUNT_CONFLICT',
    'Este mail es de una cuenta de complejo. Entrá con otro mail.',
  ],
  no_email: [400, 'EMAIL_REQUIRED', 'Tu cuenta no tiene un mail. Entrá con otra.'],
  provision_failed: [503, 'SESSION_FAILED', 'No pudimos abrir tu cuenta. Probá de nuevo.'],
} as const

/**
 * Cuenta de mail y contraseña que nadie marcó como jugador: un dueño que empezó el alta de su complejo
 * y todavía no confirmó, así que no tiene claims de staff que `provisionPlayer` pueda ver. Misma
 * defensa que la rama `token_hash` del callback web. Google y Apple no traen la marca y pasan.
 */
function isUnconfirmedOwner(user: User): boolean {
  const providers: unknown = user.app_metadata?.providers
  const social = Array.isArray(providers) && providers.some((p) => p !== 'email')
  return !social && !isPlayerAccount(user)
}

// POST /api/mobile/v1/session: después de verificar el código, da de alta al jugador (o lo
// encuentra) y deja los claims en la cuenta.
export const POST = withAppAuth(async (_req, authUser, accessToken) => {
  const throttled = await guard('mobileSession', authUser.id)
  if (throttled) return throttled

  const rejected = isUnconfirmedOwner(authUser)
  if (rejected && !(await secureUnclaimedAccount(authUser, accessToken))) {
    const [status, code, message] = FAILURES.provision_failed
    return apiError(status, code, message)
  }

  const result = rejected
    ? ({ ok: false, reason: 'account_conflict' } as const)
    : await provisionPlayer(authUser, {
        accessToken,
        agreedTerms: false,
        termsVersion: CURRENT_TERMS_VERSION,
      })
  if (!result.ok) {
    const [status, code, message] = FAILURES[result.reason]
    return apiError(status, code, message)
  }

  const player = await getAppPlayer(result.player.id)
  if (!player) return notFound('No encontramos tu cuenta.')

  track.auth('player.login', { playerId: player.id })

  return validatedJson(sessionResponseSchema, { data: { player } }, 'POST /api/mobile/v1/session', {
    headers: { 'Cache-Control': 'private, no-store' },
  })
})
