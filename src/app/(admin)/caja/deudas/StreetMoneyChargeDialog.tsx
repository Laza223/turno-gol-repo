'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { MoneyIcon } from '@phosphor-icons/react/ssr'
import { SlideToConfirm } from '@/components/actions/slide-to-confirm'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  SplitPaymentFields,
  newChargeLine,
  type ChargeLine,
} from '@/components/admin/SplitPaymentFields'
import { toast } from '@/hooks/use-toast'
import { useUnconfirmedSubmit } from '@/hooks/use-unconfirmed-submit'
import { isChangedBalanceRejection } from '@/shared/types/action-result'
import { SettlementInDoubtNotice, UnconfirmedRetry } from '@/components/admin/UnconfirmedRetry'
import { WriteOffButton } from '@/components/booking/slot-panel/WriteOffButton'
import {
  useHasOpenCharge,
  useHasOpenSettlement,
} from '@/components/booking/slot-panel/unconfirmed-charges'
import { formatArs } from '@/lib/format'
import { PAYMENT_METHOD_OPTIONS } from '@/lib/payment-method'
import type { StreetMoneyRow } from '@/modules/cashflow/street-money.service'
// Server Actions importadas directamente (mismo patrón que deudas/ChargeDebtDialog.tsx,
// que tampoco tiene story de Storybook — TabDialog SÍ la pasa por prop porque
// rompe Storybook al arrastrar drizzle/node:async_hooks al bundle).
import { chargeDebtAction, undoWriteOffAction, writeOffBookingAction } from './actions'
import { settleTabAction } from '../cantina/actions'
import { registerInscriptionPaymentAction } from '../../torneos/actions'
import { refocusOpenDialog } from './refocus-open-dialog'

/** Qué se cobra. Un turno es "no cobrado", nunca "deuda" (DESIGN.md). */
const ORIGIN_LABEL: Record<StreetMoneyRow['origin'], string> = {
  booking: 'Turno no cobrado',
  canteen_tab: 'Fiado sin cobrar',
  tournament: 'Inscripción sin cobrar',
}

// Fiados no admiten 'other' (canteen.types.ts: CanteenSaleMethod excluye 'other').
const CANTEEN_METHOD_OPTIONS = PAYMENT_METHOD_OPTIONS.filter((m) => m.value !== 'other')

/** Un cobro que salió: lo que se reenvía si la respuesta no vuelve. */
type ChargeAttempt = {
  row: StreetMoneyRow
  charges: { amount: number; method: ChargeLine['method'] }[]
}

/** La acción que corresponde a cada tipo de fila. */
function sendCharge({ row, charges }: ChargeAttempt, clientIdempotencyKey: string, retry: boolean) {
  if (row.origin === 'booking') {
    return chargeDebtAction({
      bookingId: row.refId,
      charges,
      clientIdempotencyKey,
      // Un reintento dice cómo estaba la plata al salir: si cambió, no se anota.
      ...(retry && { expectedPendingCents: row.pendingCents, expectedPaidCents: row.paidCents }),
    })
  }
  if (row.origin === 'canteen_tab') {
    return settleTabAction({
      tabId: row.refId,
      charges: charges as { amount: number; method: 'cash' | 'transfer' | 'mercadopago' }[],
      clientIdempotencyKey,
    })
  }
  return registerInscriptionPaymentAction({ teamId: row.refId, charges, clientIdempotencyKey })
}

/** Las líneas tipeadas como cargos para mandar, o el motivo por el que no se mandan. */
function readCharges(
  row: StreetMoneyRow,
  lines: ChargeLine[],
): { charges: ChargeAttempt['charges'] } | { error: string } {
  const charges: ChargeAttempt['charges'] = []
  for (const l of lines) {
    if (l.amountCents == null || l.amountCents <= 0) {
      return { error: 'Todos los cobros deben tener un monto mayor a $0.' }
    }
    if (row.origin === 'canteen_tab' && l.method === 'other') {
      return { error: 'Elegí efectivo, transferencia o MercadoPago.' }
    }
    charges.push({ amount: l.amountCents, method: l.method })
  }
  if (charges.length === 0) return { error: 'Ingresá al menos una línea de cobro.' }
  const totalCents = charges.reduce((s, c) => s + c.amount, 0)

  if (row.origin === 'canteen_tab') {
    if (totalCents !== row.pendingCents) {
      return {
        error: `Los cobros tienen que sumar exacto ${formatArs(row.pendingCents)} (ingresaste ${formatArs(totalCents)}).`,
      }
    }
  } else if (totalCents > row.pendingCents) {
    return {
      error: `El cobro total (${formatArs(totalCents)}) supera lo pendiente (${formatArs(row.pendingCents)}).`,
    }
  }
  return { charges }
}

/** El turno tiene un cobro guardado en otra pantalla: acá no se cobra, se va allá. */
function OpenChargeNotice({ onGoToBooking }: { onGoToBooking: () => void }) {
  return (
    <div className="space-y-3">
      <Notice tone="error">
        Este turno tiene un cobro sin confirmar: todavía no sabemos si entró. Entrá al turno y
        resolvelo antes de cobrar otra cosa.
      </Notice>
      <button
        type="button"
        onClick={onGoToBooking}
        className="h-12 w-full rounded-md bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
      >
        Ir al turno
      </button>
    </div>
  )
}

/** Cabecera del molde de modales: a quién se le cobra y, con el formulario a la vista, cuánto debe. */
function ChargeHeader({
  debtorName,
  pending,
}: {
  debtorName: string
  pending: Pick<StreetMoneyRow, 'origin' | 'pendingCents'> | null
}) {
  return (
    <DialogHeader>
      <DialogTitle>Cobrar a {debtorName}</DialogTitle>
      {pending && (
        <DialogDescription>
          {ORIGIN_LABEL[pending.origin]} · pendiente{' '}
          <span className="font-semibold text-foreground">{formatArs(pending.pendingCents)}</span>
        </DialogDescription>
      )}
    </DialogHeader>
  )
}

/**
 * "Cobrar" único para las 3 filas de Plata en la calle (criterio de salida
 * #2), con método mixto en las 3 (criterio #3, D2) vía SplitPaymentFields:
 * - booking: hasta 5 líneas, pago parcial permitido (chargeDebtAction).
 * - tournament: hasta 5 líneas, pago parcial permitido (registerInscriptionPayment).
 * - canteen_tab: hasta 5 líneas, pero TIENEN que sumar EXACTO lo pendiente
 *   (settleTab no admite parcial — el ticket ya se entregó completo).
 */
export function StreetMoneyChargeDialog({
  row,
  onClose,
}: {
  row: StreetMoneyRow | null
  onClose: () => void
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [lines, setLines] = useState<ChargeLine[]>([])
  const linesTotal = lines.reduce((sum, l) => sum + (l.amountCents ?? 0), 0)
  const attempt = useUnconfirmedSubmit<ChargeAttempt>()
  const retry = attempt.retryPayload

  // La key NO se rota al abrir otra fila: un cobro cortado por la red se
  // reintenta al reabrir (ver useUnconfirmedSubmit).
  const [lastRefId, setLastRefId] = useState<string | null>(null)
  if (row && row.refId !== lastRefId) {
    setLastRefId(row.refId)
    setError(null)
    setLines([newChargeLine(row.pendingCents, 'cash')])
  }

  // Un cobro de este turno que quedó sin confirmar en Hoy, la Grilla o el detalle: se
  // resuelve allá, que es donde está guardado. Cobrarlo acá lo anotaría de nuevo.
  const openElsewhere = useHasOpenCharge(
    row?.origin === 'booking' ? row.refId : null,
    row?.pendingCents ?? 0,
  )
  // Tampoco con el saldado de su turno fijo sin confirmar (ni reintentando un cobro
  // anterior): el reintento del saldado lo cobraría de nuevo.
  const target = retry?.row ?? row
  const settlementOpen = useHasOpenSettlement(
    target?.origin === 'booking' ? target.abonadoId : null,
  )

  if (!row) return null

  function handleOpenChange(next: boolean) {
    if (isPending) return
    if (!next) {
      setLastRefId(null)
      onClose()
    }
  }

  /**
   * Corre la mutación real a partir de un array de cargos ya validado —
   * la sacamos de `submit` para que el atajo "Cobrar todo en efectivo" la
   * pueda invocar con un cargo armado en el momento, sin depender de `lines`
   * (que todavía no se actualizó por el `setLines` de ese mismo click).
   */
  function runCharge(parsedCharges: ChargeAttempt['charges']): Promise<boolean> {
    if (!row) return Promise.resolve(false)
    return run({ row, charges: parsedCharges })
  }

  /** La fila que se está mostrando quedó vieja o saldada: se cierra y se relee la lista. */
  function closeAndRefresh() {
    setLastRefId(null)
    onClose()
    router.refresh()
  }

  /** `false` si el cobro no se registró: el deslizable vuelve al principio. */
  function run(payload: ChargeAttempt): Promise<boolean> {
    const { row: charged, charges } = payload
    const totalCents = charges.reduce((s, c) => s + c.amount, 0)
    const isRetry = retry !== null
    setError(null)
    return new Promise((resolve) =>
      startTransition(async () => {
        const res = await attempt.send(payload, (sent, key) => sendCharge(sent, key, isRetry))
        resolve(res?.success === true)
        if (!res) return
        if (res.success) {
          toast({
            title: `Cobro registrado a ${charged.debtorName}`,
            description: `${formatArs(totalCents)} · ${totalCents >= charged.pendingCents ? 'saldado' : 'pago parcial'}.`,
            variant: 'success',
          })
          closeAndRefresh()
        } else if (isChangedBalanceRejection(res)) {
          toast({ title: res.error, description: charged.debtorName, variant: 'destructive' })
          closeAndRefresh()
        } else {
          // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
          // render antes de que `pending` bajara, con los controles todavía deshabilitados.
          startTransition(() => setError(res.error))
        }
      }),
    )
  }

  function submit(): Promise<boolean> {
    if (!row) return Promise.resolve(false)
    setError(null)
    const read = readCharges(row, lines)
    if ('error' in read) {
      setError(read.error)
      return Promise.resolve(false)
    }
    return runCharge(read.charges)
  }

  /** Atajo "Cobrar todo en efectivo": cobra el total pendiente en un solo toque. */
  function submitQuickAllCash() {
    if (!row || row.pendingCents <= 0) return
    setError(null)
    setLines([newChargeLine(row.pendingCents, 'cash')])
    void runCharge([{ amount: row.pendingCents, method: 'cash' }])
  }

  return (
    <Dialog open={row !== null} onOpenChange={handleOpenChange}>
      <DialogContent onCloseAutoFocus={refocusOpenDialog}>
        <ChargeHeader
          debtorName={(retry?.row ?? row).debtorName}
          // Lo pendiente se muestra solo con el formulario de cobro a la vista.
          pending={retry || openElsewhere || settlementOpen ? null : row}
        />
        {retry && !settlementOpen && (
          <DialogBody>
            <UnconfirmedRetry
              what={`el cobro de ${formatArs(retry.charges.reduce((s, c) => s + c.amount, 0))} a ${retry.row.debtorName}`}
              retryLabel="Reintentar cobro"
              isPending={isPending}
              onRetry={() => run(retry)}
              rejection={attempt.retryRejection}
              onDiscard={() => {
                attempt.discard()
                closeAndRefresh()
              }}
            />
          </DialogBody>
        )}
        {!retry && openElsewhere && (
          <DialogBody>
            <OpenChargeNotice onGoToBooking={() => router.push(`/reservas/${row.refId}`)} />
          </DialogBody>
        )}
        {settlementOpen && (retry || !openElsewhere) && (
          <DialogBody>
            <SettlementInDoubtNotice />
          </DialogBody>
        )}
        <div
          className="flex min-h-0 flex-1 flex-col"
          hidden={retry !== null || openElsewhere || settlementOpen}
        >
          <DialogBody>
            {row.origin === 'canteen_tab' && (
              <p className="text-sm text-muted-foreground">Un fiado se cobra entero.</p>
            )}

            <SplitPaymentFields
              lines={lines}
              onChange={setLines}
              quickAllCashCents={row.pendingCents}
              onQuickAllCash={submitQuickAllCash}
              disabled={isPending}
              methodOptions={row.origin === 'canteen_tab' ? CANTEEN_METHOD_OPTIONS : undefined}
              idPrefix="deuda"
            />

            {/* Solo turnos: lo que no se piensa cobrar se da por perdido y sale de acá. */}
            {row.origin === 'booking' && (
              <WriteOffButton
                bookingId={row.refId}
                pendingCents={row.pendingCents}
                paidCents={row.paidCents}
                actions={{ writeOffBookingAction, undoWriteOffAction }}
                disabled={isPending}
                onDone={() => {
                  closeAndRefresh()
                }}
              />
            )}
          </DialogBody>

          {/* Mueve plata: se desliza (en la computadora, un clic) y "Cancelar" queda abajo. El
              error va pegado a los botones (molde de modales). */}
          <DialogFooter>
            {error && <Notice tone="error">{error}</Notice>}
            <SlideToConfirm
              label={`Cobrar ${formatArs(linesTotal)}`}
              icon={<MoneyIcon aria-hidden className="size-4.5" />}
              onConfirm={submit}
              // Mientras corre "Cobrar todo en efectivo" no se desliza otro cobro.
              disabled={isPending}
            />
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => handleOpenChange(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
