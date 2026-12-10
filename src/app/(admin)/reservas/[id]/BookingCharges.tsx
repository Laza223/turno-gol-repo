'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { SettlementInDoubtNotice } from '@/components/admin/UnconfirmedRetry'
import { Notice } from '@/components/ui/notice'
import { useSlotCharges } from '@/components/booking/slot-panel/use-slot-charges'
import { PaymentsList } from '@/components/booking/slot-panel/PaymentsList'
import {
  QuickChargeCta,
  QuickChargeFields,
  useQuickChargeForm,
} from '@/components/booking/slot-panel/QuickCharge'
import { VoidChargeDialog } from '@/components/booking/slot-panel/VoidChargeDialog'
import type { BookingChargeEntry } from '@/components/booking/slot-panel/actions'
import { hasEndedAt } from '@/lib/dashboard/today-board'
import { useNowMs } from '@/hooks/use-now'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { RefundState } from '../deposit-display'
import type { BookingChargeRow } from '../queries'
import { settlementGates, toEntry, type ChargeActions } from './booking-charges-rules'
import { useAbonadoManager, useChargesTotals } from './use-booking-charges'
import {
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
  const router = useRouter()
  const nowMs = useNowMs()
  const [voidTarget, setVoidTarget] = useState<BookingChargeEntry | null>(null)
  const [alreadySettledOpen, setAlreadySettledOpen] = useState(false)
  const [undoSettlementOpen, setUndoSettlementOpen] = useState(false)
  // Hasta que llegan los datos nuevos el saldo en pantalla es el viejo: no se cobra.
  const [isRefreshing, startRefresh] = useTransition()
  const hasEnded =
    typeof booking.endsAtMs === 'number' ? hasEndedAt({ endsAtMs: booking.endsAtMs }, nowMs) : false

  const {
    isPending,
    error,
    setError,
    mode,
    retryTotal,
    settlementOpen,
    retryWriteOffCents,
    retryRejection,
    retryUnconfirmedCharge,
    discardUnconfirmedCharge,
    history,
    historyLoading,
    historyFailed,
    historyEnabled,
    reloadHistory,
    voidCharge,
    submitQuickCharge,
  } = useSlotCharges({
    booking,
    hasEnded,
    actions,
    notifyMutated: () => startRefresh(() => router.refresh()),
    withHistory: true,
  })
  const form = useQuickChargeForm({ booking, capacity, canteenCents: 0 })
  // Hasta que llega la lectura fresca (con la ×), se ven los renglones del servidor.
  const entries = historyEnabled && !historyLoading ? history : charges.map(toEntry)

  const { depositCounted, totalPaid, pendingAmount, balance, depositLabel } = useChargesTotals(
    booking,
    chargesTotal,
    refundState,
  )
  const { abonadoTarget, setAbonadoTarget, loadingAbonado, openAbonadoManager } = useAbonadoManager(
    booking,
    actions,
    setError,
  )
  const { canManageAbonado, canMarkAlreadySettled, canUndoSettlement } = settlementGates(
    booking,
    actions,
    mode,
    pendingAmount,
  )
  const awaitingRetry = retryTotal !== null
  const turnLocked = isPending || loadingAbonado || isRefreshing
  const chargeLocked = turnLocked || awaitingRetry

  function charge(): boolean {
    if (chargeLocked) return false
    form.noteSubmitted()
    return submitQuickCharge(form.plan, form.method)
  }

  async function onConfirmVoid(entry: BookingChargeEntry) {
    return voidCharge(entry.id)
  }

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

      {entries.length > 0 || historyFailed ? (
        <div className="mt-3">
          <PaymentsList
            // La seña ya está arriba, en su renglón.
            deposit={null}
            charges={entries}
            consumos={[]}
            loading={historyLoading}
            failed={historyFailed}
            onRetry={reloadHistory}
            onVoid={historyEnabled ? setVoidTarget : undefined}
            disabled={chargeLocked}
          />
        </div>
      ) : null}

      <SettlementNote
        booking={booking}
        unsettledMonthly={booking.abonadoBillingMode === 'monthly' && !booking.settlementId}
      />

      {mode && !awaitingRetry && !settlementOpen && (
        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <QuickChargeFields
            form={form}
            disabled={chargeLocked}
            idPrefix={`reserva-cobro-${booking.id}`}
            onSubmit={() => void charge()}
          />
          {error && <Notice tone="error">{error}</Notice>}
          <QuickChargeCta
            plan={form.plan}
            isPending={isPending}
            disabled={chargeLocked}
            onConfirm={charge}
          />
        </div>
      )}

      {settlementOpen && (
        <div className="mt-4 border-t border-border pt-4">
          <SettlementInDoubtNotice />
        </div>
      )}

      {awaitingRetry && (
        <RetryCharge
          total={retryTotal}
          writeOffCents={retryWriteOffCents}
          rejection={retryRejection}
          isPending={isPending}
          disabled={turnLocked}
          retryBlocked={settlementOpen}
          onRetry={retryUnconfirmedCharge}
          onDiscard={discardUnconfirmedCharge}
        />
      )}

      {/* Con un cobro sin confirmar no se salda el turno por otro lado. */}
      {!awaitingRetry && (
        <SettlementButtons
          disabled={turnLocked}
          onManageAbonado={canManageAbonado ? openAbonadoManager : undefined}
          onMarkSettled={canMarkAlreadySettled ? () => setAlreadySettledOpen(true) : undefined}
          onUndoSettlement={canUndoSettlement ? () => setUndoSettlementOpen(true) : undefined}
        />
      )}

      {!mode && error && (
        <Notice tone="error" className="mt-2">
          {error}
        </Notice>
      )}

      <VoidChargeDialog
        target={voidTarget}
        ended={booking.status === 'completed' || hasEnded}
        onClose={() => setVoidTarget(null)}
        onConfirm={onConfirmVoid}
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
