import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { playerBookingVisual } from '@/app/(player)/mis-reservas/status-visual'
import { wallClock } from '@/lib/schedule/open-status'
import { bookingCode } from '@/lib/booking-code'
import { absoluteUrl } from '@/lib/seo/metadata'
import { resolveTenantContact } from '@/lib/tenant-contact'
import {
  describePlayerBooking,
  isDepositPaid,
  refundStateFor,
} from '@/modules/bookings/booking.player-card'
import { listPlayerBookings, type PlayerBookingsPage } from '@/modules/bookings/booking.player-list'
import { lateCancelPlayerText } from '@/modules/bookings/late-cancel'
import { withMobileCache } from '@/server/middleware/mobile-cache'
import { withPlayerApp } from '@/server/middleware/with-player-app'
import { validationError } from '@/shared/api-error'
import { validatedJson } from '@/shared/api-output'
import { artTodayStr } from '@/shared/dates/art'
import { shortDayLabel } from '@/shared/dates/day-label'
import { playerBookingsResponseSchema, type AppBooking } from '@/shared/mobile-api/bookings'
import { guard } from '@/shared/rate-limit/route-guard'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 20

const querySchema = z.object({
  tab: z.enum(['proximos', 'historial']).default('proximos'),
  page: z.coerce.number().int().min(0).max(10_000).default(0),
})

// GET /api/mobile/v1/bookings?tab=&page=: Mis reservas.
export const GET = withMobileCache(
  withPlayerApp(async (req: NextRequest, user) => {
    const throttled = await guard('mobilePlayer', user.playerId)
    if (throttled) return throttled

    const sp = req.nextUrl.searchParams
    const parsed = querySchema.safeParse({
      tab: sp.get('tab') || undefined,
      page: sp.get('page') || undefined,
    })
    if (!parsed.success) return validationError(parsed.error)
    const { tab, page } = parsed.data

    const today = artTodayStr()
    const { rows, total, upcoming } = await listPlayerBookings({
      playerId: user.playerId,
      tab,
      page,
      pageSize: PAGE_SIZE,
      today,
    })
    const nowMs = Date.now()

    return validatedJson(
      playerBookingsResponseSchema,
      {
        data: {
          bookings: rows.map((r) => toAppBooking(r, today, nowMs)),
          total,
          upcoming,
          nextPage: (page + 1) * PAGE_SIZE < total ? page + 1 : null,
        },
      },
      'GET /api/mobile/v1/bookings',
    )
  }),
)

function toAppBooking(
  r: PlayerBookingsPage['rows'][number],
  today: string,
  nowMs: number,
): AppBooking {
  const card = describePlayerBooking(r, { nowMs, complexUrl: absoluteUrl(`/${r.tenant_slug}`) })
  const refund = refundStateFor(r)
  // La web ofrece cancelar solo un turno confirmado que no terminó.
  const cancellable = r.status === 'confirmed' && !card.ended
  return {
    id: r.id,
    code: bookingCode(r.id),
    status: r.status,
    statusLabel: playerBookingVisual(r.status, r.deposit_status).label,
    startsAt: new Date(r.starts_at).toISOString(),
    endsAt: new Date(r.ends_at).toISOString(),
    dayLabel: shortDayLabel(r.starts_on, today),
    timeLabel: `${wallClock(r.time_start)} a ${wallClock(r.time_end)}`,
    ended: card.ended,
    fixed: r.type === 'fixed',
    court: { name: r.court_name, format: r.court_format },
    complex: {
      slug: r.tenant_slug,
      name: r.tenant_name,
      address: card.address,
      directionsUrl: card.directionsUrl,
      phone: r.tenant_phone,
      whatsappUrl: resolveTenantContact({ whatsapp: r.tenant_whatsapp, phone: r.tenant_phone })
        .whatsappUrl,
    },
    priceCents: card.priceCents,
    // La seña es plata del propio jugador: se muestra aunque el complejo oculte precios, como en la web.
    deposit:
      r.deposit_status !== 'not_required' && r.deposit_amount > 0
        ? {
            amountCents: r.deposit_amount,
            paid: isDepositPaid(r.deposit_status),
            payState: card.payState,
          }
        : null,
    cancellation: cancellable
      ? {
          outcome: card.cancellationOutcome,
          amountCents: card.cancellationAmountCents,
          warning: card.lateCancel
            ? lateCancelPlayerText(card.lateCancel, card.lateCancel.hours, r.tenant_name)
            : card.lastMinuteText,
        }
      : null,
    shareText: card.shareText,
    refund: refund && {
      amountCents: refund.amountCents,
      state: refund.state,
      method: refund.method,
    },
  }
}
