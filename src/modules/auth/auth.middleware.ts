import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import { tagSession } from '@/shared/middleware/observability'
import { resolveImpersonatedStaffContextFor } from '@/modules/auth/impersonation.server'
import { isPlayerAccount } from './account-kind'
import type { AuthUser } from './types'

const AUTH_GET_USER_TIMEOUT_MS = 5_000

async function getUserWithTimeout(
  supabase: Awaited<ReturnType<typeof createClient>>,
  timeoutMs: number,
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Auth getUser timeout')), timeoutMs)
  })
  try {
    return await Promise.race([supabase.auth.getUser(), timeout])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/**
 * Identidad REAL de la sesión (lo que dice el JWT de Supabase), sin aplicar
 * impersonación. La usan el guard de SuperAdmin y el resolver de impersonación
 * para no auto-engañarse con la cookie que ellos mismos manejan.
 *
 * Cacheado por request (React.cache): layout, shell y página comparten una
 * sola lectura de `supabase.auth.getUser()` en lugar de repetirla N veces.
 */
export const extractRealAuthUser = cache(async (): Promise<AuthUser | null> => {
  const supabase = await createClient()
  let result: Awaited<ReturnType<typeof supabase.auth.getUser>>
  try {
    result = await getUserWithTimeout(supabase, AUTH_GET_USER_TIMEOUT_MS)
  } catch (err) {
    // Fail-closed: nunca dejar pasar una request ni colgar el RSC si GoTrue no responde.
    logger.warn('auth.get_user_failed', {
      module: 'auth',
      error: err instanceof Error ? err.message : String(err),
    })
    return null
  }
  const { data, error } = result
  if (error || !data?.user) return null
  const user = data.user

  const meta: Record<string, unknown> = user.app_metadata ?? {}
  const email = user.email ?? ''

  if (isPlayerAccount(user)) {
    const playerId = typeof meta.player_id === 'string' ? meta.player_id : user.id
    tagSession(null, playerId, 'player')
    return { type: 'player', id: user.id, playerId, email }
  }
  if (meta.is_system_admin === true) {
    const systemAdminId = typeof meta.system_admin_id === 'string' ? meta.system_admin_id : user.id
    tagSession(null, systemAdminId, 'system_admin')
    return { type: 'system_admin', id: user.id, email, systemAdminId }
  }
  if (meta.is_seller === true && typeof meta.seller_id === 'string') {
    tagSession(null, meta.seller_id, 'seller')
    return {
      type: 'seller',
      id: user.id,
      email,
      sellerId: meta.seller_id,
      forcePasswordChange: meta.force_password_change === true,
    }
  }
  // Default: staff
  const tenantId = typeof meta.tenant_id === 'string' ? meta.tenant_id : null
  const staffUserId = typeof meta.staff_user_id === 'string' ? meta.staff_user_id : null
  tagSession(tenantId, staffUserId ?? user.id, 'staff')
  return {
    type: 'staff',
    id: user.id,
    email,
    staffUserId,
    tenantId,
    role: 'admin',
    forcePasswordChange: meta.force_password_change === true,
  }
})

/**
 * Identidad EFECTIVA de la request, con impersonación aplicada (spec §6).
 *
 * Punto único del bypass: si la sesión real es un system_admin con una cookie
 * `tg_sa_impersonate` válida, devuelve el contexto staff sintético del tenant
 * impersonado (rol 'admin', con el staff_user_id de un admin real del tenant
 * como proxy para los FKs). Para cualquier otra sesión, devuelve la identidad
 * real sin tocar nada.
 *
 * Así, los ~40 server actions, los guards (`requireAdminStaff`,
 * `requireOperatorStaff`, los `requireStaffTenant` locales) y las páginas
 * read-only del admin funcionan impersonadas sin modificarse: todas leen de acá.
 * El guard de SuperAdmin usa `extractRealAuthUser` para ver la identidad real.
 */
export const extractAuthUser = cache(async (): Promise<AuthUser | null> => {
  const real = await extractRealAuthUser()
  if (!real || real.type !== 'system_admin') return real
  const imp = await resolveImpersonatedStaffContextFor(real)
  return imp ? imp.user : real
})
