'use client'

import { FormField } from '@/components/ui/form-field'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import * as Sentry from '@sentry/nextjs'
import { XIcon } from '@phosphor-icons/react/ssr'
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
      <DialogContent onCloseAutoFocus={refocusOpenDialog}>
        <DialogHeader>
          <DialogTitle>Anular fiado: {row?.debtorName}</DialogTitle>
          <DialogDescription>
            El stock vuelve a sumarse. No mueve la caja porque este fiado nunca se cobró.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <FormField label="Motivo" htmlFor="street-money-cancel-reason">
            <textarea
              id="street-money-cancel-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              disabled={isPending}
              placeholder="Ej: Lo pagó en el momento, error de carga"
              className="min-h-11 w-full rounded-lg border border-input bg-card px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-hidden focus:ring-2 focus:ring-ring md:text-sm"
            />
          </FormField>
        </DialogBody>
        {/* No tiene vuelta atrás: se desliza el círculo rojo (en la computadora, un clic). */}
        <DialogFooter>
          {error && <Notice tone="error">{error}</Notice>}
          <SlideToConfirm
            tone="danger"
            label="Anular fiado"
            icon={<XIcon aria-hidden className="size-4.5" />}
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
