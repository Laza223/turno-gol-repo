'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import * as Sentry from '@sentry/nextjs'
import { ArrowRight, Banknote, X } from 'lucide-react'
import { SlideToConfirm } from '@/components/actions/slide-to-confirm'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  SplitPaymentFields,
  newChargeLine,
  type ChargeLine,
} from '@/components/admin/SplitPaymentFields'
import { relativeTimeEs } from '@/lib/format'
import { formatArs } from '@/lib/format'
import { PAYMENT_METHOD_OPTIONS } from '@/lib/payment-method'
import { toast } from '@/hooks/use-toast'
import { useUnconfirmedSubmit } from '@/hooks/use-unconfirmed-submit'
import { UnconfirmedRetry } from '@/components/admin/UnconfirmedRetry'
import type { CanteenTabRow } from '@/modules/canteen/canteen.types'
import type { CancelTabActionResult, SettleTabActionResult } from './actions'

// Fiados no admiten 'other' (canteen.types.ts: CanteenSaleMethod excluye 'other').
const CANTEEN_METHOD_OPTIONS = PAYMENT_METHOD_OPTIONS.filter((m) => m.value !== 'other')

/**
 * settleTabAction/cancelTabAction llegan por PROP: './actions' es
 * `'use server'` y arrastra drizzle/postgres al bundle de browser (mismo
 * motivo que TicketPanel/RegisterMovementModal).
 */
export type SettleTabAction = (input: {
  tabId: string
  charges: { amount: number; method: 'cash' | 'transfer' | 'mercadopago' }[]
  clientIdempotencyKey: string
}) => Promise<SettleTabActionResult>

export type CancelTabAction = (input: {
  tabId: string
  reason: string
}) => Promise<CancelTabActionResult>

/**
 * Fiados abiertos (canteen_tabs, status='open'): se llenan al "Anotar como
 * fiado" en TicketPanel. El stock ya salió al entregar (createTab) — cobrar
 * acá solo mueve la caja (settleTab crea el cash_flow); anular devuelve el
 * stock (ajuste compensatorio) sin haber tocado la plata nunca.
 */
export function FiadosList({
  tabs,
  settleTabAction,
  cancelTabAction,
}: {
  tabs: CanteenTabRow[]
  settleTabAction: SettleTabAction
  cancelTabAction: CancelTabAction
}) {
  const router = useRouter()
  // Instante fijo por render (mismo criterio que SystemPanel en
  // analiticas/MetricsDashboard.tsx): evita que "hace X" cambie sin refresh.
  const [nowMs] = useState(() => Date.now())
  const [settlingTab, setSettlingTab] = useState<CanteenTabRow | null>(null)
  const [cancelingTab, setCancelingTab] = useState<CanteenTabRow | null>(null)

  function handleSettled() {
    setSettlingTab(null)
    router.refresh()
  }

  function handleCanceled() {
    setCancelingTab(null)
    router.refresh()
  }

  const pendingTotal = tabs.reduce((acc, t) => acc + t.totalAmount, 0)

  return (
    <div className="rounded-lg border border-border bg-card shadow-xs">
      <div className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
        <h2 className="font-medium text-foreground">Fiados sin cobrar</h2>
        {tabs.length > 0 && (
          <span className="text-sm font-semibold tabular-nums text-amber-800 dark:text-amber-300">
            {tabs.length} · {formatArs(pendingTotal)}
          </span>
        )}
      </div>

      {tabs.length === 0 ? (
        <p className="px-4 py-4 lg:py-6 text-center text-sm text-muted-foreground">
          No hay fiados sin cobrar.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {tabs.map((tab) => (
            <li key={tab.id} className="space-y-2.5 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{tab.debtorName}</p>
                {/* Sin `tab.note`: era texto libre sobre una persona y dejó de
                    pedirse al anotar el fiado (Ley 25.326). Las filas viejas la
                    conservan en la base; esta pantalla ya no la publica. */}
                <p className="text-xs text-muted-foreground">
                  {relativeTimeEs(tab.createdAt.toISOString(), nowMs)}
                </p>
              </div>
              {/* En su renglón, mitad y mitad (rediseño de botones 2026-12-02): "Anular" en contorno
                  rojo y "Cobrar $ X" en contorno, porque solo abre el cobro. El monto va DENTRO del
                  botón: el primer toque no debería obligar a leer la fila. */}
              <div className="grid grid-cols-2 gap-2.5">
                <Button type="button" variant="destructive" onClick={() => setCancelingTab(tab)}>
                  <X aria-hidden />
                  Anular
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSettlingTab(tab)}
                  className="h-auto min-h-12 whitespace-normal pl-1.5 leading-tight tabular-nums md:h-auto md:min-h-10 md:pl-1 [&>svg]:size-9 [&>svg]:rounded-full [&>svg]:bg-primary [&>svg]:p-2 [&>svg]:text-primary-foreground md:[&>svg]:size-8 md:[&>svg]:p-[7px]"
                >
                  <ArrowRight aria-hidden strokeWidth={2.5} />
                  Cobrar {formatArs(tab.totalAmount)}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <SettleTabDialog
        tab={settlingTab}
        onClose={() => setSettlingTab(null)}
        onSettled={handleSettled}
        settleTabAction={settleTabAction}
      />
      <CancelTabDialog
        tab={cancelingTab}
        onClose={() => setCancelingTab(null)}
        onCanceled={handleCanceled}
        cancelTabAction={cancelTabAction}
      />
    </div>
  )
}

/** Un cobro de fiado que salió: lo que se reenvía si la respuesta no vuelve. */
type SettleAttempt = {
  tabId: string
  debtorName: string
  charges: { amount: number; method: 'cash' | 'transfer' | 'mercadopago' }[]
}

function SettleTabDialog({
  tab,
  onClose,
  onSettled,
  settleTabAction,
}: {
  tab: CanteenTabRow | null
  onClose: () => void
  onSettled: () => void
  settleTabAction: SettleTabAction
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [lines, setLines] = useState<ChargeLine[]>([])
  const attempt = useUnconfirmedSubmit<SettleAttempt>()
  const retry = attempt.retryPayload

  // Se re-inicializa por fiado (mismo patrón que StockExitDialog). Precarga una
  // línea con el total del ticket en efectivo — el atajo "Pagar todo en
  // efectivo" de SplitPaymentFields reproduce ese mismo estado inicial. La key
  // NO se rota acá: un cobro cortado por la red se reintenta al reabrir.
  const [lastTabId, setLastTabId] = useState<string | null>(null)
  if (tab && tab.id !== lastTabId) {
    setLastTabId(tab.id)
    setLines([newChargeLine(tab.totalAmount, 'cash')])
    setError(null)
  }

  function handleOpenChange(next: boolean) {
    if (isPending) return
    if (!next) {
      setLastTabId(null)
      onClose()
    }
  }

  /**
   * Corre la mutación real a partir de un array de cargos ya validado — la
   * sacamos de `submit` para que el atajo "Cobrar todo en efectivo" la pueda
   * invocar con un cargo armado en el momento, sin depender de `lines` (que
   * todavía no se actualizó por el `setLines` de ese mismo click).
   */
  function runCharge(charges: SettleAttempt['charges']): Promise<boolean> {
    if (!tab) return Promise.resolve(false)
    return run({ tabId: tab.id, debtorName: tab.debtorName, charges })
  }

  /** `false` si el cobro no se registró: el deslizable vuelve al principio. */
  function run(payload: SettleAttempt): Promise<boolean> {
    setError(null)
    return new Promise((resolve) =>
      startTransition(async () => {
        const res = await attempt.send(payload, (p, clientIdempotencyKey) =>
          settleTabAction({ tabId: p.tabId, charges: p.charges, clientIdempotencyKey }),
        )
        resolve(res?.success === true)
        if (!res) return
        if (res.success) {
          toast({ title: `Fiado cobrado: ${payload.debtorName}`, variant: 'success' })
          setLastTabId(null)
          onSettled()
        } else {
          // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
          // render antes de que `pending` bajara, con los controles todavía deshabilitados.
          startTransition(() => setError(res.error))
        }
      }),
    )
  }

  function submit(): Promise<boolean> {
    if (!tab) return Promise.resolve(false)
    setError(null)

    const charges: { amount: number; method: 'cash' | 'transfer' | 'mercadopago' }[] = []
    for (const l of lines) {
      if (l.amountCents == null || l.amountCents <= 0) {
        setError('Todos los montos tienen que ser mayores a $ 0.')
        return Promise.resolve(false)
      }
      // Fiados no admiten 'other' (mismo criterio que la venta actual, canteen.types.ts).
      if (l.method === 'other') {
        setError('Elegí efectivo, transferencia o Mercado Pago.')
        return Promise.resolve(false)
      }
      charges.push({ amount: l.amountCents, method: l.method })
    }
    const totalCents = charges.reduce((s, c) => s + c.amount, 0)
    if (totalCents !== tab.totalAmount) {
      setError(
        `Los cobros tienen que sumar exacto ${formatArs(tab.totalAmount)} (ingresaste ${formatArs(totalCents)}).`,
      )
      return Promise.resolve(false)
    }
    return runCharge(charges)
  }

  /** Atajo "Cobrar todo en efectivo": cobra el total del fiado en un solo toque. */
  function submitQuickAllCash() {
    if (!tab || tab.totalAmount <= 0) return
    setError(null)
    setLines([newChargeLine(tab.totalAmount, 'cash')])
    void runCharge([{ amount: tab.totalAmount, method: 'cash' }])
  }

  return (
    <Dialog open={tab !== null} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cobrar fiado: {retry ? retry.debtorName : tab?.debtorName}</DialogTitle>
        </DialogHeader>
        {retry && (
          <DialogBody>
            <UnconfirmedRetry
              what={`el cobro de ${formatArs(retry.charges.reduce((s, c) => s + c.amount, 0))} del fiado de ${retry.debtorName}`}
              retryLabel="Reintentar cobro"
              isPending={isPending}
              onRetry={() => run(retry)}
              rejection={attempt.retryRejection}
              onDiscard={() => {
                attempt.discard()
                setLastTabId(null)
                onSettled()
              }}
            />
          </DialogBody>
        )}
        <div className="flex min-h-0 flex-1 flex-col" hidden={retry !== null}>
          <DialogBody>
            <SplitPaymentFields
              lines={lines}
              onChange={setLines}
              quickAllCashCents={tab?.totalAmount}
              onQuickAllCash={submitQuickAllCash}
              disabled={isPending}
              methodOptions={CANTEEN_METHOD_OPTIONS}
              idPrefix="fiado"
            />
          </DialogBody>
          {/* Mueve plata: se desliza (en la computadora, un clic). */}
          <DialogFooter>
            {error && (
              <p role="alert" className="text-[13px] text-red-700 dark:text-red-300">
                {error}
              </p>
            )}
            <SlideToConfirm
              label={`Cobrar ${tab ? formatArs(tab.totalAmount) : ''}`}
              icon={<Banknote aria-hidden className="size-4.5" />}
              onConfirm={submit}
              // Mientras corre "Cobrar todo en efectivo" no se desliza otro cobro.
              disabled={isPending}
            />
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function CancelTabDialog({
  tab,
  onClose,
  onCanceled,
  cancelTabAction,
}: {
  tab: CanteenTabRow | null
  onClose: () => void
  onCanceled: () => void
  cancelTabAction: CancelTabAction
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [reason, setReason] = useState('')

  const [lastTabId, setLastTabId] = useState<string | null>(null)
  if (tab && tab.id !== lastTabId) {
    setLastTabId(tab.id)
    setReason('')
    setError(null)
  }

  function handleOpenChange(next: boolean) {
    if (isPending) return
    if (!next) {
      setLastTabId(null)
      onClose()
    }
  }

  /** `false` si no se anuló: el deslizable vuelve al principio (el error se ve arriba). */
  function submit(): Promise<boolean> {
    if (!tab) return Promise.resolve(false)
    const trimmed = reason.trim()
    if (trimmed === '') {
      setError('Escribí por qué anulás el fiado.')
      return Promise.resolve(false)
    }
    setError(null)
    return new Promise((resolve) =>
      startTransition(async () => {
        try {
          const res = await cancelTabAction({ tabId: tab.id, reason: trimmed })
          resolve(res.success)
          if (res.success) {
            toast({ title: 'Fiado anulado', variant: 'success' })
            setLastTabId(null)
            onCanceled()
          } else {
            startTransition(() => setError(res.error))
          }
        } catch (err) {
          resolve(false)
          Sentry.captureException(err)
          startTransition(() =>
            setError('No pudimos anular el fiado. Revisá tu internet y probá de nuevo.'),
          )
        }
      }),
    )
  }

  return (
    <Dialog open={tab !== null} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Anular fiado: {tab?.debtorName}</DialogTitle>
          <DialogDescription>
            Devuelve el stock entregado. La plata nunca entró a la caja.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="space-y-1">
            <Label htmlFor="tab-cancel-reason">Motivo</Label>
            <textarea
              id="tab-cancel-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              disabled={isPending}
              placeholder="Ej: Lo pagó en el momento, error de carga"
              className="min-h-11 w-full rounded-md border border-border px-3 py-2 text-sm"
            />
          </div>
        </DialogBody>
        {/* No tiene vuelta atrás: se desliza el círculo rojo (en la computadora, un clic). */}
        <DialogFooter>
          {error && (
            <p role="alert" className="text-[13px] text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          <SlideToConfirm
            tone="danger"
            label="Anular fiado"
            icon={<X aria-hidden className="size-4.5" strokeWidth={2.5} />}
            onConfirm={submit}
          />
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={isPending}
            onClick={() => handleOpenChange(false)}
          >
            Volver
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
