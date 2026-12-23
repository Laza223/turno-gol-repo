import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { hoursOf, wallClock } from '@/lib/schedule/open-status'
import { getPublicAvailability, getPublicTenant } from '@/modules/tenants/public.service'
import { offersOnlineBooking } from '@/modules/tenants/tenant.lifecycle'
import { withMobileCache } from '@/server/middleware/mobile-cache'
import { withPublicApp } from '@/server/middleware/with-public-app'
import { notFound, validationError } from '@/shared/api-error'
import { validatedJson } from '@/shared/api-output'
import { addDays, artTodayStr } from '@/shared/dates/art'
import { shortDayLabel } from '@/shared/dates/day-label'
import { availabilityResponseSchema } from '@/shared/mobile-api/catalog'
import { hhmmToMins, startLabelFromMins } from '@/shared/time/operating-day'
import { isPhysicallyNextDay, physicalRange } from '@/shared/time/physical-range'
import { dateStr, slug as slugSchema } from '@/shared/validation/primitives'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ slug: string }> }

const paramsSchema = z.object({ slug: slugSchema, date: dateStr })

// GET /api/mobile/v1/complexes/[slug]/availability?date=: los horarios de un día operativo.
export const GET = withMobileCache(
  withPublicApp(async (req: NextRequest, context: Context) => {
    const parsed = paramsSchema.safeParse({
      slug: (await context.params).slug,
      date: req.nextUrl.searchParams.get('date') ?? '',
    })
    if (!parsed.success) return validationError(parsed.error)
    const { slug, date } = parsed.data

    const tenant = await getPublicTenant(slug)
    if (!tenant || !offersOnlineBooking(tenant)) {
      return notFound('Este complejo no toma reservas online.')
    }
    const today = artTodayStr()
    if (date < today || date > addDays(today, tenant.bookingAdvanceDays)) {
      return validationError('El día está fuera de rango.')
    }

    // Sin `keepPrices`: con precios ocultos los turnos salen sin monto.
    const availability = await getPublicAvailability(tenant, date)
    const { open } = hoursOf(date, tenant)

    const instants = (time: string, durationMins: number) => {
      const endTime = startLabelFromMins(hhmmToMins(time) + durationMins)
      const { startsAt } = physicalRange({
        date,
        timeStart: time,
        timeEnd: endTime,
        physicallyNextDay: tenant.closesNextDay && isPhysicallyNextDay(time, open),
      })
      // El fin sale de la duración: un turno que cruza la medianoche no puede terminar antes.
      const endsAt = new Date(startsAt.getTime() + durationMins * 60_000)
      return {
        endTime: wallClock(endTime),
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      }
    }

    return validatedJson(
      availabilityResponseSchema,
      {
        data: {
          day: { date, label: shortDayLabel(date, today) },
          courts: availability.courts.map((c) => ({
            id: c.id,
            name: c.name,
            surface: c.surfaceType,
            covered: c.isCovered,
            lighting: c.hasLighting,
            format: c.format,
            slots: c.slots.map((s) => ({
              time: s.time,
              ...instants(s.time, s.duration),
              status: s.status,
              priceCents: s.price,
              heldUntil: s.heldUntil ?? null,
            })),
          })),
        },
      },
      'GET /api/mobile/v1/complexes/[slug]/availability',
    )
  }),
  'public, s-maxage=30, stale-while-revalidate=60',
)
