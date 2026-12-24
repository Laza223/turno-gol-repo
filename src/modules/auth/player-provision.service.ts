import type { User } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { openedWithPassword } from '@/lib/supabase/own-session'
import { hasStaffOrAdminClaims } from '@/modules/auth/account-kind'
import { dropCredentials } from '@/modules/auth/unclaimed-account'
import { getOrCreatePlayer } from '@/modules/players/player.service'
import { logger } from '@/shared/lib/logger'

type ProvisionedPlayer = Awaited<ReturnType<typeof getOrCreatePlayer>>

export type ProvisionPlayerResult =
  | {
      ok: true
      player: ProvisionedPlayer
      /**
       * Se escribieron `is_player`/`player_id` en `app_metadata`: la sesión que ya tiene el
       * llamador trae los claims viejos. Quien tenga una sesión de cookies la refresca (el callback
       * web); un cliente con token lo resuelve pidiendo uno nuevo.
       */
      claimsUpdated: boolean
    }
  /** La identidad de auth no trae email: no hay con qué armar al jugador. */
  | { ok: false; reason: 'no_email' }
  /** La cuenta ya es de un complejo o de super admin: no se le suma el rol de jugador. */
  | { ok: false; reason: 'account_conflict' }
  /**
   * Falló el alta del jugador o la escritura de los claims, o la sesión se abrió con contraseña.
   * Ya está logueado.
   */
  | { ok: false; reason: 'provision_failed' }

/**
 * Única fuente de verdad de provisión de JUGADOR: la usan el callback web (rama `token_hash` del
 * magic link y rama `code` de Google OAuth) y, después, la API móvil. No redirige, no toca cookies
 * ni cierra sesión: el llamador decide qué hacer con cada resultado (en la web, `signOut` local
 * y redirect a `/verify`).
 *
 * `agreedTerms`/`termsVersion` es lo que el viaje de ingreso resolvió del consentimiento +18/ToC
 * (ADR-012); quien lo consume decide el ruteo con `player.hasAgreedTerms`, que mira el estado
 * final en la base y no de dónde vino el request.
 */
export async function provisionPlayer(
  user: User,
  opts: {
    /** Token de la sesión con la que está entrando `user`. */
    accessToken: string
    agreedTerms: boolean
    termsVersion: string
    signupSource?: 'rival'
  },
): Promise<ProvisionPlayerResult> {
  const email = user.email
  if (!email) return { ok: false, reason: 'no_email' }

  const meta: Record<string, unknown> = user.app_metadata ?? {}

  // Defensa cross-account (revisión adversarial 2026-08-14): esta identidad de
  // auth.users YA es staff/system_admin (mismo email de Gmail que su cuenta de
  // trabajo, típicamente vía auto-link de Supabase por email verificado). Sin
  // este chequeo, la rama `code` de Google marcaba `is_player:true` ENCIMA de
  // esos claims sin tocarlos — y como extractRealAuthUser mira `is_player`
  // ANTES que `is_system_admin`/staff (auth.middleware.ts), la cuenta quedaba
  // reclasificada `type:'player'` para SIEMPRE, incluso en su próximo login
  // normal con password. Sin flujo de autoservicio para revertirlo. Se rechaza
  // en vez de mergear un rol encima del otro.
  if (hasStaffOrAdminClaims(meta)) {
    logger.warn('Cuenta staff/system_admin intentó loguearse como jugador', {
      module: 'auth-callback',
      authUserId: user.id,
    })
    return { ok: false, reason: 'account_conflict' }
  }

  const userMeta: Record<string, unknown> = user.user_metadata ?? {}
  const firstNameMeta = typeof userMeta.first_name === 'string' ? userMeta.first_name : null
  const lastNameMeta = typeof userMeta.last_name === 'string' ? userMeta.last_name : null
  // Perfil de Google OAuth: claims OIDC estándar, no los que mandamos nosotros
  // en options.data del magic link.
  const givenName = typeof userMeta.given_name === 'string' ? userMeta.given_name : null
  const familyName = typeof userMeta.family_name === 'string' ? userMeta.family_name : null
  const fullName =
    typeof userMeta.full_name === 'string'
      ? userMeta.full_name
      : typeof userMeta.name === 'string'
        ? userMeta.name
        : null
  const [fullFirst, ...fullRest] = fullName ? fullName.split(' ') : []
  const firstName = firstNameMeta || givenName || fullFirst || email.split('@')[0] || 'Jugador'
  const lastName = lastNameMeta ?? familyName ?? fullRest.join(' ')

  try {
    // Un jugador no usa contraseña (entra con el mail o con Google): una sesión abierta así no da
    // de alta a nadie.
    if (openedWithPassword(opts.accessToken)) {
      logger.warn('Intento de alta de jugador desde una sesión con contraseña', {
        module: 'auth-callback',
        authUserId: user.id,
      })
      return { ok: false, reason: 'provision_failed' }
    }

    const player = await getOrCreatePlayer(email, firstName, lastName, {
      agreedToTerms: opts.agreedTerms,
      termsVersion: opts.termsVersion,
      // La cuenta que NACE entrando desde un partido de RIVAL queda marcada; getOrCreatePlayer
      // solo lo escribe en el alta, así que un `signup_source` ya escrito no se pisa.
      ...(opts.signupSource ? { signupSource: opts.signupSource } : {}),
    })

    let claimsUpdated = false
    if (meta.player_id !== player.id || meta.is_player !== true) {
      // La cuenta puede traer una contraseña que no puso el dueño del mail. Va antes de los claims:
      // si falla quedan sin escribir y el próximo ingreso lo vuelve a intentar.
      await dropCredentials(user, opts.accessToken)
      const { error } = await createAdminClient().auth.admin.updateUserById(user.id, {
        app_metadata: { ...meta, is_player: true, player_id: player.id },
      })
      // Sin `is_player`/`player_id` la sesión queda rota: extractRealAuthUser cae al
      // id de auth, que no es el de `players`. No se sigue de largo con esa sesión.
      if (error) throw error
      claimsUpdated = true
    }
    return { ok: true, player, claimsUpdated }
  } catch (err) {
    logger.error('No se pudo provisionar al jugador en el callback', {
      module: 'auth-callback',
      authUserId: user.id,
      error: err instanceof Error ? err.message : String(err),
    })
    return { ok: false, reason: 'provision_failed' }
  }
}
