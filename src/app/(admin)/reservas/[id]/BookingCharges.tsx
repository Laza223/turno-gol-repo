'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Notice } from '@/components/ui/notice'
import { summarizeBookingCharges } from '@/modules/bookings/booking.charges'
import type { AbonadoSettlementTarget } from '@/app/(admin)/abonados/AbonadoSettlementDialog'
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
import { resolveDepositDisplayStatus, type RefundState } from '../deposit-display'
import type { BookingChargeRow } from '../queries'
import {
  balanceLabel,
  DEPOSIT_STATUS_LABELS,
  settlementGates,
  toEntry,
  type ChargeActions,
} from './booking-charges-rules'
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
  const [abonadoTarget, setAbonadoTarget] = useState<AbonadoSettlementTarget | null>(null)
  const [loadingAbonado, startLoadingAbonado] = useTransition()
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

  const {
    depositCounted,
    totalPaid,
    pending: pendingAmount,
  } = useMemo(
    () =>
      summarizeBookingCharges({
        priceSnapshot: booking.priceSnapshot,
        depositAmount: booking.depositAmount ?? 0,
        depositStatus: booking.depositStatus ?? 'not_required',
        chargesTotal,
        writtenOff: booking.writtenOff ?? 0,
        settlementId: booking.settlementId,
      }),
    [
      booking.priceSnapshot,
      booking.depositAmount,
      booking.depositStatus,
      booking.writtenOff,
      booking.settlementId,
      chargesTotal,
    ],
  )
  const isSettled = Boolean(booking.settlementId)
  const { isUnsettledMonthly, canManageAbonado, canMarkAlreadySettled, canUndoSettlement } =
    settlementGates(booking, actions, mode, pendingAmount)
  function openAbonadoManager() {
    if (!booking.abonadoId || !actions.getAbonadoBillingOverviewAction) return
    setError(null)
    startLoadingAbonado(async () => {
      const res = await actions.getAbonadoBillingOverviewAction!(booking.abonadoId!)
      if (!res.success) {
        startLoadingAbonado(() => setError(res.error))
        return
      }
      setAbonadoTarget({
        abonadoId: res.overview.abonadoId,
        contactName: res.overview.contactName,
        pricePerSession: res.overview.pricePerSession,
        billingMode: res.overview.billingMode,
        agreedAmount: res.overview.agreedAmount,
        coveredMonths: res.overview.coverage.coveredMonths,
        remainingPackSessions: res.overview.coverage.remainingPackSessions,
      })
    })
  }
  // Dado por perdido (2026-11-07): saldo 0 pero no se pagó entero.
  const balance = balanceLabel(
    pendingAmount,
    booking.writtenOff ?? 0,
    isSettled,
    isUnsettledMonthly,
  )
  // Solo la ETIQUETA. `summarizeBookingCharges` de arriba sigue recibiendo el
  // `depositStatus` crudo: los totales son plata, no texto.
  const depositDisplayStatus = resolveDepositDisplayStatus(
    booking.depositStatus ?? 'not_required',
    refundState,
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
        depositLabel={DEPOSIT_STATUS_LABELS[depositDisplayStatus] ?? depositDisplayStatus}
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

      <SettlementNote booking={booking} unsettledMonthly={isUnsettledMonthly} />

      {mode && !awaitingRetry && (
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

      {awaitingRetry && (
        <RetryCharge
          total={retryTotal}
          rejection={retryRejection}
          isPending={isPending}
          disabled={turnLocked}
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
