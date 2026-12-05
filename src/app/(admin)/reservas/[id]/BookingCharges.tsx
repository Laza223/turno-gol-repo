'use client'

import { useState } from 'react'
import { Notice } from '@/components/ui/notice'
import { VoidChargeDialog } from '@/components/booking/slot-panel/VoidChargeDialog'
import type { BookingChargeEntry } from '@/components/booking/slot-panel/actions'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { RefundState } from '../deposit-display'
import type { BookingChargeRow } from '../queries'
import { settlementGates, type ChargeActions } from './booking-charges-rules'
import { useAbonadoManager, useBookingChargeFlow, useChargesTotals } from './use-booking-charges'
import {
  BookingChargeForm,
  BookingPayments,
  BookingSettleDialogs,
  ChargesTotals,
  RetryCharge,
  SettlementButtons,
  SettlementNote,
} from './BookingChargesParts'

type Props = {
  booking: GridBooking
  /** Ver `deposit-display.ts`: `depositStatus` se congela al cancelar, así que `payments` manda. */
  refundState?: RefundState
  charges: BookingChargeRow[]
  chargesTotal: number
  /** Jugadores de la cancha (formato x 2): sin esto no se ofrece el contador de jugadores. */
  capacity?: number
  actions: ChargeActions
  /** Mes (AAAA-MM) desde el que ofrece "Saldar mes"; sin esto, el mes del turno. */
  defaultYearMonth?: string
}

/**
 * El cobro del detalle de la reserva es la MISMA Caja Rápida que Hoy y la Grilla
 * (`QuickChargeFields` + `useSlotCharges`, docs/decisions/2026-12-04-caja-rapida.md):
 * atajos, un monto y un solo botón. `chargeMode` decide la acción como en cualquier
 * otra pantalla: adelanto, cobrar un turno que terminó o saldo de uno ya jugado.
 * Los pagos se listan con su × de anular (misma regla que el modal).
 */
export default function BookingCharges({
  booking,
  refundState,
  charges,
  chargesTotal,
  capacity,
  actions,
  defaultYearMonth,
}: Props) {
  const [voidTarget, setVoidTarget] = useState<BookingChargeEntry | null>(null)
  const [alreadySettledOpen, setAlreadySettledOpen] = useState(false)
  const [undoSettlementOpen, setUndoSettlementOpen] = useState(false)
  const flow = useBookingChargeFlow(booking, charges, capacity, actions)
  const { error, mode, awaitingRetry, turnLocked, chargeLocked } = flow
  const { depositCounted, totalPaid, pendingAmount, balance, depositLabel } = useChargesTotals(
    booking,
    chargesTotal,
    refundState,
  )
  const { abonadoTarget, setAbonadoTarget, loadingAbonado, openAbonadoManager } = useAbonadoManager(
    booking,
    actions,
    flow.setError,
  )
  const gates = settlementGates(booking, actions, mode, pendingAmount)
  const settleLocked = turnLocked || loadingAbonado

  return (
    // Sin recuadro: la página ya separa este bloque de la ficha por columna (en
    // escritorio) o por espacio (en el teléfono). La caja con borde y sombra
    // era la que "hacía bordes a los costados" (pedido del dueño, 2026-09-17).
    <section aria-labelledby="cobros-de-turno">
      <h2 id="cobros-de-turno" className="text-sm font-semibold text-foreground">
        Cobros de turno
      </h2>

      <ChargesTotals
        priceSnapshot={booking.priceSnapshot}
        depositAmount={booking.depositAmount ?? 0}
        depositPaid={depositCounted > 0}
        depositLabel={depositLabel}
        totalPaid={totalPaid}
        balance={balance}
      />

      <BookingPayments
        flow={flow}
        onVoid={setVoidTarget}
        disabled={chargeLocked || loadingAbonado}
      />

      <SettlementNote
        booking={booking}
        unsettledMonthly={booking.abonadoBillingMode === 'monthly' && !booking.settlementId}
      />

      {mode && !awaitingRetry && (
        <BookingChargeForm flow={flow} bookingId={booking.id} locked={loadingAbonado} />
      )}

      {flow.retryTotal !== null && (
        <RetryCharge
          total={flow.retryTotal}
          rejection={flow.retryRejection}
          isPending={flow.isPending}
          disabled={settleLocked}
          onRetry={flow.retryUnconfirmedCharge}
          onDiscard={flow.discardUnconfirmedCharge}
        />
      )}

      {/* Con un cobro sin confirmar no se salda el turno por otro lado. */}
      {!awaitingRetry && (
        <SettlementButtons
          disabled={settleLocked}
          onManageAbonado={gates.canManageAbonado ? openAbonadoManager : undefined}
          onMarkSettled={
            gates.canMarkAlreadySettled ? () => setAlreadySettledOpen(true) : undefined
          }
          onUndoSettlement={gates.canUndoSettlement ? () => setUndoSettlementOpen(true) : undefined}
        />
      )}

      {!mode && error && (
        <Notice tone="error" className="mt-2">
          {error}
        </Notice>
      )}

      <VoidChargeDialog
        target={voidTarget}
        ended={flow.ended}
        onClose={() => setVoidTarget(null)}
        onConfirm={(entry) => flow.voidCharge(entry.id)}
      />

      <BookingSettleDialogs
        booking={booking}
        actions={actions}
        alreadySettledOpen={alreadySettledOpen}
        setAlreadySettledOpen={setAlreadySettledOpen}
        undoSettlementOpen={undoSettlementOpen}
        setUndoSettlementOpen={setUndoSettlementOpen}
        abonadoTarget={abonadoTarget}
        setAbonadoTarget={setAbonadoTarget}
        defaultYearMonth={defaultYearMonth}
      />
    </section>
  )
}
