import { and, desc, eq } from 'drizzle-orm'
import { withPlayerContext, type DbTx } from '@/shared/db/client'
import { playerFavorites, tenants } from '@/shared/db/schema'
import {
  searchPublicTenants,
  visibleFromPriceCentsSql,
  type PublicTenantCard,
} from '@/modules/tenants/search.service'
import type { FavoriteCard, ToggleFavoriteResult } from './favorite.types'

// Todas las funciones corren dentro de withPlayerContext (RLS app.current_player_id).

/**
 * Alterna el favorito del jugador para un complejo. Si ya existe lo elimina
 * (favorited=false); si no, lo crea (favorited=true). Idempotente ante carreras
 * gracias a uq_player_favorites_player_tenant + onConflictDoNothing.
 */
export async function toggleFavorite(
  playerId: string,
  tenantId: string,
  tx: DbTx,
): Promise<ToggleFavoriteResult> {
  const existing = await tx
    .select({ id: playerFavorites.id })
    .from(playerFavorites)
    .where(and(eq(playerFavorites.playerId, playerId), eq(playerFavorites.tenantId, tenantId)))
    .limit(1)

  if (existing[0]) {
    await tx.delete(playerFavorites).where(eq(playerFavorites.id, existing[0].id))
    return { favorited: false }
  }

  await tx.insert(playerFavorites).values({ playerId, tenantId }).onConflictDoNothing()
  return { favorited: true }
}

/**
 * Deja el favorito como se pide, sin alternar: repetirlo no cambia nada (el celular reintenta con
 * mala señal). `false` = el complejo que se quiere guardar no existe.
 */
export async function setFavorite(
  playerId: string,
  tenantId: string,
  favorite: boolean,
  tx: DbTx,
): Promise<boolean> {
  if (!favorite) {
    await tx
      .delete(playerFavorites)
      .where(and(eq(playerFavorites.playerId, playerId), eq(playerFavorites.tenantId, tenantId)))
    return true
  }
  const tenant = await tx
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1)
  if (!tenant[0]) return false
  await tx.insert(playerFavorites).values({ playerId, tenantId }).onConflictDoNothing()
  return true
}

/**
 * Los favoritos que se muestran, el más reciente primero: los ids salen de player_favorites (RLS por
 * jugador) y los datos de `searchPublicTenants` (mismo origen que /explorar: no lista un complejo que
 * ya no está visible). Tope de 50, el del search público. Abre su propia transacción.
 */
export async function listVisibleFavorites(playerId: string): Promise<PublicTenantCard[]> {
  const favs = await withPlayerContext(playerId, (tx) => getFavorites(playerId, tx))
  if (favs.length === 0) return []

  const ids = favs.slice(0, 50).map((f) => f.tenantId)
  const { results } = await searchPublicTenants({ tenantIds: ids, limit: 50 })
  const order = new Map(ids.map((id, i) => [id, i]))
  return [...results].sort(
    (a, b) => (order.get(a.id) ?? ids.length) - (order.get(b.id) ?? ids.length),
  )
}

export async function isFavorite(playerId: string, tenantId: string, tx: DbTx): Promise<boolean> {
  const rows = await tx
    .select({ id: playerFavorites.id })
    .from(playerFavorites)
    .where(and(eq(playerFavorites.playerId, playerId), eq(playerFavorites.tenantId, tenantId)))
    .limit(1)
  return Boolean(rows[0])
}

export async function getFavorites(playerId: string, tx: DbTx): Promise<FavoriteCard[]> {
  const rows = await tx
    .select({
      tenantId: tenants.id,
      slug: tenants.slug,
      name: tenants.name,
      city: tenants.city,
      province: tenants.province,
      logoUrl: tenants.logoUrl,
      coverUrl: tenants.coverUrl,
      fromPriceCents: visibleFromPriceCentsSql,
      createdAt: playerFavorites.createdAt,
    })
    .from(playerFavorites)
    .innerJoin(tenants, eq(tenants.id, playerFavorites.tenantId))
    .where(eq(playerFavorites.playerId, playerId))
    .orderBy(desc(playerFavorites.createdAt))

  return rows.map((r) => ({
    tenantId: r.tenantId,
    slug: r.slug,
    name: r.name,
    city: r.city,
    province: r.province,
    logoUrl: r.logoUrl ?? null,
    coverUrl: r.coverUrl ?? null,
    fromPriceCents: r.fromPriceCents ?? null,
    createdAt: r.createdAt,
  }))
}
