import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useSlotCharges } from '@/components/booking/slot-panel/use-slot-charges'
import { useQuickChargeForm } from '@/components/booking/slot-panel/QuickCharge'
import { hasEndedAt } from '@/lib/dashboard/today-board'
import { useNowMs } from '@/hooks/use-now'
import type { BookingChargeRow } from '../queries'
import { summarizeBookingCharges } from '@/modules/bookings/booking.charges'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { AbonadoSettlementTarget } from '@/app/(admin)/abonados/AbonadoSettlementDialog'
import { resolveDepositDisplayStatus, type RefundState } from '../deposit-display'
import {
  balanceLabel,
  DEPOSIT_STATUS_LABELS,
  toEntry,
  type ChargeActions,
} from './booking-charges-rules'

// Los hooks del bloque "Cobros de turno" del detalle de la reserva (`BookingCharges`).

/** Seña contada, pagado, lo que falta y cómo se rotula el saldo. */
export function useChargesTotals(
  booking: GridBooking,
  chargesTotal: number,
  refundState: RefundState | undefined,
) {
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
  const isUnsettledMonthly = booking.abonadoBillingMode === 'monthly' && !booking.settlementId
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
  const depositLabel = DEPOSIT_STATUS_LABELS[depositDisplayStatus] ?? depositDisplayStatus
  return { depositCounted, totalPaid, pendingAmount, balance, depositLabel }
}

/** "Gestionar mes / pack": lee el abonado y abre su diálogo; el error va al del cobro. */
export function useAbonadoManager(
  booking: GridBooking,
  actions: ChargeActions,
  setError: (message: string | null) => void,
) {
  const [abonadoTarget, setAbonadoTarget] = useState<AbonadoSettlementTarget | null>(null)
  const [loadingAbonado, startLoadingAbonado] = useTransition()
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
  return { abonadoTarget, setAbonadoTarget, loadingAbonado, openAbonadoManager }
}

/**
 * El cobro del detalle de la reserva: la misma Caja Rápida que Hoy y la Grilla, más
 * los renglones del servidor mientras llega la lectura fresca de los pagos.
 */
export function useBookingChargeFlow(
  booking: GridBooking,
  charges: BookingChargeRow[],
  capacity: number | undefined,
  actions: ChargeActions,
) {
  const router = useRouter()
  const nowMs = useNowMs()
  // Hasta que llegan los datos nuevos el saldo en pantalla es el viejo: no se cobra.
  const [isRefreshing, startRefresh] = useTransition()
  const hasEnded =
    typeof booking.endsAtMs === 'number' ? hasEndedAt({ endsAtMs: booking.endsAtMs }, nowMs) : false
  const slot = useSlotCharges({
    booking,
    hasEnded,
    actions,
    notifyMutated: () => startRefresh(() => router.refresh()),
    withHistory: true,
  })
  const form = useQuickChargeForm({ booking, capacity, canteenCents: 0 })
  // Hasta que llega la lectura fresca (con la ×), se ven los renglones del servidor.
  const entries = slot.historyEnabled && !slot.historyLoading ? slot.history : charges.map(toEntry)
  const awaitingRetry = slot.retryTotal !== null
  const turnLocked = slot.isPending || isRefreshing
  const chargeLocked = turnLocked || awaitingRetry

  function charge(): boolean {
    if (chargeLocked) return false
    form.noteSubmitted()
    return slot.submitQuickCharge(form.plan, form.method)
  }

  return {
    ...slot,
    form,
    entries,
    ended: booking.status === 'completed' || hasEnded,
    awaitingRetry,
    turnLocked,
    chargeLocked,
    charge,
  }
}

export type BookingChargeFlow = ReturnType<typeof useBookingChargeFlow>
