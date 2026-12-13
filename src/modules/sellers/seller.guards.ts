import { redirect } from 'next/navigation'
import { extractRealAuthUser } from '@/modules/auth/auth.middleware'
import type { SellerUser } from '@/modules/auth/types'
import type { SalesActor } from '@/modules/sales/sales-actor'
import { enforce } from '@/shared/rate-limit/apply'
import { isSellersEnabled } from './seller.flags'
import { getSellerById, type SellerRow } from './seller.service'

/**
 * Guards del panel del vendedor (`/vendedor`, diseño §3.4). Calcados de los del
 * super admin, en orden:
 *   1. flag `sellers` prendido;
 *   2. claim del JWT: `extractRealAuthUser` devuelve `type: 'seller'`;
 *   3. fila de `sellers` releída en cada request, `active` y con la misma cuenta
 *      de Auth que la sesión. La base manda: desactivarlo corta el acceso en la
 *      request siguiente, sin esperar a que venza el JWT.
 * Ninguno distingue el motivo del rechazo hacia afuera.
 *
 * Un vendedor NO pasa ningún guard de staff ni de super admin: no es `type: 'staff'`
 * ni `type: 'system_admin'`.
 */

export type SellerAuth = { user: SellerUser; seller: SellerRow }

export type SellerActionAuth = ({ ok: true } & SellerAuth) | { ok: false; error: string }

async function resolveSeller(): Promise<SellerAuth | null> {
  if (!(await isSellersEnabled())) return null
  const user = await extractRealAuthUser()
  if (!user || user.type !== 'seller') return null
  const seller = await getSellerById(user.sellerId)
  if (!seller || seller.status !== 'active' || seller.authUserId !== user.id) return null
  return { user, seller }
}

/** Páginas y layout de `/vendedor`. Cualquier fallo va a /login. */
export async function requireSeller(): Promise<SellerAuth> {
  const auth = await resolveSeller()
  if (!auth) redirect('/login')
  // Entró con la contraseña temporal del alta: primero la cambia.
  if (auth.user.forcePasswordChange) redirect('/reset-password')
  return auth
}

/** Server Actions de `/vendedor`. Sin redirect; incluye el límite de pedidos. */
export async function requireSellerAction(): Promise<SellerActionAuth> {
  const auth = await resolveSeller()
  if (!auth || auth.user.forcePasswordChange) return { ok: false, error: 'No autorizado.' }
  const outcome = await enforce('sellerAction', auth.seller.email)
  if (!outcome.ok) return { ok: false, error: 'Demasiadas operaciones, esperá un momento.' }
  return { ok: true, ...auth }
}

/** El vendedor como actor de la carga de borradores: ve y toca solo los suyos. */
export function sellerSalesActor(auth: SellerAuth): SalesActor {
  return { kind: 'seller', sellerId: auth.seller.id, staffUserId: auth.seller.staffUserId }
}
