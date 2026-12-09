import Link from 'next/link'
import { ArrowRightIcon, CheckIcon, MinusCircleIcon, TrophyIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { CobrarSenaButton, type ConfirmDepositFn } from '@/components/booking/CobrarSenaButton'
import { TONE_BADGE } from '@/lib/status-tone'
import { cn } from '@/lib/utils'
import type { ChargeBooking, NextToCharge } from './HoyChargeModal'

const ACTION_BUTTON =
  'flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border text-sm font-medium transition-colors disabled:opacity-60 md:h-10'

/**
 * Lo que va en el lugar del cobro cuando no hay nada para cobrar: con el turno
 * cerrado, "Listo" y "Cobrar el siguiente"; el aviso de que no se sabe cómo se cerró
 * (`unconfirmedExitDay`); "Cobrar seña $X" (`canConfirmDeposit`); y el aviso de
 * torneo. El estado del cobro ("Pagado", "Saldado", "No pagó") ya lo dice
 * `ChargeSummary` arriba.
 */
export function HoyChargeModalPaymentStatus({
  booking,
  locked,
  settled,
  unconfirmedExitDay,
  onClose,
  next,
  canConfirmDeposit,
  confirmDepositPaymentAction,
  onMutated,
  isTournament,
}: {
  booking: ChargeBooking
  locked: boolean
  /** Un ausente nunca "Cobrado": ver comentario homólogo en `HoyChargeModal`. */
  settled: boolean
  /**
   * El turno se fue de los no cobrados sin que se sepa cómo: su día escrito ("ayer",
   * "dom 29 de noviembre"). Nunca llega junto con `settled`.
   */
  unconfirmedExitDay: string | undefined
  onClose: () => void
  /** Con el turno cerrado, "Cobrar el siguiente" pasa a ser el botón principal. */
  next?: NextToCharge
  canConfirmDeposit: boolean
  confirmDepositPaymentAction: ConfirmDepositFn | undefined
  onMutated: () => void
  isTournament: boolean
}) {
  const closed = settled || unconfirmedExitDay !== undefined || (booking.writtenOff ?? 0) > 0
  return (
    <>
      {unconfirmedExitDay !== undefined && <UnconfirmedExit day={unconfirmedExitDay} />}

      {closed ? (
        <NextOrDone next={next} locked={locked} onClose={onClose} />
      ) : canConfirmDeposit && confirmDepositPaymentAction ? (
        <CobrarSenaButton
          bookingId={booking.id}
          depositAmount={booking.depositAmount ?? 0}
          confirmDepositPaymentAction={confirmDepositPaymentAction}
          onSuccess={onMutated}
          disabled={locked}
          className="w-full"
        />
      ) : null}

      {isTournament && <TournamentNote tournamentId={booking.tournamentId} />}
    </>
  )
}

/** El turno se fue de los no cobrados sin que se sepa cómo. */
function UnconfirmedExit({ day }: { day: string }) {
  return (
    <div role="status" className={cn('rounded-lg px-3 py-2.5 text-sm', TONE_BADGE.neutral)}>
      <p className="flex items-center gap-2 font-semibold">
        <MinusCircleIcon aria-hidden className="h-4 w-4 shrink-0" />
        Ya no figura como no cobrado
      </p>
      <p className="mt-1">
        No podemos confirmar cómo se cerró. Revisalo en la Grilla{' '}
        {day === 'ayer' ? 'de ayer' : `del ${day}`}.
      </p>
    </div>
  )
}

/** Turno cerrado: el siguiente de la cola en grande, o "Listo". */
function NextOrDone({
  next,
  locked,
  onClose,
}: {
  next?: NextToCharge
  locked: boolean
  onClose: () => void
}) {
  if (next) {
    return (
      // El siguiente de la cola, en grande: con cinco turnos para cobrar, el
      // camino es cobrar y seguir, no cerrar y buscar el próximo en la lista.
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button
          type="button"
          onClick={next.onOpen}
          disabled={locked}
          className="h-12 min-w-0 flex-1 md:h-12"
        >
          <span className="truncate">
            Cobrar el siguiente: {next.name}
            {next.courtName ? ` · ${next.courtName}` : ''}
          </span>
          <ArrowRightIcon aria-hidden />
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={locked}
          className="h-12 px-6 md:h-12"
        >
          Listo
        </Button>
      </div>
    )
  }
  return (
    <Button type="button" onClick={onClose} disabled={locked} className="h-12 w-full md:h-12">
      <CheckIcon aria-hidden />
      Listo
    </Button>
  )
}

/** Una hora de torneo no se cobra por turno. */
function TournamentNote({ tournamentId }: { tournamentId: string | null | undefined }) {
  return (
    <>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Esta hora la ocupa un torneo. La plata del torneo entra por la inscripción, no por turno: se
        gestiona desde la pantalla del torneo.
      </p>
      {tournamentId && (
        <Link
          href={`/torneos/${tournamentId}`}
          className={cn(
            ACTION_BUTTON,
            'flex-none border-border bg-card text-foreground hover:bg-accent',
          )}
        >
          <TrophyIcon aria-hidden className="h-4 w-4" />
          Ir al torneo
        </Link>
      )}
    </>
  )
}
