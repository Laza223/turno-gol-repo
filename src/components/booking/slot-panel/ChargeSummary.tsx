import { PlusIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { formatArs } from '@/lib/format'
import { TONE_TEXT } from '@/lib/status-tone'
import { cn } from '@/lib/utils'
import type { GridBooking } from '@/lib/booking/grid-cells'

type SummaryState = { label: string; value: string; tone: string; note: string | null }

/** El número grande y su rótulo: un estado por cada forma en que puede estar el cobro. */
function summaryState(booking: GridBooking, canteenCents: number, late: boolean): SummaryState {
  const cancha = typeof booking.pending === 'number' && booking.pending > 0 ? booking.pending : 0
  const falta = cancha + canteenCents
  const isSettled = Boolean(booking.settlementId)
  const isMonthlyUnsettled =
    !isSettled && booking.abonadoBillingMode === 'monthly' && booking.priceSnapshot === 0

  let label: string
  let value: string
  let tone: string = 'text-foreground'
  let note: string | null = null

  if (booking.status === 'no_show') {
    // Un ausente no debe plata (no-show no es deuda), pero tampoco está "Pagado".
    label = 'Cobro'
    value = 'No vino'
    tone = 'text-muted-foreground'
  } else if (isSettled) {
    label = 'Cobro'
    value = 'Saldado'
    tone = TONE_TEXT.success
    // "No suma a Caja" va primero: es lo que cambia la cuenta de la noche.
    note =
      booking.settlementOrigin === 'already_settled'
        ? 'Ya estaba saldado, no suma a Caja'
        : booking.settlementKind === 'monthly'
          ? 'Cubierto por el mes'
          : booking.settlementKind === 'pack'
            ? 'Cubierto por el pack de turnos'
            : 'Cobrado junto con otros turnos'
  } else if (cancha === 0 && canteenCents === 0 && (booking.writtenOff ?? 0) > 0) {
    // Se cerró con "No pagó": nunca "Pagado".
    label = 'Cobro'
    value = `No pagó ${formatArs(booking.writtenOff ?? 0)}`
    tone = 'text-muted-foreground'
  } else if (isMonthlyUnsettled) {
    label = 'Cobro'
    value = late ? 'Mes sin saldar' : 'Por mes'
    tone = late ? TONE_TEXT.warning : 'text-foreground'
    note = 'Este turno fijo se cobra por mes, no por turno.'
  } else if (booking.priceSnapshot === 0 && canteenCents === 0) {
    // Un turno que nunca tuvo precio no es un pago de cero pesos.
    label = 'Precio'
    value = 'Sin costo'
  } else if (typeof booking.pending !== 'number') {
    // Todavía no llegó el saldo (un cambio por Realtime antes de releer): sin dato
    // no se afirma "Pagado".
    label = 'Cobro'
    value = 'Calculando…'
    tone = 'text-muted-foreground'
  } else if (falta > 0) {
    label = 'Falta cobrar'
    value = formatArs(falta)
    // Rojo si ya se jugó: un turno jugado y sin cobrar es plata que no entró. Nunca
    // "deuda" (principio 3 de PRODUCT.md).
    tone = late ? TONE_TEXT.destructive : 'text-foreground'
  } else {
    label = 'Cobro'
    value = 'Pagado'
    tone = TONE_TEXT.success
  }

  return { label, value, tone, note }
}

/**
 * Lo que falta cobrar del turno, una sola vez y en grande (Caja Rápida,
 * docs/decisions/2026-12-04-caja-rapida.md). "Falta cobrar" suma la cancha y lo
 * anotado de cantina: es lo que el dueño tiene que cobrar, sin hacer cuentas.
 *
 * La línea de abajo ("Total · Cobrado") aparece solo si ya hubo plata (un pago, la
 * seña) o cantina: sin eso repetiría el mismo número dos veces.
 *
 * "+ Cantina" vive acá y no abajo porque cambia el total a cobrar: se suma antes de
 * cobrar.
 */
export function ChargeSummary({
  booking,
  canteenCents,
  late = false,
  onOpenCanteen,
  canteenDisabled = false,
}: {
  booking: GridBooking
  /** Lo anotado de cantina que todavía no se cobró. */
  canteenCents: number
  /** Se jugó y no se cobró: lo que falta va en rojo, como "No cobrado" en la Grilla. */
  late?: boolean
  /** Sin esto no hay botón de cantina (el complejo no vende, o el turno no se cobra). */
  onOpenCanteen?: () => void
  canteenDisabled?: boolean
}) {
  const paid = typeof booking.totalPaid === 'number' ? booking.totalPaid : 0
  const isSettled = Boolean(booking.settlementId)
  const { label, value, tone, note } = summaryState(booking, canteenCents, late)

  // Solo si ya hubo plata o cantina: si no, "Total" sería el mismo número de arriba.
  const showTotals = !isSettled && booking.priceSnapshot > 0 && (paid > 0 || canteenCents > 0)
  const totals = showTotals
    ? `Total ${formatArs(booking.priceSnapshot + canteenCents)} · Cobrado ${formatArs(paid)}`
    : null

  return (
    <section aria-label="Resumen del cobro" className="flex items-start justify-between gap-3">
      <p className="min-w-0">
        <span className="block text-xs font-medium text-muted-foreground">{label}</span>
        <span className={cn('block text-3xl font-bold leading-tight tabular-nums', tone)}>
          {value}
        </span>
        {(totals ?? note) && (
          <span className="mt-0.5 block text-xs tabular-nums text-muted-foreground">
            {totals ?? note}
          </span>
        )}
      </p>
      {onOpenCanteen && (
        <Button
          type="button"
          variant="outline"
          onClick={onOpenCanteen}
          disabled={canteenDisabled}
          aria-label="Sumar cantina al turno"
          className="shrink-0"
        >
          <PlusIcon aria-hidden />
          Cantina
        </Button>
      )}
    </section>
  )
}
