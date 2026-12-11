import { CalendarCheckIcon, ClockIcon, WarningIcon, XCircleIcon } from '@phosphor-icons/react/ssr'
import { SubmitButton } from '@/components/ui/submit-button'
import {
  PortalResult,
  PortalResultContact,
  PortalResultLink,
} from '@/components/world/PortalResult'
import { ReservaTurnLines } from '@/components/booking/ReservaTurnLines'
import { buildReserveAgainHref, type ReserveRequest } from '@/lib/booking/reserve-url'
import type { DepositPayState } from '@/lib/booking/hold'
import type { retryDepositPaymentAction } from '@/app/(public)/[slug]/reservar/actions'

/**
 * Qué pasó con el turno cuando el pago no salió:
 * - `retry`: el pago no se procesó pero el turno sigue guardado (queda hold para reintentar).
 * - `processing`: el turno sigue guardado y MercadoPago tiene OTRO pago de la reserva en revisión:
 *   ofrecer reintentar sería invitar al doble cobro.
 * - `unavailable`: el turno sigue guardado, pero desde acá no se puede cobrar (MercadoPago del
 *   complejo desconectado): la acción mandaría a /pendiente sin nada que pagar.
 * - `released`: el pago no se completó a tiempo y el turno ya no está guardado (la fila puede
 *   seguir en `pending_payment` hasta que la barra el worker: no decimos "se liberó").
 * - `canceled`: la reserva está cancelada.
 * - `past`: la reserva ya se jugó (o no se fue): no hay pago que reintentar.
 */
export type ErrorView = 'retry' | 'processing' | 'unavailable' | 'released' | 'canceled' | 'past'

/**
 * `payState` = `depositPayState` de la reserva: la misma regla que /pendiente y Mis reservas. Una
 * reserva confirmada no llega acá: la page la manda a /exito.
 */
export function errorViewFor(status: string, payState: DepositPayState | null): ErrorView {
  if (status === 'canceled_refunded' || status === 'canceled_no_refund') return 'canceled'
  if (status === 'completed' || status === 'no_show') return 'past'
  if (payState === 'open') return 'retry'
  if (payState === 'processing') return 'processing'
  if (payState === 'unavailable') return 'unavailable'
  return 'released'
}

/**
 * Pago rechazado o cancelado: dice qué pasó con el pago Y con el turno, y qué hacer. Dentro del
 * hold real (`DEFAULT_EXPIRY_SECONDS`) ofrece reintentar el mismo booking y dice hasta qué hora (la
 * del reloj, sin cuenta regresiva), con "Elegir otro turno" de salida; fuera de la ventana el
 * worker ya liberó el turno y manda a la ficha del complejo en ese día. En las dos, el contacto del
 * complejo: quien pagó y no lo ve confirmado tiene a quién escribirle.
 *
 * `retryAction` entra por prop: `.../reservar/actions` es `'use server'` y
 * arrastra `node:async_hooks` si se importa como valor.
 */
export function BookingErrorCard({
  bookingId,
  tenantSlug,
  date,
  startsOn,
  turn,
  view,
  payUntil,
  contact,
  retryAction,
}: {
  bookingId: string
  tenantSlug: string | null
  /** "YYYY-MM-DD", el día de la reserva: "Reservar de nuevo" abre la ficha en ese día. */
  date: string | null
  /** "YYYY-MM-DD", el día CALENDARIO en que se juega (de `starts_at`): lo que lee el jugador. */
  startsOn: string | null
  /** Hora y cancha del turno que quedó guardado: se muestra al ofrecer reintentar. */
  turn: { courtName: string; timeStart: string; timeEnd: string } | null
  view: ErrorView
  /** "20:14": hasta qué hora se puede reintentar (`holdPayUntilLabel`). Solo en `retry`. */
  payUntil: string | null
  /** "Escribirle al complejo" (`buildBookingContact`); `null` si no hay número marcable. */
  contact: ReserveRequest | null
  retryAction: typeof retryDepositPaymentAction
}) {
  const reserveAgainHref = buildReserveAgainHref(tenantSlug, date)
  const turnLines = startsOn && turn ? <ReservaTurnLines startsOn={startsOn} {...turn} /> : null

  if (view === 'canceled') {
    return (
      <PortalResult
        icon={XCircleIcon}
        title="Reserva cancelada"
        actions={
          <>
            <PortalResultLink href="/mis-reservas">Ver mis reservas</PortalResultLink>
            <PortalResultLink href={reserveAgainHref} variant="outline">
              Reservar de nuevo
            </PortalResultLink>
          </>
        }
      >
        <p>Esta reserva ya no está activa, así que no hay un pago para reintentar.</p>
      </PortalResult>
    )
  }

  if (view === 'past') {
    return (
      <PortalResult
        icon={CalendarCheckIcon}
        title="Esta reserva ya pasó"
        actions={<PortalResultLink href="/mis-reservas">Ver mis reservas</PortalResultLink>}
      >
        <p>Ya no hay un pago para reintentar.</p>
      </PortalResult>
    )
  }

  if (view === 'processing') {
    return (
      <PortalResult
        icon={ClockIcon}
        title="Tenés un pago en revisión"
        turn={turnLines}
        actions={
          <>
            <PortalResultLink href="/mis-reservas">Ver mis reservas</PortalResultLink>
            <PortalResultContact contact={contact} />
          </>
        }
      >
        <p>Mercado Pago todavía está procesando tu pago.</p>
        <p>Apenas se acredite, el turno queda confirmado. Lo ves en Mis reservas.</p>
      </PortalResult>
    )
  }

  if (view === 'unavailable') {
    return (
      <PortalResult
        icon={WarningIcon}
        tone="destructive"
        title="No se pudo completar el pago"
        turn={turnLines}
        actions={
          <>
            <PortalResultLink href={reserveAgainHref}>Elegir otro turno</PortalResultLink>
            <PortalResultContact contact={contact} />
          </>
        }
      >
        <p>El pago no se aprobó y por ahora no se puede reintentar desde acá.</p>
        <p>Escribile directo al complejo para confirmar tu turno.</p>
      </PortalResult>
    )
  }

  if (view === 'released') {
    return (
      <PortalResult
        icon={WarningIcon}
        tone="destructive"
        title="Se venció el tiempo para pagar la seña"
        actions={
          <>
            <PortalResultLink href={reserveAgainHref}>Reservar de nuevo</PortalResultLink>
            <PortalResultContact contact={contact} />
          </>
        }
      >
        <p>El turno se liberó porque el pago no entró a tiempo.</p>
        <p>Podés volver a reservar otro horario. Si te debitaron el pago, escribile al complejo.</p>
      </PortalResult>
    )
  }

  return (
    <PortalResult
      icon={WarningIcon}
      tone="destructive"
      title="El pago no se aprobó"
      turn={turnLines}
      actions={
        <>
          <form action={retryAction}>
            <input type="hidden" name="bookingId" value={bookingId} />
            <SubmitButton
              variant="pill"
              size="pill"
              className="rv-go w-full"
              pendingLabel="Reintentando…"
            >
              Reintentar pago
            </SubmitButton>
          </form>
          <PortalResultLink href={reserveAgainHref} variant="outline">
            Elegir otro turno
          </PortalResultLink>
          <PortalResultContact contact={contact} />
        </>
      }
    >
      <p>
        {payUntil
          ? `Tu turno sigue reservado hasta las ${payUntil}. Probá de nuevo con otro medio de pago.`
          : 'Tu turno sigue reservado. Probá de nuevo con otro medio de pago.'}
      </p>
    </PortalResult>
  )
}
