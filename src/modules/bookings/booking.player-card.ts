import { buildDirectionsHref } from '@/lib/booking/directions'
import { buildGroupShareText } from '@/lib/booking/group-share'
import { depositPayState } from '@/lib/booking/hold'
import { getCancellationPreview } from './cancellation-preview'
import { lastMinuteCancelText } from './late-cancel'
import type { PlayerBookingsPage } from './booking.player-list'

/**
 * Lo que se le muestra al jugador de una reserva suya, para Mis reservas de la web y de la app. Puro:
 * el reloj entra por `nowMs` (uno solo para todo el listado).
 */

type PlayerBookingRow = PlayerBookingsPage['rows'][number]

/** `paid` es la seña cobrada; `captured`, la cobrada que el complejo se quedó. */
export function isDepositPaid(depositStatus: string): boolean {
  return depositStatus === 'paid' || depositStatus === 'captured'
}

/**
 * Devolución en juego, según la fila de `payments` (no `deposit_status`). `null` = no hay. La hace el
 * complejo: pasa a `settled` cuando alguien la salda.
 */
export function refundStateFor(
  r: Pick<
    PlayerBookingRow,
    'deposit_amount' | 'refund_status' | 'refund_method' | 'refund_processed_at'
  >,
) {
  if (!r.refund_status) return null
  const settled = r.refund_status === 'approved'
  return {
    amountCents: r.deposit_amount,
    state: settled ? ('settled' as const) : ('pending' as const),
    method: settled ? r.refund_method : null,
    settledAt:
      settled && r.refund_processed_at ? new Date(r.refund_processed_at).toISOString() : null,
  }
}

export function describePlayerBooking(
  r: PlayerBookingRow,
  ctx: { nowMs: number; complexUrl: string },
) {
  const { nowMs } = ctx
  const startsAtMs = new Date(r.starts_at).getTime()
  // Instante físico (`ends_at`), no la fecha: un turno de hoy que ya terminó no se cancela.
  const ended = new Date(r.ends_at).getTime() <= nowMs
  // La consecuencia de cancelar AHORA, con la misma política que `cancelByPlayer`.
  const preview = getCancellationPreview({
    depositStatus: r.deposit_status,
    depositAmountCents: r.deposit_amount,
    bookingStartUtcMs: startsAtMs,
    policyHours: r.cancellation_policy_hours,
    nowMs,
    // Los turnos de abonado (type 'fixed') quedan fuera de la escalera.
    lateCancelHours: r.type === 'fixed' ? 0 : r.late_cancel_hours,
    lateCancelCount: r.late_cancel_count,
  })
  const lateCancel =
    preview.kind === 'no_deposit' && preview.lateCancel
      ? { ...preview.lateCancel, hours: r.late_cancel_hours }
      : null

  return {
    ended,
    // El complejo oculta sus precios: el monto del turno no viaja.
    priceCents: r.hide_prices ? null : r.price_snapshot,
    address: [r.tenant_address, r.tenant_city]
      .map((part) => part.trim())
      .filter(Boolean)
      .join(', '),
    directionsUrl: buildDirectionsHref({
      address: r.tenant_address,
      city: r.tenant_city,
      province: r.tenant_province,
      latitude: r.tenant_latitude == null ? null : Number(r.tenant_latitude),
      longitude: r.tenant_longitude == null ? null : Number(r.tenant_longitude),
      locationIsApproximate: r.tenant_location_approximate,
    }),
    // Sin montos. Solo de un turno confirmado que todavía no terminó: avisarle al grupo de un
    // turno pasado no sirve.
    shareText:
      r.status === 'confirmed' && !ended
        ? buildGroupShareText({
            tenantName: r.tenant_name,
            courtName: r.court_name,
            courtFormat: r.court_format,
            // Día físico: el mensaje del grupo dice cuándo se juega, no el día operativo.
            date: r.starts_on,
            timeStart: r.time_start,
            timeEnd: r.time_end,
            address: r.tenant_address,
            city: r.tenant_city,
            complexUrl: ctx.complexUrl,
          })
        : null,
    cancellationOutcome: preview.kind,
    cancellationAmountCents: preview.kind === 'no_deposit' ? 0 : preview.amountCents,
    lateCancel,
    // Una advertencia por vez: si ya aplica la penalidad tardía o se pierde la seña, ese texto manda.
    lastMinuteText:
      lateCancel || preview.kind === 'no_refund'
        ? null
        : lastMinuteCancelText({ startsAtMs, nowMs }),
    // La misma regla que /pendiente: ofrecer un botón que la acción rechaza manda al jugador a
    // /error o, con MercadoPago caído, a /pendiente en loop.
    payState: depositPayState(
      {
        status: r.status,
        depositAmount: r.deposit_amount,
        mpReady: r.mp_ready,
        inProcess: r.in_process,
        createdAt: r.created_at,
      },
      nowMs,
    ),
  }
}
