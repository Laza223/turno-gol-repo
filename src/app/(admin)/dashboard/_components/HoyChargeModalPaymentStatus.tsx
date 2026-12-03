import Link from 'next/link'
import { ArrowRight, CheckCircle2, MinusCircle, Trophy } from 'lucide-react'
import type { ChargeLine } from '@/components/admin/SplitPaymentFields'
import { CobrarSenaButton, type ConfirmDepositFn } from '@/components/booking/CobrarSenaButton'
import type { ChargeMode } from '@/components/booking/slot-panel/charge-copy'
import { formatArs } from '@/lib/format'
import type { MethodKey } from '@/lib/payment-method'
import { TONE_BADGE } from '@/lib/status-tone'
import { cn } from '@/lib/utils'
import { HoyChargeSection } from '@/components/booking/slot-panel/HoyChargeSection'
import type { ConsumosView } from '@/components/booking/slot-panel/ConsumosAnotados'
import type { ChargeBooking, NextToCharge } from './HoyChargeModal'

const PRIMARY_BUTTON =
  'flex h-12 items-center justify-center gap-2 rounded-lg bg-primary text-base font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60'

const ACTION_BUTTON =
  'flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border text-sm font-medium transition-colors disabled:opacity-60 md:h-10'

/**
 * Qué se muestra en el lugar del cobro: el formulario (`mode`), "Cobrado ✓"
 * (`settled`), el aviso de que no se sabe cómo se cerró (`unconfirmedExitDay`),
 * "Cobrar seña $X" (`canConfirmDeposit`) o nada — más el aviso de torneo, que
 * convive con cualquiera. Extraído de `HoyChargeModal`.
 */
export function HoyChargeModalPaymentStatus({
  booking,
  mode,
  capacity,
  lines,
  onLinesChange,
  error,
  isPending,
  locked,
  onSubmit,
  onPartialCharge,
  onTeamCharge,
  retryTotal,
  retryRejection,
  onRetry,
  onDiscard,
  consumos,
  settled,
  unconfirmedExitDay,
  lostCents,
  onClose,
  next,
  canConfirmDeposit,
  confirmDepositPaymentAction,
  onMutated,
  isTournament,
}: {
  booking: ChargeBooking
  mode: ChargeMode
  capacity: number | undefined
  lines: ChargeLine[]
  onLinesChange: (lines: ChargeLine[]) => void
  error: string | null
  isPending: boolean
  locked: boolean
  onSubmit: () => void
  onPartialCharge: (amountCents: number, method: MethodKey, team?: 1 | 2) => void
  onTeamCharge: (teamLines: ChargeLine[], team?: 1 | 2) => void
  retryTotal: number | null
  retryRejection: string | null
  onRetry: () => void
  onDiscard: () => void
  /** Consumos anotados al turno que el cobro de "Todo junto" suma (undefined = no se ofrecen). */
  consumos?: ConsumosView
  /** Un ausente nunca "Cobrado ✓": ver comentario homólogo en `HoyChargeModal`. */
  settled: boolean
  /**
   * El turno se fue de los no cobrados sin que se sepa cómo: su día escrito ("ayer",
   * "dom 29 de noviembre"). Nunca llega junto con `settled`.
   */
  unconfirmedExitDay: string | undefined
  /** Lo dado por perdido si el turno se cerró así (0 si no): en su lugar va "No pagó $X". */
  lostCents: number
  onClose: () => void
  /** Con el turno saldado, "Cobrar el siguiente" pasa a ser el botón principal. */
  next?: NextToCharge
  canConfirmDeposit: boolean
  confirmDepositPaymentAction: ConfirmDepositFn | undefined
  onMutated: () => void
  isTournament: boolean
}) {
  return (
    <>
      {mode ? (
        <HoyChargeSection
          // Otro turno (el "siguiente") arranca en SU pestaña y con sus montos, no
          // con lo que quedó elegido en el anterior.
          key={booking.id}
          booking={booking}
          mode={mode}
          capacity={capacity}
          lines={lines}
          onLinesChange={onLinesChange}
          error={error}
          isPending={isPending}
          locked={locked}
          onSubmit={onSubmit}
          onPartialCharge={onPartialCharge}
          onTeamCharge={onTeamCharge}
          retryTotal={retryTotal}
          retryRejection={retryRejection}
          onRetry={onRetry}
          onDiscard={onDiscard}
          consumos={consumos}
        />
      ) : settled || unconfirmedExitDay !== undefined ? (
        <>
          {unconfirmedExitDay !== undefined ? (
            <div role="status" className={cn('rounded-lg px-3 py-2.5 text-sm', TONE_BADGE.neutral)}>
              <p className="flex items-center gap-2 font-semibold">
                <MinusCircle aria-hidden className="h-4 w-4 shrink-0" />
                Ya no figura como no cobrado
              </p>
              <p className="mt-1">
                No podemos confirmar cómo se cerró. Revisalo en la Grilla{' '}
                {unconfirmedExitDay === 'ayer' ? 'de ayer' : `del ${unconfirmedExitDay}`}.
              </p>
            </div>
          ) : (
            <p
              role="status"
              className={cn(
                'flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold',
                lostCents > 0 ? TONE_BADGE.neutral : TONE_BADGE.success,
              )}
            >
              {lostCents > 0 ? (
                <>
                  <MinusCircle aria-hidden className="h-4 w-4" />
                  No pagó {formatArs(lostCents)}
                </>
              ) : (
                <>
                  <CheckCircle2 aria-hidden className="h-4 w-4" />
                  {booking.settlementId
                    ? booking.settlementOrigin === 'already_settled'
                      ? 'Saldado (sin movimiento en Caja)'
                      : booking.settlementKind === 'monthly'
                        ? 'Saldado · Por mes'
                        : booking.settlementKind === 'pack'
                          ? 'Saldado · Pack de turnos'
                          : 'Saldado'
                    : 'Cobrado ✓'}
                </>
              )}
            </p>
          )}
          {next ? (
            // El siguiente de la cola, en grande: con cinco turnos para cobrar, el
            // camino es cobrar y seguir, no cerrar y buscar el próximo en la lista.
            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              <button
                type="button"
                onClick={next.onOpen}
                disabled={locked}
                className={cn(PRIMARY_BUTTON, 'min-w-0 flex-1 px-4')}
              >
                <span className="truncate">
                  Cobrar el siguiente: {next.name}
                  {next.courtName ? ` · ${next.courtName}` : ''}
                </span>
                <ArrowRight aria-hidden className="h-4 w-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={onClose}
                disabled={locked}
                className="h-12 rounded-lg border border-border bg-card px-6 text-base font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60"
              >
                Listo
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onClose}
              disabled={locked}
              className={cn(PRIMARY_BUTTON, 'w-full')}
            >
              Listo
            </button>
          )}
        </>
      ) : canConfirmDeposit ? (
        <CobrarSenaButton
          bookingId={booking.id}
          depositAmount={booking.depositAmount ?? 0}
          confirmDepositPaymentAction={confirmDepositPaymentAction!}
          onSuccess={onMutated}
          disabled={locked}
          className="w-full"
        />
      ) : booking.abonadoBillingMode === 'monthly' &&
        !booking.settlementId &&
        (booking.status === 'confirmed' || booking.status === 'completed') ? (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
          Este turno fijo tiene acuerdo mensual: no se cobra por semana. Podés cobrar o saldar el
          mes desde <span className="font-semibold text-foreground">Gestionar mes / pack</span> o
          marcar este turno como saldado.
        </p>
      ) : null}

      {isTournament && (
        <>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Esta hora la ocupa un torneo. La plata del torneo entra por la inscripción, no por turno
            — se gestiona desde la pantalla del torneo.
          </p>
          {booking.tournamentId && (
            <Link
              href={`/torneos/${booking.tournamentId}`}
              className={cn(
                ACTION_BUTTON,
                'flex-none border-border bg-card text-foreground hover:bg-accent',
              )}
            >
              <Trophy aria-hidden className="h-4 w-4" />
              Ir al torneo
            </Link>
          )}
        </>
      )}
    </>
  )
}
