'use client'

import type { CSSProperties } from 'react'
import { buildReservarHref, type PayMethod } from '@/lib/booking/reserve-url'
import { formatArs } from '@/lib/format'
import type { createBookingAndCheckout, sendPlayerMagicLink } from '../actions'
import ConfirmBookingButton from './ConfirmBookingButton'
import { LoginPanel, type StartGoogleLoginFromReservar } from './LoginGate'

/**
 * La política de cancelación en una línea, sacada de la regla real del complejo. Con seña se dice
 * la regla de las horas; sin seña no se promete ningún plazo que el complejo no fijó. La devolución
 * la hace el complejo (TurnoGol no reembolsa por API): el texto lo dice con esas palabras.
 */
function cancellationNote(hours: number, withDeposit: boolean, lateCancelHours: number): string {
  if (!withDeposit) {
    if (lateCancelHours <= 0) return 'Podés cancelar desde Mis reservas.'
    return `Cancelá con más de ${lateCancelHours === 1 ? '1 hora' : `${lateCancelHours} horas`} de anticipación desde Mis reservas. Si cancelás más tarde, puede que no puedas reservar online en este complejo por un tiempo.`
  }
  const rule =
    hours === 0
      ? 'antes de que empiece el turno'
      : `con más de ${hours === 1 ? '1 hora' : `${hours} horas`} de anticipación`
  return `Si cancelás ${rule}, el complejo te devuelve la seña. Después, la seña queda en el complejo.`
}

/**
 * Lo que va debajo del resumen (`reservar.html`). Con sesión: UN botón de acción y, debajo, la
 * regla de cancelación. Con seña dice "Pagar seña" (con el monto si el complejo muestra sus
 * precios); sin seña, "Reservar". Sin sesión: el ingreso, dentro de la pantalla (`LoginPanel`), y el
 * `next` del ingreso lleva la reserva para que sobreviva a la vuelta.
 *
 * Ya no se elige cómo se paga en el complejo: sin seña la reserva se crea sin método presencial.
 * `pay` solo existe para no romper un link viejo con `?pay=`: si viene, viaja igual.
 *
 * Las Server Actions entran por PROP: '../actions' es `'use server'` y arrastra
 * `request-context` → `node:async_hooks`, que Vite externaliza en el browser y rompe las stories.
 */
export default function CheckoutFlow({
  slug,
  court,
  date,
  time,
  dur,
  formato,
  pay,
  withDeposit,
  depositAmount,
  hidePrices = false,
  cancellationHours,
  lateCancelHours = 0,
  isPlayer,
  autoConfirmToken,
  intentDegraded = false,
  askName = false,
  inAppBrowser,
  createAction,
  sendLinkAction,
  googleAction,
}: {
  slug: string
  court: string
  date: string
  time: string
  dur: number
  formato: number | null
  /** El `?pay=` de un link viejo, ya validado; ninguna pantalla lo ofrece. */
  pay: PayMethod | null
  withDeposit: boolean
  /** Centavos de la seña, solo si el complejo muestra sus precios: con `hidePrices` no viaja. */
  depositAmount?: number
  /** El complejo oculta sus precios: la nota del botón dice lo que el resumen no puede decir. */
  hidePrices?: boolean
  cancellationHours: number
  /** `settings.late_cancel_hours`: sin seña, cancelar más tarde que esto puede bloquear. 0 = apagado. */
  lateCancelHours?: number
  isPlayer: boolean
  /** Vínculo ya verificado por la page: el form de confirmar se envía solo, una vez. */
  autoConfirmToken?: string
  /** Vino un vínculo y no valió (vencido, de otro email, de otro turno): la pantalla lo dice. */
  intentDegraded?: boolean
  /** Con sesión y sin apellido: se piden nombre, apellido y teléfono antes del botón. */
  askName?: boolean
  inAppBrowser: boolean
  createAction: typeof createBookingAndCheckout
  sendLinkAction: typeof sendPlayerMagicLink
  googleAction: StartGoogleLoginFromReservar
}) {
  const label = withDeposit
    ? depositAmount && !hidePrices
      ? `Pagar seña · ${formatArs(depositAmount)}`
      : 'Pagar seña'
    : 'Reservar'

  // La regla de cancelación se lee antes de entrar y antes de pagar: va con y sin sesión.
  const notes = (
    <div className="rv-small grid gap-1 text-center">
      {withDeposit && hidePrices && (
        <p>Pagás una seña online por Mercado Pago y el resto lo abonás en el complejo.</p>
      )}
      <p>{cancellationNote(cancellationHours, withDeposit, lateCancelHours)}</p>
    </div>
  )

  if (!isPlayer) {
    return (
      <>
        <LoginPanel
          next={buildReservarHref(slug, { courtId: court, date, time, formato, pay })}
          action={sendLinkAction}
          googleAction={googleAction}
          inAppBrowser={inAppBrowser}
          withDeposit={withDeposit}
        />
        {notes}
      </>
    )
  }

  return (
    <div className="rv-stack rv-rise" style={{ '--i': 1 } as CSSProperties}>
      <ConfirmBookingButton
        slug={slug}
        court={court}
        date={date}
        time={time}
        dur={dur}
        formato={formato}
        pay={pay}
        label={label}
        detail={withDeposit ? 'Te lleva a Mercado Pago' : undefined}
        autoConfirmToken={autoConfirmToken}
        intentDegraded={intentDegraded}
        askName={askName}
        action={createAction}
      />
      {notes}
    </div>
  )
}
