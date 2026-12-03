'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import * as Sentry from '@sentry/nextjs'
import { X } from 'lucide-react'
import { SlideToConfirm } from '@/components/actions/slide-to-confirm'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { toast } from '@/hooks/use-toast'
import type { StreetMoneyRow } from '@/modules/cashflow/street-money.service'
// Import directo de cancelTabAction, mismo patrón que StreetMoneyChargeDialog
// (settleTabAction/registerInscriptionPaymentAction): sin story propia acá,
// así que no hace falta pasarla por prop para no romper Storybook.
import { cancelTabAction } from '../cantina/actions'
import { refocusOpenDialog } from './refocus-open-dialog'

/**
 * "Anular" para la fila 'Fiado' de /caja/deudas (H117): antes solo existía en
 * /caja/cantina — mismo registro, la reversión disponible dependía de por
 * dónde entrabas. Reusa cancelTabAction tal cual (devuelve el stock, nunca
 * tocó la caja); UI calcada de CancelTabDialog de FiadosList.tsx.
 */
export function StreetMoneyCancelTabDialog({
  row,
  onClose,
}: {
  /** Solo se abre para `row.origin === 'canteen_tab'` — el caller lo garantiza. */
  row: StreetMoneyRow | null
  onClose: () => void
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [reason, setReason] = useState('')

  const [lastRefId, setLastRefId] = useState<string | null>(null)
  if (row && row.refId !== lastRefId) {
    setLastRefId(row.refId)
    setReason('')
    setError(null)
  }

  function handleOpenChange(next: boolean) {
    if (isPending) return
    if (!next) {
      setLastRefId(null)
      onClose()
    }
  }

  /** `false` si no se anuló: el deslizable vuelve al principio (el error se ve arriba). */
  function submit(): Promise<boolean> {
    if (!row) return Promise.resolve(false)
    const trimmed = reason.trim()
    if (trimmed === '') {
      setError('Escribí por qué anulás el fiado.')
      return Promise.resolve(false)
    }
    setError(null)
    return new Promise((resolve) =>
      startTransition(async () => {
        try {
          const res = await cancelTabAction({ tabId: row.refId, reason: trimmed })
          resolve(res.success)
          if (res.success) {
            toast({ title: 'Fiado anulado', variant: 'success' })
            setLastRefId(null)
            onClose()
            router.refresh()
          } else {
            // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
            // render antes de que `pending` bajara, con los controles todavía deshabilitados.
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
    <Dialog open={row !== null} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md" onCloseAutoFocus={refocusOpenDialog}>
        <DialogHeader>
          <DialogTitle>Anular fiado: {row?.debtorName}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            El stock vuelve a sumarse. No mueve la caja porque este fiado nunca se cobró.
          </p>
          <div className="space-y-1">
            <Label htmlFor="street-money-cancel-reason">Motivo</Label>
            <textarea
              id="street-money-cancel-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              disabled={isPending}
              placeholder="Ej: Lo pagó en el momento, error de carga"
              className="min-h-11 w-full rounded-md border border-border px-3 py-2 text-sm"
            />
          </div>
          {error && (
            <p role="alert" className="text-xs text-red-700 dark:text-red-400">
              {error}
            </p>
          )}
          {/* No tiene vuelta atrás: se desliza el círculo rojo (en la computadora, un clic). */}
          <div className="space-y-2 pt-1">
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
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
