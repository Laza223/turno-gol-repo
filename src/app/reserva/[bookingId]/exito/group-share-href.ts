import { buildGroupShareHref, buildGroupShareText } from '@/lib/booking/group-share'
import type { ConfirmedBooking } from './BookingSuccessCard'

/**
 * "Avisarle al grupo": el turno escrito para WhatsApp, sin montos. Lo usa también el puente de
 * RIVAL (`RivalBridge`), que ocupa el lugar de las acciones y repite este mismo link.
 */
export function groupShareHrefFor(booking: ConfirmedBooking, complexUrl: string): string {
  return buildGroupShareHref(
    buildGroupShareText({
      tenantName: booking.tenantName,
      courtName: booking.courtName,
      courtFormat: booking.courtFormat,
      date: booking.startsOn,
      timeStart: booking.timeStart.slice(0, 5),
      timeEnd: booking.timeEnd.slice(0, 5),
      address: booking.address,
      city: booking.city,
      complexUrl,
    }),
  )
}
