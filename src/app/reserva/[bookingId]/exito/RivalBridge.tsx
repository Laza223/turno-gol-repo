import Link from 'next/link'
import { ArrowRightIcon, SwordIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { RESULT_ALT, RESULT_GO } from '@/components/world/portal-result-classes'
import { buildGroupShareHref } from '@/lib/booking/group-share'
import { quotaLabel } from '@/modules/rival/matchday-display'
import type { BookingBridge } from '@/modules/rival/matchday.types'

/**
 * El puente de RIVAL Fase 1 en la reserva confirmada: ocupa el lugar de las acciones
 * (`primaryAction` de `BookingSuccessCard`), con el vidrio de la pantalla, no Dark Stadium. Lo
 * arma la página solo con el modelo nuevo prendido y para quien puede armar; si no, la pantalla
 * queda como siempre.
 *
 * - Sin partido: "Armar partido" pasa a ser la acción principal y "Avisarle al grupo" queda abajo.
 * - Con partido del modelo nuevo: el cupo real, "Ver partido" y "Pasar link".
 * - Con partido de v1: el link a ese (no se arma otro sobre la misma reserva).
 *
 * Los links de WhatsApp van armados (`href`), nunca con una ventana abierta después de esperar.
 */
export function RivalBridge({
  bridge,
  bookingId,
  groupShareHref,
  inviteMessage,
}: {
  bridge: BookingBridge
  bookingId: string
  /** "Avisarle al grupo": el mismo link de la pantalla sin RIVAL. */
  groupShareHref: string
  /** El mensaje del partido para "Pasar link" (solo con partido del modelo nuevo). */
  inviteMessage: string | null
}) {
  if (bridge.kind === 'matchday') {
    const { match } = bridge
    return (
      <>
        <p className="rv-small px-2 text-center">
          <span className="font-semibold">Ya armaste el partido.</span> {quotaLabel(match)}
        </p>
        <Link href={`/rival/p/${match.code}`} className={RESULT_GO}>
          Ver partido
          <ArrowRightIcon className="size-5 shrink-0" aria-hidden />
        </Link>
        {inviteMessage ? (
          <a
            href={buildGroupShareHref(inviteMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className={RESULT_ALT}
          >
            <WhatsappIcon className="size-5 shrink-0" aria-hidden />
            Pasar link
          </a>
        ) : null}
        <MyBookings />
      </>
    )
  }

  if (bridge.kind === 'v1') {
    return (
      <>
        <Link href={`/rival/p/${bridge.code}`} className={RESULT_GO}>
          Ver tu partido
          <ArrowRightIcon className="size-5 shrink-0" aria-hidden />
        </Link>
        <a href={groupShareHref} target="_blank" rel="noopener noreferrer" className={RESULT_ALT}>
          <WhatsappIcon className="size-5 shrink-0" aria-hidden />
          Avisarle al grupo
        </a>
        <MyBookings />
      </>
    )
  }

  return (
    <>
      <Link
        href={`/rival/armar?reserva=${bookingId}`}
        aria-describedby="rival-hint"
        className={RESULT_GO}
      >
        <SwordIcon className="size-5 shrink-0" aria-hidden />
        Armar partido
      </Link>
      <p id="rival-hint" className="rv-small px-2 text-center">
        Mandás un link y cada uno confirma con un toque. Ves quién viene y cuántos faltan.
      </p>
      <a href={groupShareHref} target="_blank" rel="noopener noreferrer" className={RESULT_ALT}>
        <WhatsappIcon className="size-5 shrink-0" aria-hidden />
        Avisarle al grupo
      </a>
      <MyBookings />
    </>
  )
}

/** En la lista la barra no tiene "Reservas": quedaron dentro de Canchas. */
function MyBookings() {
  return (
    <p className="text-center">
      <Link
        href="/mis-reservas"
        className="inline-flex min-h-11 items-center px-2 underline underline-offset-4"
      >
        Ver mis reservas
      </Link>
    </p>
  )
}
