import { and, asc, eq, ilike, inArray, lte, notInArray, sql, type SQL } from 'drizzle-orm'
import { effectiveAllowOnlineBooking } from './tenant.lifecycle'
import { getDb, getWorkerDb } from '@/shared/db/client'
import { courts, reviews, tenantSubscriptions, tenants } from '@/shared/db/schema'
import { logger } from '@/shared/lib/logger'
import { track, withSpan } from '@/shared/observability'
import type { TenantSettings } from './tenant.types'

export type SortOption = 'name' | 'price' | 'rating' | 'distance'

/**
 * El orden que `searchPublicTenants` aplica de verdad: `distance` sin lat Y lng
 * (hasGeo, más abajo) cae a nombre. La UI muestra ESTE valor, no el del param.
 */
export function effectiveSort(
  sort: SortOption | undefined,
  lat: number | undefined,
  lng: number | undefined,
): SortOption {
  if (sort === 'distance' && (typeof lat !== 'number' || typeof lng !== 'number')) return 'name'
  return sort ?? 'name'
}

/**
 * Precio "desde" tal como lo puede ver el jugador: NULL si el complejo oculta
 * sus precios (`settings.hide_public_prices`). Se usa en el SELECT, en los
 * filtros de rango y en el orden por precio: si solo se ocultara en la tarjeta,
 * filtrar por rango alcanzaría para deducirlo.
 */
const PRICES_HIDDEN_SQL = sql`COALESCE((${tenants.settings} ->> 'hide_public_prices')::boolean, false)`
export const visibleFromPriceCentsSql = sql<
  number | null
>`CASE WHEN ${PRICES_HIDDEN_SQL} THEN NULL ELSE ${tenants.fromPriceCents} END`
const visibleFromPricePerPlayerCentsSql = sql<
  number | null
>`CASE WHEN ${PRICES_HIDDEN_SQL} THEN NULL ELSE ${tenants.fromPricePerPlayerCents} END`

export type PublicTenantCard = {
  id: string
  slug: string
  name: string
  address: string
  city: string
  province: string
  logoUrl: string | null
  coverUrl: string | null
  allowOnlineBooking: boolean
  // Interfaz pública estilo ATC.
  fromPriceCents: number | null
  /** Mínimo REAL por jugador (centavos crudos). Denormalizado: ver migr. 087. */
  fromPricePerPlayerCents: number | null
  amenities: Record<string, boolean>
  avgRating: number
  reviewCount: number
  distanceKm: number | null
  // Coordenadas (para el mapa) + facets denormalizados (para badges de la card).
  // Ya existen en la fila tenants y se usan internamente; se exponen para la UI.
  latitude: number | null
  longitude: number | null
  courtSurfaces: string[]
  courtFormats: number[]
}

export type SearchParams = {
  q?: string
  city?: string
  province?: string
  onlineOnly?: boolean
  // Filtros avanzados.
  surfaces?: string[] // synthetic_grass | natural_grass | cement | tile
  formats?: number[] // format: 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 (Fútbol N)
  amenities?: string[] // claves que deben ser true en tenants.amenities
  minPriceCents?: number
  maxPriceCents?: number
  // Ordenamiento + geo (cercanía).
  sort?: SortOption
  lat?: number
  lng?: number
  limit?: number
  offset?: number
  // Restricción a un conjunto de tenants (filtro de disponibilidad horaria).
  // undefined = sin restricción; [] = nadie disponible → resultado vacío.
  tenantIds?: string[]
}

export type SearchResult = { results: PublicTenantCard[]; total: number }
export type CityCount = { city: string; province: string; count: number }

// Estados de tenant visibles en superficies públicas (search + availability).
// `trial_expired` (el complejo que no paga) sigue visible, pero sin horarios y
// siempre al final del buscador (docs/producto/plan-y-suscripcion.md);
// `free` es su alias viejo hasta migrar las filas. Despublicarlo es
// `marketplace_visible = false` (superadmin). Sin verificación previa. Lo heredan
// SEARCHABLE, `publicTenantVisibilityConds`, el sitemap, `listPublicCities`, la
// disponibilidad cruzada y `listTopPublicTenantSlugs`. Las funciones RIVAL del
// tablón (migr. 111) repiten la lista en SQL: se mueven juntas.
export const VISIBLE_TENANT_STATUSES = ['active', 'trialing', 'trial_expired', 'free'] as const

/**
 * Estados LISTABLES en descubrimiento (búsqueda, selector de ciudad,
 * disponibilidad cross-tenant). Suma `canceled` a los visibles: el complejo
 * dado de baja sigue operando —y sigue queriendo que lo encuentren— hasta el
 * fin del período que ya pagó (docs/producto/plan-y-suscripcion.md).
 *
 * Es un filtro GRUESO: dice quién se lista, no quién toma reservas. Una baja con
 * el período vencido sigue listada, pero se trata como `trial_expired`
 * (`listEndedCancellationIds`) aunque el sweep diario todavía no la haya movido.
 *
 * El sitemap NO usa esta lista y se queda en `VISIBLE_TENANT_STATUSES`:
 * indexar en buscadores una página que muere en semanas es peor que no
 * indexarla, y la indexación no es lo que el complejo contrató.
 */
export const SEARCHABLE_TENANT_STATUSES = [...VISIBLE_TENANT_STATUSES, 'canceled'] as const
const VISIBLE = SEARCHABLE_TENANT_STATUSES

/**
 * Visibilidad pública de un complejo: la MISMA para la búsqueda y para RIVAL (que solo
 * deja armar partidos en complejos que un jugador podría encontrar).
 */
export function publicTenantVisibilityConds(): SQL[] {
  return [
    inArray(tenants.status, VISIBLE as never),
    eq(tenants.marketplaceVisible, true),
    // F-004 (QA prod 2026-08-17): la visibilidad pública decidía solo por
    // `status`, así que un trial recién arrancado y abandonado (wizard a medio
    // terminar, sin ninguna cancha) quedaba publicado para siempre.
    // `onboarding_completed` vive en `settings` jsonb (no es columna propia,
    // ver DEFAULT_SETTINGS en tenant.service.ts) — COALESCE cubre filas legacy
    // sin esa key. Deliberadamente NO se exige `fromPriceCents IS NOT NULL`
    // (≥1 cancha ONLINE): un complejo que completó el onboarding y después
    // apagó sus canchas sigue queriendo aparecer listado sin reserva online
    // (`publicTenantCardSinReservaOnline`, tarjeta "sin CTA directo") — el
    // wizard ya exige ≥1 cancha con precio válido para poder completarse, así
    // que onboarding_completed alcanza para sacar los tenants basura sin
    // romper ese caso real.
    sql`COALESCE((${tenants.settings} ->> 'onboarding_completed')::boolean, false) = true`,
    // Entregado sin horario o sin precio: está cerrado hasta que el dueño los cargue (2026-12-26).
    sql`${tenants.settings} -> 'pending_setup' IS NULL`,
  ]
}

/** 1 para los complejos vencidos, 0 para el resto: va delante de cualquier otro orden. */
export const expiredLastSql = sql`CASE WHEN ${tenants.status}::text IN ('trial_expired', 'free') THEN 1 ELSE 0 END ASC`

/**
 * Bajas cuyo período ya terminó y que el sweep diario todavía no pasó a
 * `trial_expired`: la versión en lote de `publicTenantStatus`. El período vive en
 * `tenant_subscriptions` (aislada por RLS), de ahí el pool worker; solo salen ids.
 * Si falla devuelve [] para no voltear el buscador: a lo sumo una tarjeta muestra
 * horarios que `/reservar` rechaza.
 */
async function listEndedCancellationIds(): Promise<string[]> {
  try {
    const rows = await getWorkerDb()
      .select({ id: tenants.id })
      .from(tenants)
      .innerJoin(tenantSubscriptions, eq(tenantSubscriptions.tenantId, tenants.id))
      .where(
        and(eq(tenants.status, 'canceled'), lte(tenantSubscriptions.currentPeriodEnd, sql`NOW()`)),
      )
    return rows.map((r) => r.id)
  } catch (err) {
    logger.warn('search: no se pudieron leer las bajas vencidas', {
      error: err instanceof Error ? err.message : String(err),
    })
    return []
  }
}

export async function searchPublicTenants(params: SearchParams): Promise<SearchResult> {
  return withSpan('search.public', 'db.query.search', () => searchPublicTenantsImpl(params))
}

async function searchPublicTenantsImpl(params: SearchParams): Promise<SearchResult> {
  // Lista vacía = el filtro de disponibilidad no dejó candidatos: cortar acá
  // (inArray con [] no es válido y la respuesta es trivialmente vacía).
  if (params.tenantIds && params.tenantIds.length === 0) {
    return { results: [], total: 0 }
  }

  const db = getDb()
  const limit = Math.min(Math.max(params.limit ?? 20, 1), 50)
  const offset = Math.max(params.offset ?? 0, 0)

  const endedIds = await listEndedCancellationIds()
  const conds: SQL[] = publicTenantVisibilityConds()
  if (params.tenantIds) conds.push(inArray(tenants.id, params.tenantIds))
  const q = params.q?.trim()
  if (q) conds.push(ilike(tenants.name, `%${q}%`))
  if (params.city) conds.push(eq(tenants.city, params.city))
  if (params.province) conds.push(eq(tenants.province, params.province))
  if (params.onlineOnly) {
    // Clave ausente = habilitado (coincide con el default del card mapping).
    conds.push(
      sql`COALESCE((${tenants.settings} ->> 'allow_online_booking')::boolean, true) = true`,
    )
    // Plan no activo (`trial_expired`): no toma reservas online.
    conds.push(sql`${tenants.status}::text NOT IN ('trial_expired', 'free')`)
    if (endedIds.length > 0) conds.push(notInArray(tenants.id, endedIds))
  }

  // Filtro por superficie/formato vía facets denormalizados en tenants (overlap &&).
  // NO se consulta courts (RLS-aislada, sin policy pública → daría 0 en producción).
  if (params.surfaces?.length) {
    const list = sql.join(
      params.surfaces.map((s) => sql`${s}`),
      sql`, `,
    )
    conds.push(sql`${tenants.courtSurfaces} && ARRAY[${list}]::text[]`)
  }

  if (params.formats?.length) {
    const list = sql.join(
      params.formats.map((f) => sql`${f}`),
      sql`, `,
    )
    conds.push(sql`${tenants.courtFormats} && ARRAY[${list}]::integer[]`)
  }

  // Filtro por amenities: todas las solicitadas deben ser true.
  if (params.amenities?.length) {
    for (const a of params.amenities) {
      conds.push(sql`(${tenants.amenities} ->> ${a}) = 'true'`)
    }
  }

  // Rango de precio sobre el mínimo denormalizado (excluye NULL = sin canchas online).
  if (typeof params.minPriceCents === 'number') {
    conds.push(sql`${visibleFromPriceCentsSql} >= ${params.minPriceCents}`)
  }
  if (typeof params.maxPriceCents === 'number') {
    conds.push(sql`${visibleFromPriceCentsSql} <= ${params.maxPriceCents}`)
  }

  const where = and(...conds)

  const hasGeo = typeof params.lat === 'number' && typeof params.lng === 'number'
  const distanceSql: SQL<number | null> = hasGeo
    ? sql<number | null>`CASE
        WHEN ${tenants.latitude} IS NULL OR ${tenants.longitude} IS NULL THEN NULL
        ELSE 6371 * acos(least(1, greatest(-1,
          cos(radians(${params.lat})) * cos(radians(${tenants.latitude}::float8)) *
            cos(radians(${tenants.longitude}::float8) - radians(${params.lng})) +
          sin(radians(${params.lat})) * sin(radians(${tenants.latitude}::float8))
        )))
      END`
    : sql<number | null>`NULL::float8`

  // Agregado de reseñas por tenant como tabla derivada (LEFT JOIN). Evita
  // subconsultas correlacionadas en el SELECT (drizzle no califica la columna
  // externa dentro del subquery, lo que rompe la correlación).
  const ratings = db
    .select({
      tenantId: reviews.tenantId,
      avg: sql<number>`ROUND(AVG(${reviews.rating})::numeric, 2)::float8`.as('avg_rating'),
      cnt: sql<number>`COUNT(*)::int`.as('review_count'),
    })
    .from(reviews)
    .groupBy(reviews.tenantId)
    .as('ratings')

  let orderBy: SQL
  switch (params.sort) {
    case 'price':
      orderBy = sql`${visibleFromPriceCentsSql} ASC NULLS LAST`
      break
    case 'rating':
      orderBy = sql`${ratings.avg} DESC NULLS LAST, ${ratings.cnt} DESC NULLS LAST`
      break
    case 'distance':
      orderBy = hasGeo ? sql`${distanceSql} ASC NULLS LAST` : (asc(tenants.name) as SQL)
      break
    default:
      orderBy = asc(tenants.name) as SQL
  }
  // Los complejos con el plan no activo van SIEMPRE al final, ordenen como ordenen
  // los demás (también con `sort=price|rating|distance`).
  // `id` al final: sin él, los empatados (sin reseñas, sin ubicación, mismo
  // precio) se repiten o se pierden entre una página y la siguiente.
  const inactiveLastSql =
    endedIds.length > 0
      ? sql`CASE WHEN ${tenants.status}::text IN ('trial_expired', 'free') OR ${inArray(tenants.id, endedIds)} THEN 1 ELSE 0 END ASC`
      : expiredLastSql
  orderBy = sql`${inactiveLastSql}, ${orderBy}, ${tenants.id}`

  const [rows, countRows] = await Promise.all([
    db
      .select({
        id: tenants.id,
        slug: tenants.slug,
        name: tenants.name,
        address: tenants.address,
        city: tenants.city,
        province: tenants.province,
        logoUrl: tenants.logoUrl,
        coverUrl: tenants.coverUrl,
        settings: tenants.settings,
        status: tenants.status,
        fromPriceCents: visibleFromPriceCentsSql,
        fromPricePerPlayerCents: visibleFromPricePerPlayerCentsSql,
        amenities: tenants.amenities,
        latitude: tenants.latitude,
        longitude: tenants.longitude,
        courtSurfaces: tenants.courtSurfaces,
        courtFormats: tenants.courtFormats,
        avgRating: sql<number>`COALESCE(${ratings.avg}, 0)`,
        reviewCount: sql<number>`COALESCE(${ratings.cnt}, 0)`,
        distanceKm: distanceSql,
      })
      .from(tenants)
      .leftJoin(ratings, eq(ratings.tenantId, tenants.id))
      .where(where)
      .orderBy(orderBy)
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(tenants)
      .where(where),
  ])

  const endedSet = new Set(endedIds)
  const results: PublicTenantCard[] = rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    address: r.address,
    city: r.city,
    province: r.province,
    logoUrl: r.logoUrl,
    coverUrl: r.coverUrl,
    allowOnlineBooking: effectiveAllowOnlineBooking({
      status: endedSet.has(r.id) ? 'trial_expired' : r.status,
      allowOnlineBookingSetting: (r.settings as TenantSettings).allow_online_booking ?? true,
    }),
    fromPriceCents: r.fromPriceCents ?? null,
    fromPricePerPlayerCents: r.fromPricePerPlayerCents ?? null,
    amenities: (r.amenities ?? {}) as Record<string, boolean>,
    avgRating: Number(r.avgRating ?? 0),
    reviewCount: Number(r.reviewCount ?? 0),
    distanceKm: r.distanceKm == null ? null : Math.round(Number(r.distanceKm) * 10) / 10,
    latitude: r.latitude == null ? null : Number(r.latitude),
    longitude: r.longitude == null ? null : Number(r.longitude),
    courtSurfaces: r.courtSurfaces ?? [],
    courtFormats: r.courtFormats ?? [],
  }))
  const total = countRows[0]?.count ?? 0
  // No loguear params.q (texto libre, PII — Ley 25.326). Solo presencia y filtros acotados.
  track.search('search.public.query', {
    hasQuery: Boolean(params.q?.trim()),
    city: params.city,
    province: params.province,
    onlineOnly: params.onlineOnly,
    results: total,
  })
  return { results, total }
}

/**
 * Fotos de canchas por tenant para el carrusel de las cards de /explorar
 * (tenantId → urls, en orden de creación de la cancha). Lectura cross-tenant
 * de courts SIN tenant context: mismo motivo que loadAvailableTenantIds
 * (availability-search.service.ts) para usar el pool worker — bajo el pool
 * restringido `turnogol_app` (PR #30, FORCE RLS, sin BYPASSRLS) esto devolvía
 * 0 filas para TODA card (degradaba silenciosamente al coverUrl). Solo se
 * leen fotos, que ya son públicas en el perfil del complejo.
 */
export async function getCourtPhotosByTenant(
  tenantIds: string[],
): Promise<Record<string, string[]>> {
  if (tenantIds.length === 0) return {}
  const db = getWorkerDb()
  const rows = await db
    .select({ tenantId: courts.tenantId, photos: courts.photos })
    .from(courts)
    .where(and(inArray(courts.tenantId, tenantIds), eq(courts.status, 'online')))
    .orderBy(asc(courts.createdAt))

  const map: Record<string, string[]> = {}
  for (const r of rows) {
    const photos = ((r.photos ?? []) as string[]).filter(Boolean)
    if (photos.length === 0) continue
    map[r.tenantId] = [...(map[r.tenantId] ?? []), ...photos]
  }
  return map
}

export async function listPublicCities(): Promise<CityCount[]> {
  const db = getDb()
  const rows = await db.execute(sql`
    SELECT city, province, count(*)::int AS count
    FROM tenants
    WHERE status = ANY(ARRAY[${sql.join(
      SEARCHABLE_TENANT_STATUSES.map((st) => sql`${st}`),
      sql`, `,
    )}]::tenant_status[])
      AND marketplace_visible = true
      -- F-004 (QA prod 2026-08-17): mismo filtro de completitud que
      -- searchPublicTenants/listSitemapTenants — sin esto un tenant de
      -- prueba con onboarding incompleto sigue apareciendo en el selector de
      -- ciudad, y quien lo elige cae en 0 resultados de búsqueda.
      AND COALESCE((settings ->> 'onboarding_completed')::boolean, false) = true
      AND settings -> 'pending_setup' IS NULL
    GROUP BY city, province
    ORDER BY count DESC, city ASC
  `)
  return rows as unknown as CityCount[]
}

/**
 * Los tamaños de cancha (`court_formats`) de cada complejo visible de la localidad, uno por
 * complejo. La hoja de Cancha de /explorar saca de acá cuántos complejos tiene cada tamaño y
 * cuántos quedan con varios marcados: los tamaños se pisan entre sí y no se pueden sumar.
 * Misma visibilidad y mismo filtro de localidad que searchPublicTenants.
 */
export async function listPublicFormatSets(params: {
  city?: string
  province?: string
}): Promise<number[][]> {
  const conds = publicTenantVisibilityConds()
  if (params.city) conds.push(eq(tenants.city, params.city))
  if (params.province) conds.push(eq(tenants.province, params.province))
  const rows = await getDb()
    .select({ formats: tenants.courtFormats })
    .from(tenants)
    .where(and(...conds))
  return rows.map((r) => r.formats ?? [])
}
