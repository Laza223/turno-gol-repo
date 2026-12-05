import { formatArs } from '@/lib/format'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { BookingChargeEntry, SlotPanelActions } from '@/components/booking/slot-panel/actions'
import type { ChargeMode } from '@/components/booking/slot-panel/charge-copy'
import type { BookingChargeRow } from '../queries'

// Reglas puras del bloque de cobros del detalle de la reserva, aparte del componente.

/**
 * Las cuatro acciones de plata que puede disparar el control de cobro
 * compartido (`useSlotCharges`, `chargeMode`): `markNoShowAction` es
 * obligatoria en `SlotPanelActions` pero acá nunca se usa — "Marcar ausente"
 * vive en `BookingActions.tsx`, no en este bloque — así que llega igual desde
 * la page (mismo import que ya usa `BookingActions`) solo para que el tipo
 * cierre. `settleTabAction` es obligatoria: un cobro que quedó sin confirmar en
 * Hoy o en la Grilla puede llevar consumos, y acá hay que poder reintentarlo.
 */
export type ChargeActions = Pick<
  SlotPanelActions,
  | 'chargeDebtAction'
  | 'completeAndChargeBookingAction'
  | 'addBookingChargeAction'
  | 'markNoShowAction'
> &
  Required<Pick<SlotPanelActions, 'settleTabAction'>> &
  Partial<
    Pick<
      SlotPanelActions,
      | 'settleBookingsBatchAction'
      | 'voidSettlementAction'
      | 'getSettlementVoidScopeAction'
      | 'settleAbonadoPeriodAction'
      | 'getAbonadoBillingOverviewAction'
      | 'listBookingChargesAction'
      | 'voidBookingChargeAction'
    >
  >

export const DEPOSIT_STATUS_LABELS: Record<string, string> = {
  pending: 'pendiente',
  // La plata todavía no se movió: el complejo la debe. Ver `deposit-display.ts`.
  refund_pending: 'a devolver',
  refunded: 'devuelta',
  not_required: 'no requerida',
}

/** Un renglón del servidor como lo dibuja la lista de pagos (sin ×: eso lo decide la lectura fresca). */
export function toEntry(row: BookingChargeRow): BookingChargeEntry {
  const method = row.method
  return {
    id: row.id,
    amount: row.amount,
    method:
      method === 'cash' || method === 'transfer' || method === 'mercadopago' ? method : 'other',
    team: row.bookingTeam ?? null,
    players: row.bookingPlayerCount ?? null,
    occurredAt: row.occurredAt,
    voidable: false,
  }
}

/** Qué acciones de saldado se ofrecen: mes o pack, marcar saldado y deshacerlo. */
export function settlementGates(
  booking: GridBooking,
  actions: ChargeActions,
  mode: ChargeMode,
  pendingAmount: number,
) {
  const isUnsettledMonthly = booking.abonadoBillingMode === 'monthly' && !booking.settlementId
  const canManageAbonado = Boolean(
    booking.abonadoId &&
    actions.settleAbonadoPeriodAction &&
    actions.getAbonadoBillingOverviewAction,
  )
  const canMarkAlreadySettled = Boolean(
    !booking.settlementId &&
    (booking.status === 'confirmed' || booking.status === 'completed') &&
    booking.type !== 'block' &&
    booking.type !== 'tournament' &&
    (booking.writtenOff ?? 0) === 0 &&
    (mode !== null || isUnsettledMonthly || pendingAmount > 0) &&
    actions.settleBookingsBatchAction,
  )
  const canUndoSettlement = Boolean(
    booking.settlementId &&
    booking.settlementOrigin === 'already_settled' &&
    actions.voidSettlementAction &&
    actions.getSettlementVoidScopeAction,
  )

  return { isUnsettledMonthly, canManageAbonado, canMarkAlreadySettled, canUndoSettlement }
}

/**
 * El renglón "Saldo pendiente": saldado por un acuerdo, pagado entero, dado por perdido
 * (2026-11-07) o lo que falta.
 */
export function balanceLabel(
  pendingCents: number,
  writtenOffCents: number,
  settled: boolean,
  unsettledMonthly: boolean,
): { text: string; className: string; paidInFull: boolean } {
  if (settled) {
    return {
      text: 'Saldado',
      className: 'text-emerald-800 dark:text-emerald-400',
      paidInFull: true,
    }
  }
  if (unsettledMonthly) {
    return { text: 'Por mes', className: 'text-muted-foreground', paidInFull: false }
  }
  if (pendingCents === 0 && writtenOffCents === 0) {
    return {
      text: 'Pagado completo',
      className: 'text-emerald-800 dark:text-emerald-400',
      paidInFull: true,
    }
  }
  if (writtenOffCents > 0) {
    return {
      text: `No pagó ${formatArs(writtenOffCents)}`,
      className: 'text-muted-foreground',
      paidInFull: false,
    }
  }
  return {
    text: formatArs(pendingCents),
    className: 'text-amber-800 dark:text-amber-400',
    paidInFull: false,
  }
}
