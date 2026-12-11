import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { SwordIcon } from '@phosphor-icons/react/ssr'
import { RESULT_ALT, RESULT_GO } from '@/components/world/portal-result-classes'
import { isInRivalStartWindow } from '@/modules/rival/rival-window'
import { buildDirectionsHref } from '@/lib/booking/directions'
import { slotArrivalKey } from '@/lib/booking/celebrate-arrival'
import { buildGroupShareHref, buildGroupShareText } from '@/lib/booking/group-share'
import ReservaShell from '@/components/booking/ReservaDarkShell'
import CelebrateOnce from '@/components/booking/CelebrateOnce'
import { SuccessTicket } from './SuccessTicket'

export type ConfirmedBooking = {
  tenantName: string
  tenantSlug: string
  courtName: string
  /** Jugadores por lado de la cancha (`courts.format`). */
  courtFormat: number
  address: string
  city: string
  province?: string
  latitude: number | null
  longitude: number | null
  locationIsApproximate?: boolean
  /** "YYYY-MM-DD": día CALENDARIO en que se juega (de `starts_at`, ART), no el operativo. */
  startsOn: string
  /** "HH:MM:SS" o "HH:MM" */
  timeStart: string
  timeEnd: string
  priceSnapshot: number
  depositAmount: number
  depositStatus: string
  /** El complejo oculta sus precios (`settings.hide_public_prices`): sin montos. */
  hidePrices: boolean
  /** La portada del complejo, o su logo: la miniatura del pase. `null` = el nombre solo. */
  imageUrl?: string | null
}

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

/**
 * La reserva confirmada, en vidrio (diseño del 2026-12-11): la gota con el tilde, "¡Reserva
 * confirmada!", el día y la hora grandes y el pase del turno (`SuccessTicket`). Abajo, una sola
 * acción principal: "Avisarle al grupo" (un link a WhatsApp con el turno escrito, sin montos). Con
 * los precios ocultos no hay ningún monto en el DOM, tampoco en el link de WhatsApp.
 *
 * No lleva código de reserva ni comprobante descargable (decisión del 2026-11-19, ver PRODUCT.md):
 * el panel del complejo no muestra ese código en ninguna parte, así que nadie lo puede pedir ni
 * cotejar. Lo que sirve de prueba es el turno mismo (complejo, cancha, día y hora). Tampoco van
 * "Agregar al calendario", "Ver mis reservas" (está en la barra de abajo) ni el mapa: "Cómo llegar"
 * está en el renglón de la dirección del pase.
 *
 * Es el momento de la app: la coreografía de la dirección §4.5 es CSS y corre una vez por visita
 * (`CelebrateOnce`), sumada a la transición que trae el turno desde la pantalla anterior.
 *
 * El caso `status !== 'confirmed'` (jugador vuelto de MP antes del webhook) lo maneja
 * `PaymentStatusWatcher`. `complexUrl` lo arma la page con el origen de la app.
 */
export function BookingSuccessCard({
  bookingId,
  booking,
  complexUrl,
  rivalEnabled = false,
  celebrated = false,
  primaryAction,
}: {
  bookingId: string
  booking: ConfirmedBooking
  /** El link absoluto del complejo, para el mensaje al grupo. */
  complexUrl: string
  /** Flag global de RIVAL: suma "Armar el partido" como acción secundaria. Apagado, nada. */
  rivalEnabled?: boolean
  /** Esta reserva ya festejó en esta sesión del navegador (cookie): se muestra quieta. */
  celebrated?: boolean
  /**
   * El bloque de acciones entero, en lugar de "Avisarle al grupo" (y "Armar el partido"): el lugar
   * que RIVAL ocupa cuando el turno ya tiene partido. Va debajo del pase, con la misma entrada.
   */
  primaryAction?: ReactNode
}) {
  const timeStart = booking.timeStart.slice(0, 5)
  const timeEnd = booking.timeEnd.slice(0, 5)
  const withDeposit = booking.depositStatus !== 'not_required'
  const shareHref = groupShareHrefFor(booking, complexUrl)

  return (
    <ReservaShell>
      <CelebrateOnce
        bookingId={bookingId}
        slotKey={slotArrivalKey(booking.tenantSlug, booking.timeStart)}
        seen={celebrated}
        className="rv-done rv-celebrate pt-2 md:pt-8"
      >
        <SuccessTicket
          pass={{
            tenantName: booking.tenantName,
            imageUrl: booking.imageUrl,
            courtName: booking.courtName,
            courtFormat: booking.courtFormat,
            where: [booking.address, booking.city].filter(Boolean).join(', '),
            directionsHref: buildDirectionsHref(booking),
            date: booking.startsOn,
            timeStart,
            timeEnd,
            price: booking.priceSnapshot,
            depositPaid: withDeposit ? booking.depositAmount : 0,
            hidePrices: booking.hidePrices,
          }}
        />

        <div className="rv-acts rv-at-acts">
          {primaryAction ?? (
            <>
              <a href={shareHref} target="_blank" rel="noopener noreferrer" className={RESULT_GO}>
                <WhatsappIcon className="size-5 shrink-0" aria-hidden />
                Avisarle al grupo
              </a>
              {/* RIVAL, como extra: el botón y una línea que dice en qué se diferencia de avisarle
                  al grupo (decisión del 2026-11-29). */}
              {rivalEnabled && isInRivalStartWindow(booking.startsOn) && (
                <>
                  <Link
                    href={`/rival/nuevo?reserva=${bookingId}`}
                    aria-describedby="rival-hint"
                    className={RESULT_ALT}
                  >
                    <SwordIcon className="size-5 shrink-0" aria-hidden />
                    Armar el partido
                  </Link>
                  <p id="rival-hint" className="rv-small px-2 text-center">
                    Mandás un link y cada uno confirma con un toque. Ves quién viene y cuántos
                    faltan.
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </CelebrateOnce>
    </ReservaShell>
  )
}
