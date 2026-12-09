import { useMemo, useState, useTransition } from 'react'
import { summarizeBookingCharges } from '@/modules/bookings/booking.charges'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { AbonadoSettlementTarget } from '@/app/(admin)/abonados/AbonadoSettlementDialog'
import { resolveDepositDisplayStatus, type RefundState } from '../deposit-display'
import { balanceLabel, DEPOSIT_STATUS_LABELS, type ChargeActions } from './booking-charges-rules'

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
