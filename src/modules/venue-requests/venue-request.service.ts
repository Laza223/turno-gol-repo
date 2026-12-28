import { getWorkerSql } from '@/shared/db/client'
import type { PublicVenueRequestInput } from './venue-request.schema'

export type VenueRequestSource = 'rival' | 'public'

type GroupedVenueRequest = {
  venueName: string
  city: string
  instagram: string | null
  count: number
  lastRequestedAt: string
  sources: VenueRequestSource[]
}

type RecentVenueRequest = {
  id: string
  venueName: string
  city: string
  instagram: string | null
  source: VenueRequestSource
  createdAt: string
}

export type AdminVenueRequestsSnapshot = {
  total: number
  grouped: GroupedVenueRequest[]
  recent: RecentVenueRequest[]
}

/**
 * Guarda un pedido anónimo de complejo hecho desde `/para-jugadores`.
 * Usa `getWorkerSql()` porque `rival_venue_requests` es deny-all para `turnogol_app`.
 */
export async function createPublicVenueRequest(
  input: PublicVenueRequestInput,
): Promise<{ id: string }> {
  const sql = getWorkerSql()
  const rows = await sql<{ id: string }[]>`
    INSERT INTO rival_venue_requests (player_id, venue_name, city, instagram, frequency, source)
    VALUES (NULL, ${input.venueName}, ${input.city}, ${input.instagram}, 'sometimes', 'public')
    RETURNING id
  `
  const row = rows[0]
  if (!row) throw new Error('No se pudo guardar el pedido de complejo.')
  return { id: row.id }
}

/**
 * Listado para SuperAdmin (`/super-admin/pedidos`): agrupa pedidos por complejo + localidad
 * para ver cuántos jugadores lo pidieron, más el detalle cronológico reciente.
 */
export async function listVenueRequestsForAdmin(): Promise<AdminVenueRequestsSnapshot> {
  const sql = getWorkerSql()
  const [groupedRows, recentRows, countRows] = await Promise.all([
    sql<
      {
        venueName: string
        city: string
        instagram: string | null
        count: number
        lastRequestedAt: string
        sources: VenueRequestSource[]
      }[]
    >`
      SELECT
        (ARRAY_AGG(venue_name ORDER BY created_at DESC))[1] AS "venueName",
        (ARRAY_AGG(city ORDER BY created_at DESC))[1] AS "city",
        (ARRAY_AGG(instagram ORDER BY created_at DESC) FILTER (WHERE instagram IS NOT NULL))[1] AS "instagram",
        COUNT(*)::int AS "count",
        MAX(created_at)::text AS "lastRequestedAt",
        ARRAY_AGG(DISTINCT source ORDER BY source) AS "sources"
      FROM rival_venue_requests
      GROUP BY lower(venue_name), lower(city)
      ORDER BY COUNT(*) DESC, MAX(created_at) DESC
      LIMIT 100
    `,
    sql<RecentVenueRequest[]>`
      SELECT
        id,
        venue_name AS "venueName",
        city,
        instagram,
        source,
        created_at::text AS "createdAt"
      FROM rival_venue_requests
      ORDER BY created_at DESC
      LIMIT 100
    `,
    sql<{ total: number }[]>`
      SELECT COUNT(*)::int AS total FROM rival_venue_requests
    `,
  ])

  return {
    total: countRows[0]?.total ?? 0,
    grouped: groupedRows,
    recent: recentRows,
  }
}
