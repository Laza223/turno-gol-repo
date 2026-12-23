import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { captureException } from '@/lib/sentry'
import {
  findTodayFreeSlotsByTenant,
  type TodayFreeSlots,
} from '@/modules/tenants/availability-search.service'
import { findNearbyTenants, isKnownCity } from '@/modules/tenants/nearby-search.service'
import {
  effectiveSort,
  getCourtPhotosByTenant,
  listPublicCities,
  searchPublicTenants,
  type PublicTenantCard,
} from '@/modules/tenants/search.service'
import { withMobileCache } from '@/server/middleware/mobile-cache'
import { withPublicApp } from '@/server/middleware/with-public-app'
import { validationError } from '@/shared/api-error'
import { validatedJson } from '@/shared/api-output'
import { addDays, artTodayStr } from '@/shared/dates/art'
import { shortDayLabel } from '@/shared/dates/day-label'
import { searchComplexesResponseSchema, type ComplexCard } from '@/shared/mobile-api/catalog'
import { boundedText, dateStr } from '@/shared/validation/primitives'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 20

const querySchema = z.object({
  q: boundedText(128).trim().optional(),
  city: boundedText(64).optional(),
  province: boundedText(64).optional(),
  formats: boundedText(64).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  day: dateStr.optional(),
  offset: z.coerce.number().int().min(0).max(10_000).optional().default(0),
})

/** CSV de 4 a 11; lo desconocido se ignora (una app vieja no rompe la búsqueda entera). */
function parseFormats(raw: string | undefined): number[] {
  const formats = (raw ?? '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 4 && n <= 11)
  return [...new Set(formats)]
}

// GET /api/mobile/v1/complexes: el buscador. Mismo comportamiento que `/explorar`.
export const GET = withMobileCache(
  withPublicApp(async (req: NextRequest) => {
    // Un parámetro vacío (`?lat=`) es "no vino", no un cero.
    const sp = req.nextUrl.searchParams
    const raw = Object.fromEntries(
      Object.keys(querySchema.shape).map((k) => [k, sp.get(k)?.trim() ? sp.get(k)! : undefined]),
    )
    const parsed = querySchema.safeParse(raw)
    if (!parsed.success) return validationError(parsed.error)

    const { q, city, province, lat, lng, offset } = parsed.data
    const today = artTodayStr()
    const day = parsed.data.day ?? today
    if (day < today || day > addDays(today, 6)) {
      return validationError('El día está fuera de rango.')
    }
    const formats = parseFormats(parsed.data.formats)

    const first = await searchPublicTenants({
      q,
      city,
      province,
      formats,
      lat,
      lng,
      sort: effectiveSort('distance', lat, lng),
      limit: PAGE_SIZE,
      offset,
    })
    const nearby =
      city &&
      !q &&
      first.total === 0 &&
      offset === 0 &&
      !isKnownCity(await listPublicCities(), city, province)
        ? await findNearbyTenants({ city, province, lat, lng, formats, limit: PAGE_SIZE })
        : null
    const { results, total } = nearby ?? first

    const [photos, freeSlots] = await Promise.all([
      loadPhotos(results),
      loadSlots(results, day, formats),
    ])

    return validatedJson(
      searchComplexesResponseSchema,
      {
        data: {
          day: { date: day, label: shortDayLabel(day, today) },
          complexes: results.map((t) => toCard(t, photos, freeSlots)),
          total,
          nextOffset: !nearby && offset + PAGE_SIZE < total ? offset + PAGE_SIZE : null,
          nearby: nearby !== null,
        },
      },
      'GET /api/mobile/v1/complexes',
    )
  }),
  'public, s-maxage=30, stale-while-revalidate=60',
)

/** Solo de los que no tienen portada. Si falla, la tarjeta sale sin fotos. */
function loadPhotos(results: PublicTenantCard[]): Promise<Record<string, string[]>> {
  return getCourtPhotosByTenant(results.filter((t) => !t.coverUrl).map((t) => t.id)).catch(
    (err: unknown) => {
      captureException(err)
      return {}
    },
  )
}

/** `null` = no se pudo saber: la tarjeta no dice nada ("no le quedan" sería mentira). */
function loadSlots(
  results: PublicTenantCard[],
  date: string,
  formats: number[],
): Promise<Record<string, TodayFreeSlots> | null> {
  return findTodayFreeSlotsByTenant({
    date,
    tenantIds: results.filter((t) => t.allowOnlineBooking).map((t) => t.id),
    ...(formats.length ? { formats } : {}),
  }).catch((err: unknown) => {
    captureException(err)
    return null
  })
}

function toCard(
  t: PublicTenantCard,
  photos: Record<string, string[]>,
  freeSlots: Record<string, TodayFreeSlots> | null,
): ComplexCard {
  const slots = freeSlots?.[t.id]
  return {
    id: t.id,
    slug: t.slug,
    name: t.name,
    address: t.address,
    city: t.city,
    province: t.province,
    logoUrl: t.logoUrl,
    photos: t.coverUrl ? [t.coverUrl] : (photos[t.id] ?? []),
    onlineBooking: t.allowOnlineBooking,
    fromPriceCents: t.fromPriceCents,
    fromPricePerPlayerCents: t.fromPricePerPlayerCents,
    rating: t.reviewCount > 0 ? { average: t.avgRating, count: t.reviewCount } : null,
    distanceKm: t.distanceKm,
    latitude: t.latitude,
    longitude: t.longitude,
    formats: t.courtFormats,
    freeSlots:
      freeSlots && t.allowOnlineBooking
        ? { times: slots?.pills.map((p) => p.time) ?? [], more: slots?.more ?? 0 }
        : null,
  }
}
