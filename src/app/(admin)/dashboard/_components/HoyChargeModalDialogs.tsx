import type { ActionResult } from '@/shared/types/action-result'
import dynamic from 'next/dynamic'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { SlotCancelDialog } from '@/components/booking/slot-panel/SlotCancelDialog'
import { UndoSettlementDialog } from '@/components/booking/slot-panel/UndoSettlementDialog'
import type { SlotGates } from '@/components/booking/slot-panel/slot-gates'
import type { SlotPanelActions } from '@/components/booking/slot-panel/actions'
import { NO_SHOW_CONSEQUENCES } from '@/lib/booking/no-show-consequences'
import { getRefundOutcome, type RefundOutcome } from '@/modules/bookings/refund-outcome'
import type { SettlementOutcome } from '@/modules/settlements/settlement.types'
import type { ChargeBooking, HoyCourt } from './HoyChargeModal'
import type { AbonadoSettlementTarget } from '@/app/(admin)/abonados/AbonadoSettlementDialog'

// Se cargan recién al abrirlos: cobrar es de todos los días, mover o corregir
// un turno es de una vez por semana.
const BookingRescheduleDialog = dynamic(
  () =>
    import('@/components/booking/BookingRescheduleDialog').then((m) => m.BookingRescheduleDialog),
  { ssr: false },
)
const BookingEditDialog = dynamic(
  () => import('@/components/booking/BookingEditDialog').then((m) => m.BookingEditDialog),
  { ssr: false },
)
const MatchCallDialog = dynamic(
  () => import('@/app/(admin)/grilla/_components/MatchCallDialog').then((m) => m.MatchCallDialog),
  { ssr: false },
)
const AbonadoSettlementDialog = dynamic(
  () =>
    import('@/app/(admin)/abonados/AbonadoSettlementDialog').then((m) => m.AbonadoSettlementDialog),
  { ssr: false },
)

/**
 * Los diálogos del ⋯ del cobro: reprogramar, editar, marcar ausente, cancelar,
 * liberar bloqueo, saldar y mes / pack. Extraído de `HoyChargeModal`. Los pesados
 * se MONTAN al abrirse (los huecos libres se piden una vez por apertura, con el
 * estado limpio).
 */
export function HoyChargeModalDialogs({
  booking,
  name,
  hasEnded,
  nowMs,
  cancellationPolicyHours,
  lateCancelHours = 0,
  courts,
  court,
  dayBookings,
  daySlots,
  gates,
  actions,
  matchCallOpen,
  setMatchCallOpen,
  courtName,
  rescheduleOpen,
  setRescheduleOpen,
  editOpen,
  setEditOpen,
  noShowOpen,
  setNoShowOpen,
  cancelOpen,
  setCancelOpen,
  releaseBlockOpen,
  setReleaseBlockOpen,
  alreadySettledOpen = false,
  setAlreadySettledOpen,
  undoSettlementOpen = false,
  setUndoSettlementOpen,
  abonadoTarget = null,
  setAbonadoTarget,
  onMutated,
  onSettled,
  setLastId,
  onConfirmNoShow,
  onConfirmReleaseBlock,
  onConfirmAlreadySettled,
  onConfirmUndoSettlement,
}: {
  booking: ChargeBooking
  name: string
  hasEnded: boolean
  nowMs: number
  /** `null` si el caller no tiene la política a mano: `SlotCancelDialog` degrada solo. */
  cancellationPolicyHours: number | null
  lateCancelHours?: number
  courts: HoyCourt[]
  court: HoyCourt | undefined
  dayBookings: ChargeBooking[]
  daySlots: string[]
  gates: SlotGates
  actions: SlotPanelActions
  matchCallOpen: boolean
  setMatchCallOpen: (open: boolean) => void
  courtName: string
  rescheduleOpen: boolean
  setRescheduleOpen: (open: boolean) => void
  editOpen: boolean
  setEditOpen: (open: boolean) => void
  noShowOpen: boolean
  setNoShowOpen: (open: boolean) => void
  cancelOpen: boolean
  setCancelOpen: (open: boolean) => void
  releaseBlockOpen: boolean
  setReleaseBlockOpen: (open: boolean) => void
  alreadySettledOpen?: boolean
  setAlreadySettledOpen?: (open: boolean) => void
  undoSettlementOpen?: boolean
  setUndoSettlementOpen?: (open: boolean) => void
  abonadoTarget?: AbonadoSettlementTarget | null
  setAbonadoTarget?: (target: AbonadoSettlementTarget | null) => void
  onMutated: () => void
  /** Se registró un mes / pack: qué turnos cubrió. */
  onSettled?: (outcome: SettlementOutcome) => void
  setLastId: (id: string | null) => void
  onConfirmNoShow: () => Promise<ActionResult>
  onConfirmReleaseBlock: () => Promise<ActionResult>
  onConfirmAlreadySettled?: () => Promise<ActionResult>
  onConfirmUndoSettlement?: () => Promise<ActionResult>
}) {
  return (
    <>
      {matchCallOpen && actions.matchCall && typeof booking.startsAtMs === 'number' && (
        <MatchCallDialog
          bookingId={booking.id}
          startsAtMs={booking.startsAtMs}
          nowMs={nowMs}
          courtName={courtName}
          format={court ? court.capacity / 2 : null}
          actions={actions.matchCall}
          onClose={() => setMatchCallOpen(false)}
          onMutated={onMutated}
        />
      )}

      {gates.canReschedule &&
        rescheduleOpen &&
        actions.listRescheduleSlotsAction &&
        actions.rescheduleBookingAction && (
          <BookingRescheduleDialog
            open
            onOpenChange={setRescheduleOpen}
            booking={booking}
            courts={courts}
            listSlotsAction={actions.listRescheduleSlotsAction}
            rescheduleAction={actions.rescheduleBookingAction}
            onSuccess={() => {
              setRescheduleOpen(false)
              setLastId(null)
              onMutated()
            }}
          />
        )}

      {gates.canEdit &&
        editOpen &&
        actions.editBookingAction &&
        actions.getBookingEditDetailAction && (
          <BookingEditDialog
            open
            onOpenChange={setEditOpen}
            booking={booking}
            dayBookings={dayBookings}
            daySlots={daySlots}
            pricing={court?.pricing}
            getDetailAction={actions.getBookingEditDetailAction}
            editAction={actions.editBookingAction}
            onSuccess={() => {
              setEditOpen(false)
              setLastId(null)
              onMutated()
            }}
          />
        )}

      <ConfirmDialog
        open={noShowOpen}
        onOpenChange={setNoShowOpen}
        title="Marcar como ausente"
        description={`${name} no vino al turno de las ${booking.timeStart}.`}
        consequences={NO_SHOW_CONSEQUENCES}
        confirmLabel="Marcar ausente"
        cancelLabel="Volver"
        variant="destructive"
        onConfirm={onConfirmNoShow}
      />

      {actions.cancelBookingAction && (
        <SlotCancelDialog
          open={cancelOpen}
          onOpenChange={setCancelOpen}
          booking={booking}
          label={name}
          hasEnded={hasEnded}
          computeRefundOutcome={(cancellationType) =>
            refundOutcomeFor(
              booking,
              cancellationPolicyHours,
              lateCancelHours,
              nowMs,
              cancellationType,
            )
          }
          cancelAction={actions.cancelBookingAction}
          onCancelled={() => {
            setLastId(null)
            onMutated()
          }}
        />
      )}

      {actions.releaseBlockAction && (
        <ConfirmDialog
          open={releaseBlockOpen}
          onOpenChange={setReleaseBlockOpen}
          title="Liberar bloqueo"
          description={`${name}, ${booking.timeStart}–${booking.timeEnd}. La cancha queda libre para reservar.`}
          variant="destructive"
          confirmLabel="Liberar cancha"
          cancelLabel="Volver"
          consequences={[
            'El bloqueo se elimina: no queda como reserva cancelada.',
            'Si te equivocaste de horario, volvé a bloquear con el horario correcto.',
          ]}
          onConfirm={onConfirmReleaseBlock}
        />
      )}

      <SettleDialogs
        booking={booking}
        name={name}
        actions={actions}
        alreadySettledOpen={alreadySettledOpen}
        setAlreadySettledOpen={setAlreadySettledOpen}
        undoSettlementOpen={undoSettlementOpen}
        setUndoSettlementOpen={setUndoSettlementOpen}
        abonadoTarget={abonadoTarget}
        setAbonadoTarget={setAbonadoTarget}
        onMutated={onMutated}
        onSettled={onSettled}
        setLastId={setLastId}
        onConfirmAlreadySettled={onConfirmAlreadySettled}
        onConfirmUndoSettlement={onConfirmUndoSettlement}
      />
    </>
  )
}

/** Qué pasa con la seña si se cancela ahora; `null` sin la política o sin horario. */
function refundOutcomeFor(
  booking: ChargeBooking,
  policyHours: number | null,
  lateCancelHours: number,
  nowMs: number,
  cancellationType: Parameters<typeof getRefundOutcome>[0]['cancellationType'],
): RefundOutcome | null {
  if (booking.startsAtMs == null || booking.endsAtMs == null || policyHours == null) return null
  return getRefundOutcome({
    depositStatus: booking.depositStatus ?? 'not_required',
    depositAmountCents: booking.depositAmount ?? 0,
    paymentMethod: booking.paymentMethod ?? null,
    bookingStartUtcMs: booking.startsAtMs,
    bookingEndUtcMs: booking.endsAtMs,
    policyHours,
    lateCancelHours,
    hasPlayer: booking.playerFirstName != null,
    nowMs,
    cancellationType,
  })
}

/** Los diálogos de saldado del ⋯: marcar saldado, deshacerlo y mes / pack. */
function SettleDialogs({
  booking,
  name,
  actions,
  alreadySettledOpen,
  setAlreadySettledOpen,
  undoSettlementOpen,
  setUndoSettlementOpen,
  abonadoTarget,
  setAbonadoTarget,
  onMutated,
  onSettled,
  setLastId,
  onConfirmAlreadySettled,
  onConfirmUndoSettlement,
}: {
  booking: ChargeBooking
  name: string
  actions: SlotPanelActions
  alreadySettledOpen: boolean
  setAlreadySettledOpen?: (open: boolean) => void
  undoSettlementOpen: boolean
  setUndoSettlementOpen?: (open: boolean) => void
  abonadoTarget: AbonadoSettlementTarget | null
  setAbonadoTarget?: (target: AbonadoSettlementTarget | null) => void
  onMutated: () => void
  onSettled?: (outcome: SettlementOutcome) => void
  setLastId: (id: string | null) => void
  onConfirmAlreadySettled?: () => Promise<ActionResult>
  onConfirmUndoSettlement?: () => Promise<ActionResult>
}) {
  return (
    <>
      {onConfirmAlreadySettled && setAlreadySettledOpen && (
        <ConfirmDialog
          open={alreadySettledOpen}
          onOpenChange={setAlreadySettledOpen}
          title="¿Ya lo pagó antes?"
          description={`${name} · ${booking.timeStart}–${booking.timeEnd}. Para un turno que entró en un pago del mes, un pack o un pago anterior.`}
          confirmLabel="Sí, ya lo pagó"
          cancelLabel="Volver"
          consequences={[
            'El turno queda en $ 0 por cobrar.',
            'No suma plata a la caja: esa plata ya entró antes.',
            'Podés deshacerlo después.',
          ]}
          onConfirm={onConfirmAlreadySettled}
        />
      )}

      {onConfirmUndoSettlement &&
        setUndoSettlementOpen &&
        undoSettlementOpen &&
        booking.settlementId &&
        actions.getSettlementVoidScopeAction && (
          <UndoSettlementDialog
            settlementId={booking.settlementId}
            getScopeAction={actions.getSettlementVoidScopeAction}
            onOpenChange={setUndoSettlementOpen}
            onConfirm={onConfirmUndoSettlement}
          />
        )}

      {abonadoTarget && setAbonadoTarget && actions.settleAbonadoPeriodAction && (
        <AbonadoSettlementDialog
          target={abonadoTarget}
          defaultYearMonth={booking.date.slice(0, 7)}
          settleAction={actions.settleAbonadoPeriodAction}
          onClose={() => setAbonadoTarget(null)}
          onSuccess={(outcome) => {
            onSettled?.(outcome)
            setAbonadoTarget(null)
            setLastId(null)
            onMutated()
          }}
        />
      )}
    </>
  )
}
