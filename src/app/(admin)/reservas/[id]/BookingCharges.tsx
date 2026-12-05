'use client'

import { useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { CalendarCheck2, CheckCheck, RotateCw, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import { summarizeBookingCharges } from '@/modules/bookings/booking.charges'
import { formatArs } from '@/lib/format'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DiscardRetry } from '@/components/admin/UnconfirmedRetry'
import { UndoSettlementDialog } from '@/components/booking/slot-panel/UndoSettlementDialog'
import { toast } from '@/hooks/use-toast'
import type { AbonadoSettlementTarget } from '@/app/(admin)/abonados/AbonadoSettlementDialog'
import { useSlotCharges } from '@/components/booking/slot-panel/use-slot-charges'
import { PaymentsList } from '@/components/booking/slot-panel/PaymentsList'
import {
  QuickChargeCta,
  QuickChargeFields,
  useQuickChargeForm,
} from '@/components/booking/slot-panel/QuickCharge'
import { VoidChargeDialog } from '@/components/booking/slot-panel/VoidChargeDialog'
import type { BookingChargeEntry, SlotPanelActions } from '@/components/booking/slot-panel/actions'
import { hasEndedAt } from '@/lib/dashboard/today-board'
import { useNowMs } from '@/hooks/use-now'
import type { GridBooking } from '@/lib/booking/grid-cells'
import { resolveDepositDisplayStatus, type RefundState } from '../deposit-display'
import type { BookingChargeRow } from '../queries'

const AbonadoSettlementDialog = dynamic(
  () =>
    import('@/app/(admin)/abonados/AbonadoSettlementDialog').then((m) => m.AbonadoSettlementDialog),
  { ssr: false },
)

/**
 * Las cuatro acciones de plata que puede disparar el control de cobro
 * compartido (`useSlotCharges`, `chargeMode`): `markNoShowAction` es
 * obligatoria en `SlotPanelActions` pero acá nunca se usa — "Marcar ausente"
 * vive en `BookingActions.tsx`, no en este bloque — así que llega igual desde
 * la page (mismo import que ya usa `BookingActions`) solo para que el tipo
 * cierre. `settleTabAction` es obligatoria: un cobro que quedó sin confirmar en
 * Hoy o en la Grilla puede llevar consumos, y acá hay que poder reintentarlo.
 */
type ChargeActions = Pick<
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

const DEPOSIT_STATUS_LABELS: Record<string, string> = {
  pending: 'pendiente',
  // La plata todavía no se movió: el complejo la debe. Ver `deposit-display.ts`.
  refund_pending: 'a devolver',
  refunded: 'devuelta',
  not_required: 'no requerida',
}

/** Un renglón del servidor como lo dibuja la lista de pagos (sin ×: eso lo decide la lectura fresca). */
function toEntry(row: BookingChargeRow): BookingChargeEntry {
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
  const settlementKeyRef = useRef<string | null>(null)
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

      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <dt className="text-muted-foreground">Precio del turno</dt>
          <dd className="font-semibold text-foreground">{formatArs(booking.priceSnapshot)}</dd>
        </div>
        {(booking.depositAmount ?? 0) > 0 && (
          <div className="flex items-center justify-between">
            <dt className="text-muted-foreground">
              Seña{' '}
              {depositCounted > 0 ? (
                <span className="text-emerald-800 dark:text-emerald-400">✓ pagada</span>
              ) : (
                <span className="text-muted-foreground">
                  ({DEPOSIT_STATUS_LABELS[depositDisplayStatus] ?? depositDisplayStatus})
                </span>
              )}
            </dt>
            <dd className="text-foreground">{formatArs(booking.depositAmount ?? 0)}</dd>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-border pt-2">
          <dt className="font-medium text-foreground">Pagado</dt>
          <dd className="font-semibold text-foreground">{formatArs(totalPaid)}</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="font-medium text-foreground">Saldo pendiente</dt>
          <dd className={`text-lg font-semibold tabular-nums ${balance.className}`}>
            {balance.text}
          </dd>
        </div>
      </dl>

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

      {isSettled && (
        <Notice tone="success" role="status" className="mt-3">
          {booking.settlementOrigin === 'already_settled'
            ? 'Ya estaba saldado (no suma a Caja)'
            : booking.settlementKind === 'monthly'
              ? 'Saldado con el mes'
              : booking.settlementKind === 'pack'
                ? 'Saldado con el pack de turnos'
                : 'Cobrado junto con otros turnos'}
        </Notice>
      )}

      {isUnsettledMonthly && (
        <p className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          Este turno fijo se cobra por mes, no por turno.
        </p>
      )}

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
        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <Notice tone="error" title={retryRejection ?? undefined}>
            Se cortó la conexión y no sabemos si ese cobro entró. Reintentalo antes de cobrar otra
            cosa: si ya había entrado, no se cobra dos veces.
          </Notice>
          {/* Reintenta el mismo cobro con la misma clave: no puede cobrar dos veces. */}
          <Button
            type="button"
            onClick={retryUnconfirmedCharge}
            disabled={turnLocked}
            isLoading={isPending}
            className="w-full"
          >
            {!isPending && <RotateCw aria-hidden />}
            {isPending ? 'Cobrando...' : `Reintentar cobro de ${formatArs(retryTotal)}`}
          </Button>
          <DiscardRetry disabled={turnLocked} onDiscard={discardUnconfirmedCharge} />
        </div>
      )}

      {/* Con un cobro sin confirmar no se salda el turno por otro lado. */}
      {!awaitingRetry && (canManageAbonado || canMarkAlreadySettled || canUndoSettlement) && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {canManageAbonado && (
            <Button
              type="button"
              variant="outline"
              disabled={turnLocked}
              onClick={openAbonadoManager}
            >
              <CalendarCheck2 aria-hidden />
              Gestionar mes / pack
            </Button>
          )}

          {canMarkAlreadySettled && (
            <Button
              type="button"
              variant="outline"
              disabled={turnLocked}
              onClick={() => setAlreadySettledOpen(true)}
            >
              <CheckCheck aria-hidden />
              Marcar como saldado
            </Button>
          )}

          {canUndoSettlement && (
            <Button
              type="button"
              variant="outline"
              disabled={turnLocked}
              onClick={() => setUndoSettlementOpen(true)}
            >
              <Undo2 aria-hidden />
              Deshacer saldado
            </Button>
          )}
        </div>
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

      {actions.settleBookingsBatchAction && (
        <ConfirmDialog
          open={alreadySettledOpen}
          onOpenChange={setAlreadySettledOpen}
          title="Marcar turno como saldado"
          description="El turno queda en $ 0 por cobrar."
          confirmLabel="Sí, marcar saldado"
          cancelLabel="Volver"
          consequences={[
            'No suma plata a Caja: usalo solo si ya estaba pago.',
            'Podés deshacerlo después.',
          ]}
          onConfirm={async () => {
            const res = await actions.settleBookingsBatchAction!({
              bookingIds: [booking.id],
              paymentOrigin: 'already_settled',
              amount: 0,
              clientIdempotencyKey: (settlementKeyRef.current ??= crypto.randomUUID()),
            })
            if (res.success) {
              settlementKeyRef.current = null
              toast({ title: 'Turno marcado como saldado', variant: 'success' })
              router.refresh()
              return { success: true }
            }
            return { success: false, error: res.error }
          }}
        />
      )}

      {undoSettlementOpen &&
        actions.voidSettlementAction &&
        actions.getSettlementVoidScopeAction &&
        booking.settlementId && (
          <UndoSettlementDialog
            settlementId={booking.settlementId}
            getScopeAction={actions.getSettlementVoidScopeAction}
            onOpenChange={setUndoSettlementOpen}
            onConfirm={async () => {
              const res = await actions.voidSettlementAction!({
                settlementId: booking.settlementId!,
              })
              if (res.success) {
                toast({ title: 'Saldado deshecho', variant: 'success' })
                router.refresh()
              }
              return res
            }}
          />
        )}

      {abonadoTarget && actions.settleAbonadoPeriodAction && (
        <AbonadoSettlementDialog
          target={abonadoTarget}
          defaultYearMonth={defaultYearMonth ?? booking.date.slice(0, 7)}
          settleAction={actions.settleAbonadoPeriodAction}
          onClose={() => setAbonadoTarget(null)}
          onSuccess={() => router.refresh()}
        />
      )}
    </section>
  )
}

/**
 * El renglón "Saldo pendiente": saldado por un acuerdo, pagado entero, dado por perdido
 * (2026-11-07) o lo que falta.
 */
function balanceLabel(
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
