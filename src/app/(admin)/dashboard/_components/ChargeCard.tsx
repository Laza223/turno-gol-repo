'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Banknote, CheckCircle2, RotateCw, UserCheck } from 'lucide-react'
import { SlideToConfirm } from '@/components/actions/slide-to-confirm'
import { Button } from '@/components/ui/button'
import { MoneyInput } from '@/components/ui/money-input'
import { Notice } from '@/components/ui/notice'
import { choiceChipClass, SegmentedControl } from '@/components/ui/segmented-control'
import { DiscardRetry } from '@/components/admin/UnconfirmedRetry'
import { chargeSplit, retryChargeLabel } from '@/components/booking/slot-panel/charge-copy'
import { QuickChargeRest } from '@/components/booking/slot-panel/QuickCharge'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import { useSlideRound } from '@/components/booking/slot-panel/use-slide-round'
import { useSlotCharges } from '@/components/booking/slot-panel/use-slot-charges'
import { hasBookingEnded, type GridBooking } from '@/lib/booking/grid-cells'
import { rowDisplayName } from '@/lib/dashboard/day-bookings'
import { formatArs } from '@/lib/format'
import { METHOD_LABELS, type MethodKey } from '@/lib/payment-method'
import { TONE_BADGE, TONE_TEXT } from '@/lib/status-tone'
import { cn } from '@/lib/utils'

/** Los tres medios del mostrador, en el orden en que se usan. */
const CARD_METHODS = ['cash', 'mercadopago', 'transfer'] as const satisfies readonly MethodKey[]

/** Si el refresco no trae datos nuevos, la tarjeta se destraba sola pasado este tiempo. */
const UNLOCK_AFTER_MS = 10_000

/**
 * Un turno para cobrar dentro de "Cobrar varios". Tiene su PROPIA instancia de
 * `useSlotCharges`: misma Server Action, misma idempotencia y mismo bloqueo de
 * fila que el modal de un turno, así que no hace falta una acción masiva y el
 * servidor revalida el saldo de cada cobro.
 *
 * El bloqueo durante el refresco es por tarjeta: después de cobrar esta, solo
 * ella espera los datos nuevos; las demás siguen disponibles. Se destraba
 * cuando llega el turno actualizado (otra referencia) o, por las dudas, a los
 * 10 s.
 */
export function ChargeCard({
  booking,
  courtName,
  capacity,
  nowMs,
  actions,
  onMutated,
  onOpenFull,
  onBusyChange,
  extraActions,
}: {
  booking: GridBooking
  courtName: string
  capacity: number | undefined
  nowMs: number
  actions: SlotPanelActions
  /** Se cobró: el dueño de la pantalla tiene que refrescar. */
  onMutated: () => void
  /** "Ver todo el turno": abre el modal completo de este turno. */
  onOpenFull: () => void
  /** Avisa si esta tarjeta tiene un cobro en curso (o esperando sus datos nuevos). */
  onBusyChange?: (bookingId: string, busy: boolean) => void
  /**
   * Hueco para un link más al lado de "Otro monto" (p. ej. "No pagó"). `disabled`
   * mientras hay un cobro en curso o sin confirmar.
   */
  extraActions?: (disabled: boolean) => ReactNode
}) {
  const [method, setMethod] = useState<MethodKey>('cash')
  const [otherOpen, setOtherOpen] = useState(false)
  const [otherCents, setOtherCents] = useState<number | null>(null)
  // "¿Y los $ X que faltan?" de "Otro monto" (G9): arranca en "los cobro después".
  const [otherRest, setOtherRest] = useState<'later' | 'lost'>('later')
  const [localError, setLocalError] = useState<string | null>(null)
  // La plata del turno cuando se mandó el último cobro: mientras no cambie, los
  // datos nuevos todavía no llegaron. Se compara por plata y no por identidad del
  // objeto: la Grilla reemplaza todos los turnos en cada sondeo y soltaría el
  // bloqueo antes de tiempo.
  const [awaitingFor, setAwaitingFor] = useState<{
    pending: number
    totalPaid: number
    discarded: boolean
  } | null>(null)
  const awaiting =
    awaitingFor !== null &&
    awaitingFor.pending === (booking.pending ?? 0) &&
    awaitingFor.totalPaid === (booking.totalPaid ?? 0)

  useEffect(() => {
    if (!awaitingFor) return
    const id = setTimeout(() => setAwaitingFor(null), UNLOCK_AFTER_MS)
    return () => clearTimeout(id)
  }, [awaitingFor])

  const charges = useSlotCharges({
    booking,
    hasEnded: hasBookingEnded(booking, nowMs),
    actions,
    notifyMutated: (discarded = false) => {
      setAwaitingFor({
        pending: booking.pending ?? 0,
        totalPaid: booking.totalPaid ?? 0,
        discarded,
      })
      setOtherOpen(false)
      setOtherCents(null)
      setOtherRest('later')
      onMutated()
    },
  })
  const { isPending, isSubmitting, error, mode, pending, retryTotal, retryWriteOffCents } = charges
  const slide = useSlideRound(isPending)

  // Avisa al diálogo que hay un cobro en curso: no se puede cerrar a la mitad. Tras
  // descartar puede que los datos no cambien nunca, así que ahí no traba la salida.
  const busy = isSubmitting || (awaiting && !awaitingFor?.discarded)
  useEffect(() => {
    onBusyChange?.(booking.id, busy)
    return () => onBusyChange?.(booking.id, false)
  }, [booking.id, busy, onBusyChange])

  const name = rowDisplayName(booking)
  const header = (
    <div className="min-w-0">
      <p className="truncate text-xs tabular-nums text-muted-foreground">
        {courtName} · {booking.timeStart} a {booking.timeEnd}
      </p>
      <p className="truncate text-base font-semibold text-foreground">{name}</p>
    </div>
  )

  // Dado por perdido: sin saldo, pero nunca el verde de cobrado.
  const lostCents = booking.writtenOff ?? 0
  if (pending <= 0 && lostCents > 0) {
    return (
      <div
        role="group"
        aria-label={`${name}, ${courtName}`}
        className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-4 dark:bg-muted/40"
      >
        {header}
        <p role="status" className="px-3 py-2.5 text-sm font-semibold text-muted-foreground">
          No pagó {formatArs(lostCents)}
        </p>
      </div>
    )
  }

  if (pending <= 0) {
    return (
      <div
        role="group"
        aria-label={`${name}, ${courtName}`}
        className="flex flex-col gap-3 rounded-xl border border-success/30 bg-success/5 p-4 dark:bg-success/10"
      >
        {header}
        <p
          role="status"
          className={cn(
            'flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold',
            TONE_BADGE.success,
          )}
        >
          <CheckCircle2 aria-hidden className="h-4 w-4" />
          {/* Saldado desde "Ver todo el turno": sin saldo, pero no se cobró acá. */}
          {booking.settlementId ? 'Saldado' : 'Cobrado ✓'}
        </p>
      </div>
    )
  }

  const split = chargeSplit(booking, capacity)
  const locked = isPending || awaiting
  const blocked = locked || retryTotal !== null
  const shown = localError ?? error
  // Todas las tarjetas ya terminaron: con las acciones cableadas, "Otro monto" de menos
  // pregunta qué pasa con el resto, igual que el turno (G9).
  const canWriteOffRest = Boolean(actions.writeOffBookingAction && actions.undoWriteOffAction)
  const otherRestCents =
    otherCents !== null && otherCents > 0 && otherCents < pending ? pending - otherCents : 0
  const offerOtherRest = canWriteOffRest && otherRestCents > 0
  const otherLost = offerOtherRest && otherRest === 'lost'

  /** `false` = no se mandó: el deslizable vuelve al principio y el error lo muestra la tarjeta. */
  function submitOther(): boolean {
    if (otherCents === null || otherCents <= 0) {
      setLocalError('Ingresá cuánto se cobra.')
      return false
    }
    if (otherCents > pending) {
      setLocalError(`Ese monto supera lo que falta (${formatArs(pending)}).`)
      return false
    }
    setLocalError(null)
    charges.submitPartialCharge(otherCents, method, undefined, otherLost)
    return true
  }

  return (
    <div
      role="group"
      aria-label={`${name}, ${courtName}`}
      aria-busy={locked || undefined}
      className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 dark:bg-destructive/10"
    >
      {header}

      <div>
        <p className={cn('font-display text-xl font-semibold tabular-nums', TONE_TEXT.destructive)}>
          Falta {formatArs(pending)}
        </p>
        {split.note && <p className="mt-0.5 text-xs text-muted-foreground">{split.note}</p>}
      </div>

      <SegmentedControl
        aria-label={`Cómo paga ${name}`}
        value={method}
        onValueChange={setMethod}
        disabled={blocked}
        options={CARD_METHODS.map((m) => ({ value: m, label: METHOD_LABELS[m] }))}
        className="flex gap-1.5"
        itemClassName={(active) => cn(choiceChipClass(active, { dot: false }), 'flex-1 px-1')}
      />

      {shown && <Notice tone="error">{shown}</Notice>}

      {mode !== null && !retryTotal && (
        <div className="flex flex-col gap-2">
          {split.canSplitShare && split.shareCents !== null && (
            // Un toque por jugador: deslizar diez veces cansa (decisión 2026-12-03).
            // Blanco (G8): en la tarjeta, verde es solo "Cobrar".
            <Button
              type="button"
              variant="outline"
              disabled={blocked}
              onClick={() => {
                setLocalError(null)
                charges.submitPartialCharge(split.shareCents!, method)
              }}
              className="w-full"
            >
              <UserCheck aria-hidden />
              Pagó uno · {formatArs(split.shareCents)}
            </Button>
          )}
          {/* Lo que cobra se desliza; con mouse es un clic. */}
          <SlideToConfirm
            key={slide.round}
            pending={isPending}
            label={`Cobrar ${formatArs(pending)}`}
            icon={<Banknote aria-hidden className="size-4.5" />}
            disabled={blocked}
            onConfirm={() => {
              setLocalError(null)
              slide.arm()
              charges.submitPartialCharge(pending, method)
            }}
          />
        </div>
      )}

      {otherOpen && !retryTotal && (
        <div className="flex flex-col gap-2">
          <MoneyInput
            valueCents={otherCents}
            onValueChange={(cents) => {
              setLocalError(null)
              setOtherCents(cents)
            }}
            minCents={1}
            placeholder="Monto"
            disabled={blocked}
            aria-label={`Otro monto para ${name}`}
            className="h-11 md:h-10"
          />
          {offerOtherRest && (
            <QuickChargeRest
              value={otherRest}
              onChange={setOtherRest}
              restCents={otherRestCents}
              disabled={blocked}
            />
          )}
          <SlideToConfirm
            key={`otro-${slide.round}`}
            label={
              otherLost
                ? `Cobrar ${formatArs(otherCents ?? 0)} · no pagó ${formatArs(otherRestCents)}`
                : `Cobrar ${otherCents ? formatArs(otherCents) : 'este monto'}`
            }
            icon={<Banknote aria-hidden className="size-4.5" />}
            disabled={blocked || !otherCents}
            onConfirm={() => {
              slide.arm()
              return submitOther()
            }}
          />
        </div>
      )}

      {retryTotal !== null && (
        <>
          <Notice tone="error" title={charges.retryRejection ?? undefined}>
            Se cortó la conexión y no sabemos si ese cobro entró. Reintentalo antes de cobrar otra
            cosa: si ya había entrado, no se cobra dos veces.
          </Notice>
          {/* Reintenta el mismo cobro con la misma clave: no puede cobrar dos veces. */}
          <Button
            type="button"
            disabled={locked}
            isLoading={isPending}
            onClick={charges.retryUnconfirmedCharge}
            className="w-full"
          >
            {!isPending && <RotateCw aria-hidden />}
            {isPending ? 'Cobrando…' : retryChargeLabel(retryTotal, retryWriteOffCents)}
          </Button>
          <DiscardRetry disabled={locked} onDiscard={charges.discardUnconfirmedCharge} />
        </>
      )}

      {/* G8: los links chicos abajo, "Otro monto" y "No pagó" en un renglón. */}
      <div className="flex flex-col items-start gap-1">
        <div className="flex w-full flex-wrap items-center justify-between gap-x-3">
          {mode !== null && !retryTotal ? (
            <Button
              type="button"
              variant="link"
              disabled={blocked}
              aria-expanded={otherOpen}
              onClick={() => {
                setLocalError(null)
                setOtherRest('later')
                setOtherOpen((v) => !v)
              }}
            >
              Otro monto
            </Button>
          ) : (
            <span />
          )}
          {extraActions?.(blocked)}
        </div>
        <Button type="button" variant="link" disabled={locked} onClick={onOpenFull}>
          Ver todo el turno
        </Button>
      </div>
    </div>
  )
}
