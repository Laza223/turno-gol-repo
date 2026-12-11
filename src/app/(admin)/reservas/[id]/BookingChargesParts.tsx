'use client'

import { useRef } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import {
  ArrowClockwiseIcon,
  ArrowUUpLeftIcon,
  CalendarCheckIcon,
  ChecksIcon,
} from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DiscardRetry } from '@/components/admin/UnconfirmedRetry'
import { UndoSettlementDialog } from '@/components/booking/slot-panel/UndoSettlementDialog'
import { toast } from '@/hooks/use-toast'
import { formatArs } from '@/lib/format'
import { retryChargeLabel } from '@/components/booking/slot-panel/charge-copy'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { AbonadoSettlementTarget } from '@/app/(admin)/abonados/AbonadoSettlementDialog'
import type { ChargeActions } from './booking-charges-rules'

// Las piezas del bloque "Cobros de turno" del detalle de la reserva (`BookingCharges`).

const AbonadoSettlementDialog = dynamic(
  () =>
    import('@/app/(admin)/abonados/AbonadoSettlementDialog').then((m) => m.AbonadoSettlementDialog),
  { ssr: false },
)

/** Precio, seña, pagado y saldo pendiente. */
export function ChargesTotals({
  priceSnapshot,
  depositAmount,
  depositPaid,
  depositLabel,
  totalPaid,
  balance,
}: {
  priceSnapshot: number
  depositAmount: number
  depositPaid: boolean
  depositLabel: string
  totalPaid: number
  balance: { text: string; className: string }
}) {
  return (
    <dl className="mt-3 space-y-2 text-sm">
      <div className="flex items-center justify-between">
        <dt className="text-muted-foreground">Precio del turno</dt>
        <dd className="font-semibold text-foreground">{formatArs(priceSnapshot)}</dd>
      </div>
      {depositAmount > 0 && (
        <div className="flex items-center justify-between">
          <dt className="text-muted-foreground">
            Seña{' '}
            {depositPaid ? (
              <span className="text-emerald-800 dark:text-emerald-400">✓ pagada</span>
            ) : (
              <span className="text-muted-foreground">({depositLabel})</span>
            )}
          </dt>
          <dd className="text-foreground">{formatArs(depositAmount)}</dd>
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
  )
}

/** Cómo se saldó el turno, o que es un turno fijo que se cobra por mes. */
export function SettlementNote({
  booking,
  unsettledMonthly,
}: {
  booking: GridBooking
  unsettledMonthly: boolean
}) {
  if (booking.settlementId) {
    return (
      <Notice tone="success" role="status" className="mt-3">
        {booking.settlementOrigin === 'already_settled'
          ? 'Ya estaba saldado (no suma a Caja)'
          : booking.settlementKind === 'monthly'
            ? 'Saldado con el mes'
            : booking.settlementKind === 'pack'
              ? 'Saldado con el pack de turnos'
              : 'Cobrado junto con otros turnos'}
      </Notice>
    )
  }
  if (!unsettledMonthly) return null
  return (
    <p className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      Este turno fijo se cobra por mes, no por turno.
    </p>
  )
}

/** Un cobro que salió y no sabemos si entró: lo único que se ofrece es ESE mismo, o descartarlo. */
export function RetryCharge({
  total,
  rejection,
  isPending,
  disabled,
  onRetry,
  onDiscard,
  writeOffCents = 0,
  retryBlocked = false,
}: {
  total: number
  /** El reintento además anota esto como "No pagó" (un cobro de la Grilla o de Hoy). */
  writeOffCents?: number
  rejection: string | null
  isPending: boolean
  disabled: boolean
  /** No se puede reintentar todavía (se puede descartar). */
  retryBlocked?: boolean
  onRetry: () => void
  onDiscard: () => void
}) {
  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      <Notice tone="error" title={rejection ?? undefined}>
        Se cortó la conexión y no sabemos si ese cobro entró. Reintentalo antes de cobrar otra cosa:
        si ya había entrado, no se cobra dos veces.
      </Notice>
      {/* Reintenta el mismo cobro con la misma clave: no puede cobrar dos veces. */}
      <Button
        type="button"
        onClick={onRetry}
        disabled={disabled || retryBlocked}
        isLoading={isPending}
        className="w-full"
      >
        {!isPending && <ArrowClockwiseIcon aria-hidden />}
        {isPending ? 'Cobrando...' : retryChargeLabel(total, writeOffCents)}
      </Button>
      <DiscardRetry disabled={disabled} onDiscard={onDiscard} />
    </div>
  )
}

/** Gestionar mes / pack, marcar saldado y deshacerlo: solo los que corresponden. */
export function SettlementButtons({
  onManageAbonado,
  onMarkSettled,
  onUndoSettlement,
  disabled,
}: {
  onManageAbonado?: () => void
  onMarkSettled?: () => void
  onUndoSettlement?: () => void
  disabled: boolean
}) {
  if (!onManageAbonado && !onMarkSettled && !onUndoSettlement) return null
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      {onManageAbonado && (
        <Button type="button" variant="outline" disabled={disabled} onClick={onManageAbonado}>
          <CalendarCheckIcon aria-hidden />
          Gestionar mes / pack
        </Button>
      )}
      {onMarkSettled && (
        <Button type="button" variant="outline" disabled={disabled} onClick={onMarkSettled}>
          <ChecksIcon aria-hidden />
          Ya lo pagó antes (mes o pack)
        </Button>
      )}
      {onUndoSettlement && (
        <Button type="button" variant="outline" disabled={disabled} onClick={onUndoSettlement}>
          <ArrowUUpLeftIcon aria-hidden />
          Deshacer saldado
        </Button>
      )}
    </div>
  )
}

/** Los diálogos de saldado: marcar saldado, deshacerlo y mes / pack. */
export function BookingSettleDialogs({
  booking,
  actions,
  alreadySettledOpen,
  setAlreadySettledOpen,
  undoSettlementOpen,
  setUndoSettlementOpen,
  abonadoTarget,
  setAbonadoTarget,
  defaultYearMonth,
}: {
  booking: GridBooking
  actions: ChargeActions
  alreadySettledOpen: boolean
  setAlreadySettledOpen: (open: boolean) => void
  undoSettlementOpen: boolean
  setUndoSettlementOpen: (open: boolean) => void
  abonadoTarget: AbonadoSettlementTarget | null
  setAbonadoTarget: (target: AbonadoSettlementTarget | null) => void
  defaultYearMonth?: string
}) {
  const router = useRouter()
  const settlementKeyRef = useRef<string | null>(null)
  const settleBatch = actions.settleBookingsBatchAction
  const voidSettlement = actions.voidSettlementAction
  const settlementId = booking.settlementId

  return (
    <>
      {settleBatch && (
        <ConfirmDialog
          open={alreadySettledOpen}
          onOpenChange={setAlreadySettledOpen}
          title="¿Ya lo pagó antes?"
          description="Para un turno que entró en un pago del mes, un pack o un pago anterior. Queda en $ 0 por cobrar."
          confirmLabel="Sí, ya lo pagó"
          cancelLabel="Volver"
          consequences={[
            'No suma plata a la caja: esa plata ya entró antes.',
            'Podés deshacerlo después.',
          ]}
          onConfirm={async () => {
            const res = await settleBatch({
              bookingIds: [booking.id],
              paymentOrigin: 'already_settled',
              amount: 0,
              clientIdempotencyKey: (settlementKeyRef.current ??= crypto.randomUUID()),
            })
            if (res.success) {
              settlementKeyRef.current = null
              toast({ title: 'Anotado: ya lo pagó antes', variant: 'success' })
              router.refresh()
              return { success: true }
            }
            return { success: false, error: res.error }
          }}
        />
      )}

      {undoSettlementOpen &&
        voidSettlement &&
        actions.getSettlementVoidScopeAction &&
        settlementId && (
          <UndoSettlementDialog
            settlementId={settlementId}
            getScopeAction={actions.getSettlementVoidScopeAction}
            onOpenChange={setUndoSettlementOpen}
            onConfirm={async () => {
              const res = await voidSettlement({ settlementId })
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
    </>
  )
}
