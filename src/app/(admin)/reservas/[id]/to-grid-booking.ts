import { summarizeBookingCharges } from '@/modules/bookings/booking.charges'
import type {
  BookingStatus,
  BookingType,
  DepositStatus,
  PaymentMethodValue,
} from '@/modules/bookings/booking.types'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { ReservaDetail } from '../queries'

/**
 * Adapta el detalle de `/reservas/[id]` (`getBookingDetail` + el total de
 * cobros de mostrador de `getBookingCharges`) al `GridBooking` que consume el
 * control de cobro compartido con Hoy y la Grilla (la Caja Rápida, `QuickChargeFields` +
 * `useSlotCharges`).
 *
 * `courtId`/`playerFirstName`/`playerLastName` quedan con un placeholder: esta
 * página no los trae (`getBookingDetail` solo trae `courtName` y `playerName`
 * ya combinado) y ninguna función de `charge-copy.ts` ni `useSlotCharges` los
 * lee — solo los usan el popover de la grilla y sus rutas, que acá no aplican.
 */
export function toGridBooking(
  detail: ReservaDetail,
  chargesTotal: number,
  writtenOff: number,
  /** Lo cobrado a cada equipo (`booking_team`): sin esto la Caja Rápida no sabe cuál ya pagó. */
  teamPaid?: { team1: number; team2: number },
): GridBooking {
  const depositStatus = detail.depositStatus as DepositStatus
  const { totalPaid, pending } = summarizeBookingCharges({
    priceSnapshot: detail.priceSnapshot,
    depositAmount: detail.depositAmount,
    depositStatus,
    chargesTotal,
    writtenOff,
    settlementId: detail.settlementId,
  })

  return {
    id: detail.id,
    courtId: '',
    date: detail.date,
    timeStart: detail.timeStart,
    timeEnd: detail.timeEnd,
    status: detail.status as BookingStatus,
    type: detail.type as BookingType,
    guestName: detail.guestName,
    playerFirstName: null,
    playerLastName: null,
    priceSnapshot: detail.priceSnapshot,
    paymentMethod: detail.paymentMethod as PaymentMethodValue | null,
    depositStatus,
    depositAmount: detail.depositAmount,
    totalPaid,
    pending,
    writtenOff,
    team1Paid: teamPaid?.team1 ?? 0,
    team2Paid: teamPaid?.team2 ?? 0,
    startsAtMs: detail.startsAt ? new Date(detail.startsAt).getTime() : null,
    endsAtMs: detail.endsAt ? new Date(detail.endsAt).getTime() : null,
    abonadoId: detail.abonadoId ?? null,
    abonadoBillingMode: detail.abonadoBillingMode ?? null,
    settlementId: detail.settlementId ?? null,
    settlementKind: detail.settlementKind ?? null,
    settlementOrigin: detail.settlementOrigin ?? null,
    settlementAmount: detail.settlementAmount ?? null,
  }
}
