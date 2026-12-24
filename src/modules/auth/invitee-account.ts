import type { SupabaseClient, User, UserAppMetadata } from '@supabase/supabase-js'
import { findAuthUserByEmail } from '@/lib/supabase/find-auth-user'
import { hasAccountRole, isPlayerAccount } from './account-kind'

/** No se pudo saber o dejar segura la cuenta del invitado: no se invita. */
class InviteeAccountError extends Error {
  name = 'InviteeAccountError'

  constructor(
    step: string,
    readonly code?: string,
  ) {
    super(`prepareInviteeAccount: ${step} falló (${code ?? 'sin código'})`)
  }
}

export type InviteeAccount = {
  user: User
  /** La creó este llamado: si la invitación no sale, hay que borrarla. */
  created: boolean
}

/**
 * La cuenta de Auth sobre la que se puede invitar a `email`. Va ANTES de grabar la membresía y de
 * `inviteUserByEmail`.
 *
 * Cualquiera puede registrar un mail ajeno con la clave pública, y GoTrue reusa esa cuenta al
 * invitar sin tocar lo que traiga. Una cuenta sin ningún rol todavía no es de nadie (todas las que
 * TurnoGol crea para su gente nacen con el suyo): se borra y se crea de nuevo, sin una contraseña
 * que alguien conozca. Cambiarle la contraseña después de invitar no sirve: mata el enlace.
 *
 * Se crea primero y se busca después, así entre "no existe" y "la creo" no entra nadie.
 */
export async function prepareInviteeAccount(
  admin: SupabaseClient,
  email: string,
  newAccountClaims: UserAppMetadata,
): Promise<InviteeAccount> {
  const create = async (): Promise<User | null> => {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      email_confirm: false,
      app_metadata: newAccountClaims,
    })
    if (error?.code === 'email_exists' || error?.code === 'user_already_exists') return null
    if (error || !data.user) throw new InviteeAccountError('createUser', error?.code)
    return data.user
  }

  const fresh = await create()
  if (fresh) return { user: fresh, created: true }

  const existing = await findAuthUserByEmail(admin, email)
  if (!existing) throw new InviteeAccountError('findAuthUserByEmail')

  // La de jugador confirmada pero todavía sin claims se deja: el llamador la rechaza por jugador.
  if (
    hasAccountRole(existing.app_metadata ?? {}) ||
    (existing.email_confirmed_at && isPlayerAccount(existing))
  ) {
    return { user: existing, created: false }
  }

  const { error } = await admin.auth.admin.deleteUser(existing.id)
  if (error) throw new InviteeAccountError('deleteUser', error.code)
  const replacement = await create()
  if (!replacement) throw new InviteeAccountError('createUser', 'email_exists')
  return { user: replacement, created: true }
}
