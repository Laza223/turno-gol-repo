import type { NextRequest } from 'next/server'
import { activeAmenities } from '@/components/public/amenities'
import { buildDirectionsHref } from '@/lib/booking/directions'
import { wallClock } from '@/lib/schedule/open-status'
import { captureException } from '@/lib/sentry'
import { resolveTenantContact } from '@/lib/tenant-contact'
import { getAverageRating } from '@/modules/reviews/review.service'
import { getPublicCourtCards, getPublicTenant } from '@/modules/tenants/public.service'
import { isPublicProfileVisible, offersOnlineBooking } from '@/modules/tenants/tenant.lifecycle'
import type { OpeningHours } from '@/modules/tenants/tenant.types'
import { withMobileCache } from '@/server/middleware/mobile-cache'
import { withPublicApp } from '@/server/middleware/with-public-app'
import { notFound } from '@/shared/api-error'
import { validatedJson } from '@/shared/api-output'
import { addDays, artTodayStr } from '@/shared/dates/art'
import { shortDayLabel } from '@/shared/dates/day-label'
import { complexResponseSchema } from '@/shared/mobile-api/catalog'
import { DAY_KEYS, DAY_LABELS_LONG } from '@/shared/time/week-days'
import { slug as slugSchema } from '@/shared/validation/primitives'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ slug: string }> }

const NOT_FOUND = 'No encontramos ese complejo.'

/** Mismo fallback que la disponibilidad: un día sin horario cargado abre de 08:00 a 23:00. */
function weekHours(openingHours: OpeningHours) {
  return DAY_KEYS.map((key) => {
    const day = openingHours[key]
    return {
      day: DAY_LABELS_LONG[key],
      text: day?.closed
        ? 'Cerrado'
        : `${wallClock(day?.open ?? '08:00')} a ${wallClock(day?.close ?? '23:00')}`,
    }
  })
}

function bookableDays(advanceDays: number) {
  const today = artTodayStr()
  return Array.from({ length: advanceDays + 1 }, (_, i) => {
    const date = addDays(today, i)
    return { date, label: shortDayLabel(date, today) }
  })
}

// GET /api/mobile/v1/complexes/[slug]: la ficha.
export const GET = withMobileCache(
  withPublicApp(async (_req: NextRequest, context: Context) => {
    const parsed = slugSchema.safeParse((await context.params).slug)
    const tenant = parsed.success ? await getPublicTenant(parsed.data) : null
    if (
      !tenant ||
      !isPublicProfileVisible(tenant.status, tenant.canceledPeriodEnd) ||
      tenant.pendingSetup
    ) {
      return notFound(NOT_FOUND)
    }

    // Las canchas y el puntaje fallan abierto: la ficha sale igual.
    const [rating, courts] = await Promise.all([
      getAverageRating(tenant.id).catch((err: unknown) => {
        captureException(err)
        return { average: 0, count: 0 }
      }),
      getPublicCourtCards(tenant).catch((err: unknown) => {
        captureException(err)
        return []
      }),
    ])
    const online = offersOnlineBooking(tenant)

    return validatedJson(
      complexResponseSchema,
      {
        data: {
          complex: {
            id: tenant.id,
            slug: tenant.slug,
            name: tenant.name,
            description: tenant.description,
            logoUrl: tenant.logoUrl,
            coverUrl: tenant.coverUrl,
            address: tenant.address,
            city: tenant.city,
            province: tenant.province,
            latitude: tenant.latitude,
            longitude: tenant.longitude,
            directionsUrl: buildDirectionsHref(tenant),
            phone: tenant.phone,
            whatsappUrl: resolveTenantContact(tenant).whatsappUrl,
            amenities: activeAmenities(tenant.amenities),
            rating: rating.count > 0 ? rating : null,
            hours: weekHours(tenant.openingHours),
            courts: courts.map((c) => ({
              id: c.id,
              name: c.name,
              surface: c.surfaceType,
              covered: c.isCovered,
              lighting: c.hasLighting,
              format: c.format,
              photos: c.photos,
              fromPriceCents: c.fromPriceCents,
            })),
            booking: {
              online,
              days: online ? bookableDays(tenant.bookingAdvanceDays) : [],
              requiresDeposit: tenant.requiresDeposit,
              depositPercentage: tenant.depositPercentage,
              cancellationHoursBefore: tenant.cancellationHoursBefore,
              lateCancelHours: tenant.lateCancelHours ?? 0,
              acceptsCash: tenant.acceptsCash,
              acceptsTransfer: tenant.acceptsTransfer,
              pricesHidden: tenant.hidePrices,
            },
          },
        },
      },
      'GET /api/mobile/v1/complexes/[slug]',
    )
  }),
  'public, s-maxage=30, stale-while-revalidate=60',
)
