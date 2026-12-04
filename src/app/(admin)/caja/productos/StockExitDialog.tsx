'use client'

import { useState, useTransition } from 'react'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { chipClass } from '../caja-lib'
import { toast } from '@/hooks/use-toast'
import { useUnconfirmedSubmit } from '@/hooks/use-unconfirmed-submit'
import { UnconfirmedRetry } from '@/components/admin/UnconfirmedRetry'
import type { CanteenProductRow } from '@/modules/canteen/canteen.types'
import type { StockActionResult } from './actions'

/** registerStockExitAction llega por PROP: '../actions' es `'use server'`. */
export type RegisterStockExitAction = (input: {
  productId: string
  units: number
  reason: 'waste' | 'courtesy' | 'internal_use'
  note: string
  clientIdempotencyKey: string
}) => Promise<StockActionResult>

const REASONS = [
  { value: 'waste', label: 'Merma/rotura' },
  { value: 'courtesy', label: 'Cortesía' },
  { value: 'internal_use', label: 'Consumo interno' },
] as const

type ExitReason = (typeof REASONS)[number]['value']

type ExitAttempt = {
  input: Omit<Parameters<RegisterStockExitAction>[0], 'clientIdempotencyKey'>
  productName: string
}

/**
 * Salida no comercial: mueve stock, NO toca caja. El motivo es obligatorio
 * (mismo criterio que `registerStockExitSchema` — es lo que hace auditable
 * la salida sin venta).
 */
export function StockExitDialog({
  product,
  onClose,
  onSaved,
  registerStockExitAction,
}: {
  product: CanteenProductRow | null
  onClose: () => void
  onSaved: () => void
  registerStockExitAction: RegisterStockExitAction
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [reason, setReason] = useState<ExitReason>('waste')
  const [units, setUnits] = useState('1')
  const [note, setNote] = useState('')
  const attempt = useUnconfirmedSubmit<ExitAttempt>()
  const retry = attempt.retryPayload

  const [lastProductId, setLastProductId] = useState<string | null>(null)
  if (product && product.id !== lastProductId) {
    setLastProductId(product.id)
    setReason('waste')
    setUnits('1')
    setNote('')
    setError(null)
  }

  function handleClose(next: boolean) {
    if (isPending) return
    if (!next) {
      setLastProductId(null)
      onClose()
    }
  }

  function submit() {
    if (!product) return
    setError(null)
    const unitsNum = Number(units)
    if (!Number.isInteger(unitsNum) || unitsNum <= 0) {
      setError('Ingresá una cantidad válida.')
      return
    }
    if (note.trim() === '') {
      setError('Escribí el motivo de la salida.')
      return
    }

    run({
      input: { productId: product.id, units: unitsNum, reason, note: note.trim() },
      productName: product.name,
    })
  }

  function run(payload: ExitAttempt) {
    setError(null)
    startTransition(async () => {
      const res = await attempt.send(payload, ({ input }, clientIdempotencyKey) =>
        registerStockExitAction({ ...input, clientIdempotencyKey }),
      )
      if (!res) return
      if (res.success) {
        toast({ title: 'Salida registrada', variant: 'success' })
        setLastProductId(null)
        onSaved()
        onClose()
      } else {
        // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
        // render antes de que `pending` bajara, con los controles todavía deshabilitados.
        startTransition(() => setError(res.error))
      }
    })
  }

  return (
    <Dialog open={product !== null} onOpenChange={handleClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Salida de stock: {retry ? retry.productName : product?.name}</DialogTitle>
          {!retry && (
            <DialogDescription>Esto no toca la caja: solo descuenta stock.</DialogDescription>
          )}
        </DialogHeader>
        {retry && (
          <DialogBody>
            <UnconfirmedRetry
              what={`la salida de ${retry.input.units} × ${retry.productName}`}
              retryLabel="Reintentar salida"
              where="Movimientos de stock"
              isPending={isPending}
              onRetry={() => run(retry)}
              rejection={attempt.retryRejection}
              onDiscard={() => {
                attempt.discard()
                setLastProductId(null)
                onSaved()
                onClose()
              }}
            />
          </DialogBody>
        )}
        <div className="flex min-h-0 flex-1 flex-col" hidden={retry !== null}>
          <DialogBody>
            <fieldset>
              <legend className="mb-1.5 text-xs font-medium text-foreground">Motivo</legend>
              <div className="grid grid-cols-3 gap-2">
                {REASONS.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    aria-pressed={reason === r.value}
                    disabled={isPending}
                    onClick={() => setReason(r.value)}
                    className={chipClass(reason === r.value)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="space-y-1">
              <Label htmlFor="sx-units">Cantidad</Label>
              <Input
                id="sx-units"
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={units}
                onChange={(e) => setUnits(e.target.value)}
                disabled={isPending}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sx-note">Detalle (obligatorio)</Label>
              <textarea
                id="sx-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                disabled={isPending}
                placeholder="Ej: Latas vencidas, agua para el árbitro"
                className="min-h-11 w-full rounded-md border border-border px-3 py-2 text-sm"
              />
            </div>
          </DialogBody>
          {/* Personas y Productos llevan el molde con sus botones de antes (Lazar, 2026-12-04). */}
          <DialogFooter>
            {error && (
              <p role="alert" className="text-[13px] text-red-700 dark:text-red-300">
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={submit}
              disabled={isPending}
              className="h-12 w-full rounded-md bg-primary text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 transition-colors"
            >
              {isPending ? 'Registrando…' : 'Registrar salida'}
            </button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
