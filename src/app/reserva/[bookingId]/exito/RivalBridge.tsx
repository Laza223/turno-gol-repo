import Link from 'next/link'
import { ArrowRightIcon, SwordIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { RESULT_ALT, RESULT_GO } from '@/components/world/portal-result-classes'
import { buildGroupShareHref } from '@/lib/booking/group-share'
import { quotaLabel } from '@/modules/rival/matchday-display'
import type { BookingBridge } from '@/modules/rival/matchday.types'

/**
 * Puente post-reserva hacia RIVAL (IA-RIVAL.md §3.9): ocupa `primaryAction` de `BookingSuccessCard`
 * en vidrio Nocturna para todo jugador con RIVAL activo (sin allowlist).
 *
 * - Sin partido: CTA primario único "Armar lista para el grupo" (`/rival/armar?reserva=[id]`) y
 *   secundarios discretos ("Ver en Hoy" + "Avisar datos del turno por WhatsApp").
 * - Con partido armado: CTA primario "Pasar link por WhatsApp" (`<a href="https://wa.me/...">`
 *   sincrónico compatible con iOS Safari) + secundario "Ver partido" + "Ver en Hoy".
 * - Con partido de v1 (compatibilidad pasiva): "Ver tu partido" + "Ver en Hoy".
 */
export function RivalBridge({
  bridge,
  bookingId,
  groupShareHref,
  inviteMessage,
}: {
  bridge: BookingBridge
  bookingId: string
  /** Datos planos del turno por WhatsApp (secundario discreto). */
  groupShareHref: string
  /** Mensaje prearmado con el link interactivo del partido (sincrónico en `<a href>`). */
  inviteMessage: string | null
}) {
  if (bridge.kind === 'matchday') {
    const { match } = bridge
    return (
      <>
        <p className="rv-small px-2 text-center">
          <span className="font-semibold">Ya armaste el partido.</span> {quotaLabel(match)}
        </p>
        {inviteMessage ? (
          <>
            <a
              href={buildGroupShareHref(inviteMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className={RESULT_GO}
            >
              <WhatsappIcon className="size-5 shrink-0" aria-hidden />
              Pasar link por WhatsApp
            </a>
            <Link href={`/rival/p/${match.code}`} className={RESULT_ALT}>
              Ver partido
              <ArrowRightIcon className="size-5 shrink-0" aria-hidden />
            </Link>
          </>
        ) : (
          <Link href={`/rival/p/${match.code}`} className={RESULT_GO}>
            Ver partido
            <ArrowRightIcon className="size-5 shrink-0" aria-hidden />
          </Link>
        )}
        <GoToHoy />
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
          Avisar datos del turno por WhatsApp
        </a>
        <GoToHoy />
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
        Armar lista para el grupo
      </Link>
      <p id="rival-hint" className="rv-small px-2 text-center">
        Armás el link y cada uno confirma con un toque.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-1 text-sm">
        <Link
          href="/hoy"
          className="inline-flex min-h-11 items-center px-2 font-semibold text-portal-slot-ink underline underline-offset-4"
        >
          Ver en Hoy
        </Link>
        <a
          href={groupShareHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-1.5 px-2 text-portal-muted underline underline-offset-4"
        >
          <WhatsappIcon className="size-4 shrink-0" aria-hidden />
          Avisar datos del turno por WhatsApp
        </a>
      </div>
    </>
  )
}

function GoToHoy() {
  return (
    <p className="text-center">
      <Link
        href="/hoy"
        className="inline-flex min-h-11 items-center px-2 font-semibold text-portal-slot-ink underline underline-offset-4"
      >
        Ver en Hoy
      </Link>
    </p>
  )
}
